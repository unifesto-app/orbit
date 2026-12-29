import assert from "node:assert/strict";
import { test } from "node:test";
import { couponPrice, feeTerms, orbitSide, type PaymentDetail, type PaymentRow, type RefundRow } from "@orbit/contract";
import { boughtLine, feeRows, paidRows, signed, ticketPrice } from "./app/(console)/money/paid.ts";

const sum = (rows: ReturnType<typeof paidRows>) => rows.reduce((n, r) => n + r.paise, 0);

test("a payment with a coupon: the seats at full price, what it took off, the fee after it", () => {
  const t = feeTerms(31_920, 2, "5+0", false);
  const rows = paidRows({ ...t, couponCode: "ROAST20", couponOffPaise: 7_980 });
  assert.deepEqual(rows, [
    { what: "Seats,", n: "2 × ₹399", paise: 79_800 },
    { what: "Coupon ROAST20,", n: "2 × ₹79.80", paise: -15_960 },
    { what: "Buyer fee,", n: "5% of ₹638.40", paise: 3_192 },
  ]);
  assert.equal(sum(rows), t.amountPaise);
});

test("the rows add up to what was charged on every plan, with a coupon and without", () => {
  for (const plan of ["5+0", "3+2"] as const)
    for (const included of [false, true])
      for (const percent of [0, 1, 33, 99]) {
        const unit = percent ? couponPrice(39_950, { percent, offPaise: null }) : 39_950;
        const t = feeTerms(unit, 3, plan, included);
        const rows = paidRows({ ...t, ...(percent && { couponCode: "ROAST20", couponOffPaise: 39_950 - unit }) });
        assert.equal(sum(rows), t.amountPaise);
        assert.equal(rows.length, 1 + Number(percent > 0) + Number(!included));
      }
});

test("a booking's price, and one a coupon made free", () => {
  const t = (pricePaise: number, couponCode?: string, claimed?: true) => ticketPrice({ pricePaise, couponCode, claimed });
  assert.deepEqual([t(39_900), t(39_900, "ROAST20"), t(0, "ROAST20"), t(0)], ["₹399", "₹399 before ROAST20", "Free by ROAST20", "Free"]);
  assert.deepEqual([t(39_900, undefined, true), t(0, "ROAST20", true)], ["Claimed seat", "Claimed seat"]);
});

test("a booker's payment says how many it bought once friends claimed some", () => {
  const b = (quantity: number, bought?: number) => boughtLine({ quantity, payment: { id: "p", status: "paid", amountPaise: 1, quantity: bought } });
  assert.deepEqual([b(2, 3), b(3, 3), b(3), boughtLine({ quantity: 1, payment: null })], ["3 bought", null, null, null]);
});

// Orbit's fees: 2 × ₹399 with 20% off, as the board has it.
const detail = (plan: "5+0" | "3+2", included: boolean, refunded: Partial<RefundRow>[] = [], razorpayFeePaise: number | null = 2_832) =>
  ({
    payment: { ...feeTerms(31_920, 2, plan, included), status: "paid", razorpayPaymentId: "pay_1", razorpayFeePaise, razorpayTaxPaise: razorpayFeePaise && 432 } as unknown as PaymentRow,
    refunds: refunded.map((r) => ({ razorpayPaymentId: "pay_1", kind: "staff", status: "processed", ...r }) as RefundRow),
    refundablePaise: 0,
  }) satisfies PaymentDetail;
const seen = (d: PaymentDetail) => {
  const f = feeRows(d);
  assert.equal(sum(f.rows), f.keeps);
  assert.equal(f.keeps, orbitSide(d).keeps); // the HQ app's "Orbit keeps"
  return [...f.rows.map((r) => [r.what, r.n, signed(r.paise)]), ["Orbit keeps", f.note, signed(f.keeps)]];
};

test("Orbit's fees with the fee on top: both parts, less Razorpay's once it's in", () => {
  assert.deepEqual(seen(detail("5+0", false, [], null)), [["Buyer fee", "", "₹31.92"], ["Commission,", "0% of ₹638.40", "₹0"], ["Orbit keeps", "Razorpay’s fee not in yet", "₹31.92"]]);
  assert.deepEqual(seen(detail("3+2", false)), [
    ["Buyer fee", "", "₹19.16"], ["Commission,", "2% of ₹638.40", "₹12.76"], ["Razorpay’s fee, with GST of", "₹4.32", "− ₹28.32"], ["Orbit keeps", "After Razorpay’s fee", "₹3.60"],
  ]);
});

test("Orbit's fees with the fee in the price: the commission is on what's left of it", () => {
  assert.deepEqual(seen(detail("3+2", true, [], null)), [["Buyer fee, in the price", "", "₹18.60"], ["Commission,", "2% of ₹619.80", "₹12.40"], ["Orbit keeps", "Razorpay’s fee not in yet", "₹31"]]);
});

test("Orbit's fees after refunds: what they handed back is its own line", () => {
  const given = (d: PaymentDetail) => seen(d).filter(([w]) => w === "Given back with refunds" || w === "Orbit keeps").map((r) => r[2]);
  // One ticket's price back: half the commission; the fee on top stays.
  assert.deepEqual(given(detail("3+2", false, [{ amountPaise: 31_920 }])), ["− ₹6.38", "− ₹2.78"]);
  // Half the price back with the fee in it: half of both.
  assert.deepEqual(given(detail("3+2", true, [{ amountPaise: 31_920 }])), ["− ₹15.50", "− ₹12.82"]);
  // All of it back, the fee on top too, wherever each refund stands: Orbit is down Razorpay's fee.
  assert.deepEqual(given(detail("3+2", false, [{ amountPaise: 60_000 }, { amountPaise: 5_756, status: "failed" }])), ["− ₹31.92", "− ₹28.32"]);
  // The buyer's own refund: the price, never the fee on top.
  assert.deepEqual(given(detail("5+0", false, [{ amountPaise: 63_840, kind: "request" }])), ["₹3.60"]);
  // A second payment on the order going back isn't this sale's.
  assert.deepEqual(given(detail("5+0", false, [{ amountPaise: 67_032, razorpayPaymentId: "pay_2" }])), ["₹3.60"]);
});
