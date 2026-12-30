import assert from "node:assert/strict";
import { test } from "node:test";
import { couponPrice, feeTerms, orbitSide, type PaymentDetail, type PaymentRow, type RefundRow } from "@orbit/contract";
import { signed } from "./app/(console)/money/paid.ts";
import { type Line, statement } from "./statement.ts";

const sum = (rows: Line[]) => rows.reduce((n, r) => n + r.paise, 0);
type Refunded = Partial<RefundRow>[];
const detail = (payment: Partial<PaymentRow>, refunded: Refunded = []) =>
  ({
    payment: { status: "paid", razorpayPaymentId: "pay_1", razorpayFeePaise: 2_832, razorpayTaxPaise: 432, ...payment } as PaymentRow,
    refunds: refunded.map((r) => ({ razorpayPaymentId: "pay_1", kind: "staff", status: "processed", ...r }) as RefundRow),
  }) satisfies Pick<PaymentDetail, "payment" | "refunds">;
const words = (rows: Line[]) => rows.map((r) => [r.what, r.n, signed(r.paise)]);

test("the board's payment: 2 × ₹299 on 3+2, the fee on top", () => {
  const s = statement(detail({ ...feeTerms(29_900, 2, "3+2", false), razorpayFeePaise: 1_454, razorpayTaxPaise: 222 }));
  assert.deepEqual(words(s.paid.rows), [["Seats,", "2 × ₹299", "₹598"], ["Buyer fee,", "3% of ₹598", "₹17.94"]]);
  assert.deepEqual([s.paid.total, s.paid.adds, s.paid.included], [61_594, true, null]);
  assert.deepEqual(words(s.fees!.rows), [["Buyer fee", "", "₹17.94"], ["Commission,", "2% of ₹598", "₹11.96"]]);
  assert.equal(s.fees!.keeps, 2_990);
  assert.deepEqual(s.fees!.razorpay, { feePaise: 1_454, taxPaise: 222, after: 1_536 });
});

test("a payment with a coupon: the seats at full price, what it took off, the fee after it", () => {
  const { paid } = statement(detail({ ...feeTerms(31_920, 2, "5+0", false), couponCode: "ROAST20", couponOffPaise: 7_980 }));
  assert.deepEqual(paid.rows, [
    { what: "Seats,", n: "2 × ₹399", paise: 79_800 },
    { what: "Coupon ROAST20,", n: "2 × ₹79.80", paise: -15_960 },
    { what: "Buyer fee,", n: "5% of ₹638.40", paise: 3_192, side: true },
  ]);
  assert.equal(paid.adds, true);
});

test("on every plan, with a coupon and without: the rows add up to the charge, and what Orbit keeps to the HQ app's", () => {
  for (const plan of ["5+0", "3+2"] as const)
    for (const included of [false, true])
      for (const percent of [0, 1, 33, 99]) {
        const unit = percent ? couponPrice(39_950, { percent, offPaise: null }) : 39_950;
        const t = feeTerms(unit, 3, plan, included);
        const d = detail({ ...t, ...(percent && { couponCode: "ROAST20", couponOffPaise: 39_950 - unit }) });
        const { paid, fees } = statement(d);
        assert.equal(sum(paid.rows), t.amountPaise);
        assert.equal(paid.adds, true);
        assert.equal(paid.rows.length, 1 + Number(percent > 0) + Number(!included));
        assert.equal(paid.included, included ? t.buyerFeePaise : null);
        assert.equal(fees!.keeps, t.buyerFeePaise + t.commissionPaise);
        assert.equal(fees!.keeps - 2_832, orbitSide(d).keeps);
      }
});

test("rows that miss the charge say so, and the total stays the API's", () => {
  const { paid } = statement(detail({ ...feeTerms(29_900, 2, "3+2", false), amountPaise: 61_600 }));
  assert.deepEqual([paid.adds, paid.total], [false, 61_600]);
});

