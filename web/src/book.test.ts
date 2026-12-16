import assert from "node:assert/strict";
import { test } from "node:test";
import { feeTerms, type PayOrder, PAYMENT_STATUSES, refundSays, type Verified } from "@orbit/contract";
import { feePercent, onePage, review } from "./app/(flow)/event/[slug]/book/fee.ts";
import { afterClosed, afterPaid, ALREADY, CONFIRMING, FAILED_LATE, reopen, SIGNED_OUT } from "./app/(flow)/event/[slug]/book/next.ts";

// Book's rules for money (app/(flow)/event/[slug]/book/next.ts): once Razorpay has said paid, Pay never opens again but
// on a bad signature, and an order someone is already paying never opens twice.

const ok = (status: Verified["status"], bookingId: string | null = null, reason?: string) => ({ ok: true as const, data: { status, bookingId, reason } });
const err = (error: string, status = 500) => ({ ok: false as const, status, error: { error, message: `said ${error}` } });
const o: PayOrder = { orderId: "order_A", amountPaise: 10300, keyId: "rzp_test_x", already: true, breakdown: { pricePaise: 10000, feePaise: 300, feeIncluded: false, amountPaise: 10300 } };
const every = [...PAYMENT_STATUSES, "confirming", "pending"] as const;

test("after Razorpay says paid, nothing but a bad signature offers Pay again", () => {
  assert.deepEqual(afterPaid(ok("paid", "b1")), { ticket: "b1" });
  assert.deepEqual(afterPaid(ok("paid")), { wait: CONFIRMING });
  assert.deepEqual(afterPaid(ok("confirming")), { wait: CONFIRMING });
  assert.deepEqual(afterPaid(ok("pending")), { wait: CONFIRMING });
  assert.deepEqual(afterPaid(err("server")), { wait: CONFIRMING });
  assert.deepEqual(afterPaid(err("tooMany", 429)), { wait: CONFIRMING });
  assert.deepEqual(afterPaid(null), { wait: SIGNED_OUT }); // signed out mid-payment: a wait, never off to sign-in
  assert.deepEqual(afterPaid(err("badSignature", 400)), { say: "said badSignature" });
  // Money back, or none taken: that order is done, pick again.
  assert.deepEqual(afterPaid(ok("refundPending", null, "fewLeft")), { say: refundSays("fewLeft"), restart: true });
  assert.deepEqual(afterPaid(ok("refunded")), { say: refundSays(), restart: true });
  for (const s of ["failed", "expired"] as const) assert.deepEqual(afterPaid(ok(s)), { say: FAILED_LATE, restart: true });
  for (const s of every) assert.ok(!("order" in afterPaid(ok(s))) && !("out" in afterPaid(ok(s))), s);
});

test("after checkout closes, Pay stays on the same order unless money moved", () => {
  assert.deepEqual(afterClosed(ok("created")), { say: ["Payment not completed", "Nothing was charged."] });
  assert.deepEqual(afterClosed(ok("expired")), { say: ["Payment not completed", "Nothing was charged."] });
  assert.deepEqual(afterClosed(ok("failed")), { say: ["Payment failed", "Try again, or pay another way."] });
  assert.ok("say" in afterClosed(ok("pending")) && !("restart" in afterClosed(ok("pending"))));
  assert.deepEqual(afterClosed(ok("pending")), { say: ["Waiting for your UPI app", "If you approved it, your ticket comes shortly. Otherwise nothing was charged."] });
  assert.deepEqual(afterClosed(ok("paid", "b1")), { ticket: "b1" });
  assert.deepEqual(afterClosed(ok("confirming")), { wait: CONFIRMING });
  assert.deepEqual(afterClosed(ok("refunded", null, "fewLeft")), { say: refundSays("fewLeft"), restart: true });
  assert.deepEqual(afterClosed(null), { out: true });
  assert.ok("say" in afterClosed(err("server")));
  assert.deepEqual(afterClosed(err("server")), { say: ["We couldn’t check that payment", "Try again in a minute."] });
});