test("nothing captured, nothing kept", () => {
  for (const status of ["created", "expired", "failed"] as const) {
    const s = statement(detail({ ...feeTerms(29_900, 2, "3+2", false), status, razorpayPaymentId: null, razorpayFeePaise: null, razorpayTaxPaise: null }));
    assert.deepEqual([s.fees, s.paid.total], [null, 61_594]);
  }
});

// Orbit's fees: 2 × ₹399 with 20% off, as HQCoupon has it.
const fees = (plan: "5+0" | "3+2", included: boolean, refunded: Refunded = [], razorpayFeePaise: number | null = 2_832) => {
  const d = detail({ ...feeTerms(31_920, 2, plan, included), razorpayFeePaise, razorpayTaxPaise: razorpayFeePaise && 432 }, refunded);
  const f = statement(d).fees!;
  assert.equal(sum(f.rows), f.keeps);
  assert.equal(f.keeps - (razorpayFeePaise ?? 0), orbitSide(d).keeps); // the HQ app's "Orbit keeps"
  if (f.razorpay) assert.equal(f.razorpay.after, orbitSide(d).keeps);
  return f;
};

test("Razorpay's fee is no row: null until it's in, then beside what Orbit keeps", () => {
  const before = fees("5+0", false, [], null);
  assert.deepEqual(words(before.rows), [["Buyer fee", "", "₹31.92"], ["Commission,", "0% of ₹638.40", "₹0"]]);
  assert.deepEqual([before.keeps, before.razorpay], [3_192, null]);
  const after = fees("3+2", false);
  assert.deepEqual(words(after.rows), [["Buyer fee", "", "₹19.16"], ["Commission,", "2% of ₹638.40", "₹12.76"]]);
  assert.deepEqual([after.keeps, after.razorpay], [3_192, { feePaise: 2_832, taxPaise: 432, after: 360 }]);
});

test("Orbit's fees with the fee in the price: the commission is on what's left of it", () => {
  const f = fees("3+2", true, [], null);
  assert.deepEqual(words(f.rows), [["Buyer fee, in the price", "", "₹18.60"], ["Commission,", "2% of ₹619.80", "₹12.40"]]);
  assert.equal(f.keeps, 3_100);
});

test("Orbit's fees after refunds: what they handed back is its own line", () => {
  const given = (f: ReturnType<typeof fees>) => [...f.rows.filter((r) => r.what === "Given back with refunds").map((r) => r.paise), f.keeps, f.razorpay!.after].map((n) => signed(n));
  // One ticket's price back: half the commission; the fee on top stays.
  assert.deepEqual(given(fees("3+2", false, [{ amountPaise: 31_920 }])), ["−\u00a0₹6.38", "₹25.54", "−\u00a0₹2.78"]);
  // Half the price back with the fee in it: half of both.
  assert.deepEqual(given(fees("3+2", true, [{ amountPaise: 31_920 }])), ["−\u00a0₹15.50", "₹15.50", "−\u00a0₹12.82"]);
  // All of it back, the fee on top too, wherever each refund stands: Orbit is down Razorpay's fee.
  assert.deepEqual(given(fees("3+2", false, [{ amountPaise: 60_000 }, { amountPaise: 5_756, status: "failed" }])), ["−\u00a0₹31.92", "₹0", "−\u00a0₹28.32"]);
  // The buyer's own refund: the price, never the fee on top.
  assert.deepEqual(given(fees("5+0", false, [{ amountPaise: 63_840, kind: "request" }])), ["₹31.92", "₹3.60"]);
  // A second payment on the order going back isn't this sale's.
  assert.deepEqual(given(fees("5+0", false, [{ amountPaise: 67_032, razorpayPaymentId: "pay_2" }])), ["₹31.92", "₹3.60"]);
});

test("a slot's payment: one price for the whole booking, no seats", () => {
  const { paid } = statement(detail({ ...feeTerms(1_60_000, 1, "3+2", false), kind: "slot" }));
  assert.deepEqual(words(paid.rows), [["Slot", "", "₹1,600"], ["Buyer fee,", "3% of ₹1,600", "₹48"]]);
  assert.ok(paid.adds);
});