// The status line's words (W29): a bold line over a quiet one, as the BookFailed, BookPending and BookConfirm boards say.
test("each outcome is a bold line and a quiet one", () => {
  assert.deepEqual(CONFIRMING, ["Confirming your payment", "Razorpay takes a minute or two."]);
  assert.deepEqual(SIGNED_OUT, ["Confirming your payment", "You’ve been signed out. Sign in and open Book again to see your ticket."]);
  assert.deepEqual(ALREADY, ["You’re already paying for this ticket", "Finish there, or wait a few minutes."]);
  assert.deepEqual(FAILED_LATE, ["That payment didn’t go through", "If money left your account, your bank sends it back."]);
});

test("an order already open opens only if nothing was taken on it", () => {
  for (const s of ["created", "failed", "expired"] as const) assert.deepEqual(reopen(o, ok(s)), { order: o });
  assert.deepEqual(reopen(o, ok("pending")), { say: ALREADY });
  assert.deepEqual(reopen(o, err("server")), { say: ALREADY });
  assert.deepEqual(reopen(o, null), { out: true }); // signed out before paying: sign in, nothing to lose
  assert.deepEqual(reopen(o, ok("paid", "b1")), { ticket: "b1" });
  assert.deepEqual(reopen(o, ok("confirming")), { wait: CONFIRMING });
});

// Review's "3% of ₹598": the fee % found by matching the order's fee against the two plans (fee.ts).
test("the fee % is the one plan whose fee matches, else none", () => {
  assert.equal(feePercent(29900, 2, 1794), 3); // 2 × ₹8.97 on the 3% + 2% plan
  assert.equal(feePercent(29900, 2, 2990), 5); // 2 × ₹14.95 on the 5% + 0% plan
  assert.equal(feePercent(29900, 2, 0), null); // fee included: nothing on top
  assert.equal(feePercent(29900, 2, 1800), null); // fits no plan
  assert.equal(feePercent(5, 1, 0), null); // both plans round to nothing: unclear
  assert.equal(feePercent(10, 1, 0), null); // no fee on top, though 3% of 10 paise rounds to it
});

// Review's total is the order's amount, which is what Razorpay's checkout charges, and the lines above it add up to it.
test("Review's statement adds up to the amount Razorpay is asked for", () => {
  for (const [plan, inc, pct] of [["3+2", false, 3], ["5+0", false, 5], ["3+2", true, null]] as const) {
    const t = feeTerms(29900, 2, plan, inc);
    const order: PayOrder = { orderId: "order_A", amountPaise: t.amountPaise, keyId: "rzp_test_x", already: false,
      breakdown: { pricePaise: t.pricePaise, feePaise: inc ? 0 : t.buyerFeePaise, feeIncluded: inc, amountPaise: t.amountPaise } };
    const r = review(order, 2);
    assert.equal(r.total, order.amountPaise, plan);
    assert.equal(r.total, order.breakdown.amountPaise, plan);
    assert.equal(r.unit * 2 + (r.fee ?? 0), r.total, plan);
    assert.equal(r.pct, pct, plan);
  }

  // A paise price rounds per seat: 10 × ₹49.50 on 3% is ₹14.90, not 3% of ₹495 (₹14.85), so the note is left out.
  const t = feeTerms(4950, 10, "3+2", false);
  const r = review({ orderId: "order_A", amountPaise: t.amountPaise, keyId: "rzp_test_x", already: false,
    breakdown: { pricePaise: t.pricePaise, feePaise: t.buyerFeePaise, feeIncluded: false, amountPaise: t.amountPaise } }, 10);
  assert.equal(r.fee, 1490);
  assert.equal(r.pct, null);
  assert.equal(r.total, 49500 + 1490);
});

test("only an event whose every ticket type is free books on one page", () => {
  const t = (pricePaise: number) => ({ pricePaise });
  assert.equal(onePage([t(0)]), true);
  assert.equal(onePage([t(0), t(0)]), true);
  assert.equal(onePage([t(29900)]), false); // paid, fee on top or included (the price is above 0 either way): two steps
  assert.equal(onePage([t(29900), t(0)]), false); // paid with a free type: two steps (call 11)
  assert.equal(onePage([]), false);
});
