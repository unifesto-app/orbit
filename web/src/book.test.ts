import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { couponPrice, type CouponTerms, feeTerms, formatPrice, type FreeByCoupon, type MyTickets, type PayOrder, PAYMENT_STATUSES, type Verified } from "@orbit/contract";
import { ahead, feePercent, feesOf, onePage, review } from "./app/(flow)/event/[slug]/book/fee.ts";
import { answersOf, answerTo, type Asked, namesOf, others, seatsOf, teamNameOf, unanswered, withAnswer } from "./app/(flow)/event/[slug]/book/names.ts";
import { keepCode, keptCode } from "./app/(flow)/event/[slug]/book/kept.ts";
import { bookOf, heldOf, teamLine } from "./app/(flow)/event/[slug]/book/tiers.ts";
import { afterClosed, afterPaid, ALREADY, because, checkAfter, checkFirst, codeAfterBook, codeKept, CONFIRMING, dropsCode, FAILED_LATE, firstNext, have, keepsOrder, moves, type Next, PAY_OPEN, paise, openOn, pickOf, refunded, refusal, remember, reopen, replacing, SIGNED_OUT, UNREACHED, waitingOn, waitOn, turnsTo } from "./app/(flow)/event/[slug]/book/next.ts";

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
  assert.deepEqual(afterPaid(ok("refundPending", null, "fewLeft")), { say: refunded("fewLeft"), restart: true, done: true });
  assert.deepEqual(afterPaid(ok("refunded")), { say: refunded(), restart: true, done: true });
  assert.deepEqual(afterPaid(ok("refunded", null, "fewLeft"), 61594), { say: refunded("fewLeft", 61594), restart: true, done: true });
  for (const s of ["failed", "expired"] as const) assert.deepEqual(afterPaid(ok(s)), { say: FAILED_LATE, restart: true, done: true });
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
  assert.deepEqual(afterClosed(ok("refunded", null, "fewLeft")), { say: refunded("fewLeft"), restart: true, done: true });
  assert.deepEqual(afterClosed(ok("refundPending", null, "cancelled"), 61594), { say: refunded("cancelled", 61594), restart: true, done: true });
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
  assert.deepEqual(reopen(o, ok("pending")), { say: ALREADY, open: o.orderId });
  // After a reload Book remembers it, so another pick reads it before asking (API39).
  assert.deepEqual(remember(undefined, reopen(o, ok("pending")) as Next), { orderId: o.orderId });
  assert.deepEqual(reopen(o, err("server")), { say: ALREADY, open: o.orderId });
  assert.deepEqual(reopen(o, null), { out: true }); // signed out before paying: sign in, nothing to lose
  assert.deepEqual(reopen(o, ok("paid", "b1")), { ticket: "b1" });
  assert.deepEqual(reopen(o, ok("confirming")), { wait: CONFIRMING });
  // Continue found it already refunded: its own amount, as Book never held it.
  assert.deepEqual(reopen(o, ok("refunded", null, "fewLeft")), { say: refunded("fewLeft", 10300), restart: true, done: true });
});

// The refund line (W30, BookRefunded board): how much, then why and when ("usually": the owner, question 2).
test("money that went back says how much, why, and when", () => {
  const when = " Your bank usually shows it in 5–7 working days.";
  const why = {
    fewLeft: "That sold out while you were paying.",
    booked: "You already have this ticket.",
    cancelled: "This event was cancelled.",
    ended: "This event has ended.",
    closed: "Booking closed while you were paying.",
    notOpen: "Booking isn’t open yet.",
    tooMany: "That’s more tickets than one person can book.",
    seatCheck: "We couldn’t give you this ticket.", // any other reason
  };
  for (const [reason, line] of Object.entries(why)) {
    assert.deepEqual(refunded(reason, 61594), ["₹615.94 refunded in full", line + when], reason);
    assert.deepEqual(refunded(reason), ["Refunded in full", line + when], reason);
  }
  assert.deepEqual(refunded(undefined, 61594), ["₹615.94 refunded in full", why.seatCheck + when]);
  assert.deepEqual(refunded("fewLeft", 129900), ["₹1,299 refunded in full", why.fewLeft + when]);
  assert.deepEqual(refunded("fewLeft", 0), ["Refunded in full", why.fewLeft + when]); // no amount, never "Free refunded"
  assert.deepEqual(afterPaid(ok("refunded", null, "booked"), 10300), { say: ["₹103 refunded in full", why.booked + when], restart: true, done: true });
  // A refund on a payment that had a booking was asked for later, maybe in part: never the order's whole amount.
  assert.deepEqual(afterPaid(ok("refunded", "b1"), 61594), { say: refunded(), restart: true, done: true });
});

// The amount comes from the page (actions.ts), so it is only words: a whole number of paise, or none.
test("only a whole number of paise reaches the refund line", () => {
  assert.equal(paise(61594), 61594);
  assert.equal(paise(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
  for (const bad of [undefined, null, 0, -1, 1.5, NaN, Infinity, 2 ** 53, "61594", {}]) assert.equal(paise(bad), undefined, String(bad));
});

// Check again works on the order the wait is about, through every "Confirming" (Continue's already-open order included).
test("a wait keeps its order until the answer names another", () => {
  const first = waitOn({ orderId: "order_B", amountPaise: 20600 }, null, null); // Continue: an order Book never held
  assert.deepEqual(first, { orderId: "order_B", amountPaise: 20600 });
  assert.deepEqual(waitOn({}, first, null), first); // Check again: still confirming, no order in the answer
  assert.deepEqual(waitOn({}, null, o), { orderId: "order_A", amountPaise: 10300 }); // Pay: Review's order
  assert.deepEqual(waitOn({}, first, o), first);
});

test("the order's amount changes only the refund line's words", () => {
  for (const s of every) {
    for (const f of [afterPaid, afterClosed]) {
      const a = f(ok(s, null, "fewLeft"));
      const b = f(ok(s, null, "fewLeft"), 61594);
      if (s === "refunded" || s === "refundPending") assert.deepEqual({ ...b, say: null }, { ...a, say: null }, s);
      else assert.deepEqual(b, a, s);
    }
  }
  for (const f of [afterPaid, afterClosed]) {
    for (const r of [null, err("server"), err("badSignature", 400), err("tooMany", 429)]) assert.deepEqual(f(r, 61594), f(r), String(r?.error.error));
  }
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

// A coupon on Review (EVENT19): the plan's sums, ₹399 × 2 with 20% off, on each plan. The lines add up to what Razorpay is
// asked for, and the fee's math is on the price after it.
test("Review with a coupon: full price, what comes off, the fee on what's left, and Pay's own total", () => {
  const of = (terms: CouponTerms, plan: "3+2" | "5+0", inc: boolean): PayOrder => {
    const t = feeTerms(couponPrice(39900, terms), 2, plan, inc);
    return { orderId: "order_A", amountPaise: t.amountPaise, keyId: "rzp_test_x", already: false,
      breakdown: { pricePaise: t.pricePaise, feePaise: inc ? 0 : t.buyerFeePaise, feeIncluded: inc, amountPaise: t.amountPaise, fullPaise: 79800, coupon: { code: "ROAST20", offPaise: 79800 - t.pricePaise, percent: terms.percent } } };
  };
  for (const [plan, inc, fee, pct, total] of [["5+0", false, 3192, 5, "₹670.32"], ["3+2", false, 1916, null, "₹657.56"], ["5+0", true, null, null, "₹638.40"], ["3+2", true, null, null, "₹638.40"]] as const) {
    const order = of({ percent: 20, offPaise: null }, plan, inc);
    const r = review(order, 2, plan);
    assert.deepEqual([r.unit, r.full, r.coupon?.code, r.coupon?.math, r.coupon?.offPaise, r.price], [39900, 79800, "ROAST20", "20% off, 2 × ₹79.80", 15960, 63840]);
    assert.deepEqual([r.fee, r.pct, formatPrice(r.total)], [fee, pct, total]);
    assert.equal(r.full - r.coupon!.offPaise + (r.fee ?? 0), r.total);
    assert.equal(r.total, order.amountPaise);
  }
  assert.equal(review(of({ percent: null, offPaise: 10000 }, "5+0", false), 2, "5+0").coupon?.math, "2 × ₹100");
  assert.equal(review(o, 1).coupon, null);
  assert.equal(review(o, 1).full, 10000);
  const free: FreeByCoupon = { free: true, breakdown: { pricePaise: 0, feePaise: 0, feeIncluded: false, amountPaise: 0, fullPaise: 79800, coupon: { code: "ONUS", offPaise: 79800, percent: 100 } } };
  const r = review(free, 2, "5+0");
  assert.deepEqual([r.full, r.coupon?.offPaise, r.coupon?.math, r.fee, r.total, formatPrice(r.total)], [79800, 79800, "100% off, 2 × ₹399", null, 0, "Free"]);
});

const COUPON_ERRORS = ["couponUnknown", "couponEnded", "couponUsedUp", "couponFew", "couponNotFor", "couponFreeFew", "couponChanged", "couponPays", "tooManyCodes"];

// What a refusal does. Apply keeps the order on Review for the code's own refusals and for a busy API; an answer about the
// event (`off`) takes Review back, as its order would only be refunded.
test("a code's refusal is only about the code; the event's own go as before", () => {
  const of = (status: number, error: string) => refusal(status, { error, message: "Why." });
  for (const e of COUPON_ERRORS) assert.deepEqual(of(e === "tooManyCodes" ? 429 : 409, e), { code: "Why." }, e);
  for (const e of ["cancelled", "ended", "closed", "changed", "tooMany", "onTeam"]) assert.deepEqual(of(409, e), { say: "Why.", off: true }, e);
  assert.deepEqual([of(404, "notFound"), of(403, "tooYoung"), of(400, "free")], Array(3).fill({ say: "Why.", off: true }));
  for (const [s, e] of [[0, "offline"], [429, "tooMany"], [502, "paymentsDown"], [503, "paymentsOff"], [500, "server"]] as const) assert.deepEqual(of(s, e), { say: "Why." }, e);
  for (const e of ["teamTaken", "notAllowed"]) assert.deepEqual(of(409, e), { say: "Why.", back: true }, e);
  assert.deepEqual(of(409, "answers"), { say: "Why.", back: true, reread: true });
  for (const e of ["fewLeft", "teamSize"]) assert.deepEqual(of(409, e), { say: "Why.", restart: true }, e);

  // The order on Review while a code goes on or off: it can still be paid after these, and not after those.
  for (const e of COUPON_ERRORS) assert.ok(keepsOrder(of(e === "tooManyCodes" ? 429 : 409, e)), e);
  for (const [s, e] of [[0, "offline"], [429, "tooMany"], [502, "paymentsDown"], [503, "paymentsOff"], [500, "server"]] as const) assert.ok(keepsOrder(of(s, e)), e);
  for (const e of ["changed", "cancelled", "ended", "closed", "fewLeft", "teamSize", "answers", "teamTaken", "notAllowed", "tooMany"]) assert.ok(!keepsOrder(of(409, e)), e);
  for (const [s, e] of [[404, "notFound"], [403, "tooYoung"], [400, "free"]] as const) assert.ok(!keepsOrder(of(s, e)), e);
  // One that went back, or was opened in another tab.
  assert.ok(!keepsOrder({ say: refunded("fewLeft"), restart: true }) && keepsOrder({ say: ALREADY }));
});

test("booking a free one that's refused: the code stays only while it still takes something off", () => {
  for (const e of COUPON_ERRORS) assert.deepEqual(codeAfterBook(e, "ONUS"), { ask: true, code: e === "couponPays" ? "ONUS" : undefined }, e);
  for (const e of ["cancelled", "fewLeft", "booked", "answers", "changed", "offline", ""]) assert.deepEqual(codeAfterBook(e, "ONUS"), { ask: false }, e);
});

test("a refusal about the event leaves Tickets as before, and takes Review back; the code's own moves nothing", () => {
  const gone = refusal(409, { error: "cancelled", message: "Why." });
  assert.deepEqual(moves(gone, false), { back: false, reread: false }); // no order up: said, and nothing else
  assert.deepEqual(moves(gone, true), { back: true, reread: true });
  for (const up of [true, false]) {
    for (const r of [{ code: "Why." }, { say: UNREACHED }, { say: ALREADY }, { order: o }, { wait: CONFIRMING }, { link: "abc" }] as Next[]) assert.deepEqual(moves(r, up), { back: false, reread: false }, JSON.stringify(r));
    assert.deepEqual(moves({ say: "Why.", restart: true }, up), { back: true, reread: true });
    assert.deepEqual(moves({ say: "Why.", back: true, reread: true }, up), { back: true, reread: true });
  }
  assert.deepEqual(moves({ say: "Why.", back: true }, false), { back: true, reread: false });
});

const roast: Next = { order: { ...o, breakdown: { ...o.breakdown, fullPaise: 12500, coupon: { code: "ROAST20", offPaise: 2500, percent: 20 } } } };
test("the kept code is Review's, goes once booked, and stays through every other answer", () => {
  assert.equal(codeKept(roast), "ROAST20");
  assert.equal(codeKept({ order: o }, "ROAST20"), undefined); // off
  assert.equal(codeKept({ link: "abc" }, "ROAST20"), undefined); // booked
  for (const r of [{ code: "Why." }, { say: UNREACHED }, { say: "Why.", restart: true }, { say: "Theirs", link: "abc", restart: true }, { wait: CONFIRMING }] as Next[]) assert.equal(codeKept(r, "ROAST20"), "ROAST20", JSON.stringify(r));
});

test("only a code that was on is dropped for full price, and the reason said is why Review shows what it does", () => {
  assert.equal(dropsCode({ code: "Why." }, "ROAST20"), true);
  assert.equal(dropsCode({ code: "Why." }, "ROAST20", true), false); // just typed: Review stays
  assert.equal(dropsCode({ code: "Why." }), false); // nothing to drop: never asks forever
  assert.equal(dropsCode({ say: "Why.", off: true }, "ROAST20"), false);
  assert.deepEqual(because("pays", roast), { ...roast, why: "pays" });
  // /book: couponPays; then /pay: couponUsedUp, so it's at full price because the code is used up.
  assert.deepEqual(because("pays", because("used up", { order: o })), { order: o, why: "used up" });
  const free: Next = { order: { free: true, breakdown: { ...o.breakdown, amountPaise: 0 } } };
  assert.deepEqual(because("pays", free), free);
  assert.deepEqual(because("pays", { say: ALREADY }), { say: ALREADY });
});

// Another pick, or Apply or Remove, after checkout was opened on an order, which may still have a UPI request out (API39).
test("an order still being paid is never replaced by another pick or a code going on or off", () => {
  assert.deepEqual(replacing(ok("pending")), { say: PAY_OPEN });
  assert.ok(keepsOrder({ say: PAY_OPEN }));
  assert.deepEqual(replacing(ok("confirming")), { wait: CONFIRMING }); // never Pay again
  for (const s of ["created", "failed", "expired"] as const) assert.equal(replacing(ok(s)), null, s);
  assert.deepEqual(replacing(ok("paid", "b1")), { ticket: "b1" });
  assert.deepEqual(replacing(ok("paid")), { wait: CONFIRMING });
  for (const s of ["refunded", "refundPending"] as const) assert.deepEqual(replacing(ok(s, null, "fewLeft"), 10300), afterClosed(ok(s, null, "fewLeft"), 10300), s);
  assert.deepEqual(replacing(null), { out: true });
  for (const e of [err("offline", 0), err("tooMany", 429), err("paymentsDown", 502)]) assert.deepEqual(replacing(e), { say: UNREACHED }); // not known: not replaced
});

// /pay's own refusal, when the page didn't know of that order: nothing moves, on Tickets or Review, and the code stays.
test("a last payment still open keeps the pick, Review's order and the code", () => {
  const r = refusal(409, { error: "payOpen", message: PAY_OPEN.join(". "), orderId: "order_A" });
  assert.deepEqual(r, { say: ["Your last payment for this event is still open", "You can change your order once it settles, usually within 10 minutes."], open: "order_A" });
  assert.ok(keepsOrder(r));
  for (const up of [true, false]) assert.deepEqual(moves(r, up), { back: false, reread: false });
  assert.equal(codeKept(r, "ROAST20"), "ROAST20");
  assert.equal(dropsCode(r, "ROAST20"), false);
});

// API39: the order checkout was opened on, or one a payOpen named, through each answer.
const general = pickOf("general", 1), vip = pickOf("vip", 1);
const B = { ...o, orderId: "order_B" };
test("a payOpen after a reload: its order is remembered, read before the next /pay, and its ticket opened", () => {
  assert.equal(checkFirst(undefined, vip), false); // a new page knows of none
  const no = refusal(409, { error: "payOpen", message: "Why.", orderId: "order_A" });
  const was = remember(undefined, no)!;
  assert.deepEqual(was, { orderId: "order_A" }); // its pick and amount aren't known
  for (const pick of [vip, general]) assert.equal(checkFirst(was, pick), true, pick);
  assert.deepEqual(firstNext(was, ok("paid", "b1")), { ticket: "b1" });
  assert.deepEqual(firstNext(was, ok("refunded", null, "fewLeft")), { say: refunded("fewLeft"), restart: true, done: true });
  for (const s of ["created", "failed", "expired"] as const) assert.equal(firstNext(was, ok(s)), null, s);
  for (const e of [err("offline", 0), err("tooMany", 429), err("paymentsDown", 502)]) assert.deepEqual(firstNext(was, e), { say: UNREACHED });
  assert.deepEqual(firstNext(was, null), { out: true });
  // Still pending: /pay says. It refuses another pick, and gives that order's own pick the order back.
  assert.equal(firstNext(was, ok("pending")), "ask");
  assert.equal(remember(was, no), was);
  assert.equal(checkAfter(was, false, o), false);
  // Over an hour old, /pay lets another pick through: read again before it shows.
  assert.equal(checkAfter(was, false, B), true);
  // A pick we know isn't asked about while it's pending.
  assert.deepEqual(firstNext({ ...was, pick: general }, ok("pending")), { say: PAY_OPEN });
  // Confirming, from Tickets or a Review of another order: Check again asks about the old one, and never says that one's amount.
  const wait = waitingOn(was, firstNext(was, ok("confirming")) as Next);
  assert.deepEqual(wait, { wait: CONFIRMING, orderId: "order_A", amountPaise: undefined });
  for (const paying of [null, B]) assert.deepEqual(waitOn(wait as { orderId?: string }, null, paying), { orderId: "order_A", amountPaise: undefined });
  assert.equal(remember(was, wait), was);
});

test("the same pick given another order: the one before is read before that shows", () => {
  const was = { orderId: "order_A", amountPaise: 10300, pick: general };
  assert.equal(checkFirst(was, general), false);
  for (const pick of [vip, pickOf("general", 2), pickOf("general", 1, "ROAST20")]) assert.equal(checkFirst(was, pick), true, pick);
  assert.equal(checkAfter(was, false, o), false); // its own
  assert.equal(checkAfter(was, false, B), true);
  assert.equal(checkAfter(was, true, B), false); // read already
  assert.equal(checkAfter(undefined, false, B), false);
  assert.deepEqual(waitingOn(was, { wait: CONFIRMING }), { wait: CONFIRMING, orderId: "order_A", amountPaise: 10300 });
  // What's remembered: kept by its own order and by every refusal; ended by another order, or its own status.
  assert.equal(remember(was, { order: o }), was);
  for (const e of ["fewLeft", "teamSize", "changed", "answers", "couponEnded", "payOpen"]) assert.equal(remember(was, refusal(409, { error: e, message: "Why." })), was, e);
  assert.equal(remember(was, { say: have("General"), restart: true }), was);
  assert.equal(remember(was, afterClosed(ok("pending")) as Next), was);
  assert.deepEqual(remember(was, refusal(409, { error: "payOpen", message: "Why.", orderId: "order_X" })), { orderId: "order_X" });
  assert.equal(remember(was, { order: B }), undefined);
  for (const s of ["refunded", "refundPending"] as const) assert.equal(remember(was, replacing(ok(s)) as Next), undefined, s);
  assert.equal(remember(was, afterPaid(ok("failed")) as Next), undefined);
});

// Apply's answer was lost, and it's tapped again: the open order is this page's own.
test("a code put on again is never told someone's already paying, unless they are", () => {
  assert.deepEqual(reopen(o, ok("created"), true), { order: o });
  for (const r of [err("offline", 0), err("tooMany", 429), err("paymentsDown", 502)]) assert.deepEqual(reopen(o, r, true), { say: UNREACHED, open: o.orderId });
  assert.deepEqual(reopen(o, ok("pending"), true), { say: ALREADY, open: o.orderId });
});

test("the code that's on is kept for its own event, and storage that's off still keeps it till a reload", () => {
  const all = new Map<string, string>();
  const was = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const put = (value: unknown) => Object.defineProperty(globalThis, "sessionStorage", { value, configurable: true });
  try {
    put({ getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k) });
    keepCode("asha", "e1", "ROAST20");
    assert.deepEqual([keptCode("asha", "e1"), keptCode("asha", "e2"), keptCode("ravi", "e1")], ["ROAST20", undefined, undefined]);
    keepCode("asha", "e1", undefined);
    assert.equal(keptCode("asha", "e1"), undefined);
    assert.equal(all.size, 0);
    all.set("orbit.coupon.asha.e3", "ONUS"); // from before a reload
    assert.equal(keptCode("asha", "e3"), "ONUS");
    put(undefined);
    keepCode("asha", "e1", "ROAST20");
    assert.deepEqual([keptCode("asha", "e1"), keptCode("ravi", "e1")], ["ROAST20", undefined]);
    keepCode("asha", "e1", undefined);
    assert.equal(keptCode("asha", "e1"), undefined);
  } finally {
    if (was) Object.defineProperty(globalThis, "sessionStorage", was);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});

// The host's fee plan on the public event (W32). The web can go out before the API that sends it, so without it (or with
// a plan this web doesn't know) Book is as before: Tickets says "fee at Review" and Review matches the fee to a plan.
test("without the host's plan from the API, Book is as before", () => {
  const before = { id: "e1", slug: "open-mic", title: "Open Mic", tiers: [] };
  assert.equal(feesOf(before), null);
  assert.equal(feesOf({ ...before, feePlan: "4+1", feeIncluded: false }), null);
  assert.equal(feesOf({ ...before, feePlan: "3+2" }), null);
  assert.equal(feesOf(null), null);
  assert.equal(ahead(29900, 2, feesOf(before)), null); // Tickets: "2 tickets · fee at Review"
  const t = feeTerms(29900, 2, "3+2", false);
  const order: PayOrder = { orderId: "order_A", amountPaise: t.amountPaise, keyId: "rzp_test_x", already: false,
    breakdown: { pricePaise: t.pricePaise, feePaise: t.buyerFeePaise, feeIncluded: false, amountPaise: t.amountPaise } };
  assert.deepEqual(review(order, 2, feesOf(before)?.feePlan), review(order, 2));
  assert.equal(review(order, 2).pct, 3);
});

test("with the host's plan, Tickets' fee is what Review's order and Razorpay charge", () => {
  const event = { id: "e1", tiers: [], host: { id: "h1" }, feePlan: "3+2", feeIncluded: false };
  assert.deepEqual(feesOf(event), { feePlan: "3+2", feeIncluded: false });
  for (const fees of [{ feePlan: "3+2", feeIncluded: false }, { feePlan: "5+0", feeIncluded: false }, { feePlan: "3+2", feeIncluded: true }, { feePlan: "5+0", feeIncluded: true }] as const) {
    for (const [unit, n] of [[29900, 2], [4950, 10], [100, 1], [120000, 3]] as const) {
      const early = ahead(unit, n, fees)!;
      // The order the API makes on the same plan (payments/routes.ts runs feeTerms on the host's plan).
      const t = feeTerms(unit, n, fees.feePlan, fees.feeIncluded);
      const r = review({ orderId: "order_A", amountPaise: t.amountPaise, keyId: "rzp_test_x", already: false,
        breakdown: { pricePaise: t.pricePaise, feePaise: t.feeIncluded ? 0 : t.buyerFeePaise, feeIncluded: t.feeIncluded, amountPaise: t.amountPaise } }, n, fees.feePlan);
      const label = `${fees.feePlan} ${fees.feeIncluded} ${unit}×${n}`;
      assert.equal(early.feeIncluded, fees.feeIncluded, label);
      assert.equal(fees.feeIncluded ? null : early.buyerFeePaise, r.fee, label); // Tickets' "+ ₹17.94 fee", Review's fee line
      assert.equal(early.amountPaise, r.total, label); // Tickets' price plus its fee is Review's total and Pay's amount
      assert.equal(unit * n + (fees.feeIncluded ? 0 : early.buyerFeePaise), r.total, label);
    }
  }
  // The boards' 2 × ₹299: ₹17.94 on top (₹615.94) on 3%, ₹29.90 (₹627.90) on 5%, nothing on top included.
  const three = ahead(29900, 2, { feePlan: "3+2", feeIncluded: false })!;
  assert.deepEqual([three.buyerFeePaise, three.amountPaise], [1794, 61594]);
  assert.equal(ahead(29900, 2, { feePlan: "5+0", feeIncluded: false })!.amountPaise, 62790);
  assert.equal(ahead(29900, 2, { feePlan: "5+0", feeIncluded: true })!.amountPaise, 59800);
  // A free pick, or none, has no fee to say.
  assert.equal(ahead(0, 2, { feePlan: "3+2", feeIncluded: false }), null);
  assert.equal(ahead(29900, 0, { feePlan: "3+2", feeIncluded: false }), null);
});

test("Review's % comes from the host's plan when its fee is the order's, else from matching", () => {
  assert.equal(feePercent(20, 1, 1), null); // 3% and 5% of 20 paise both round to 1: unclear without the plan
  assert.equal(feePercent(20, 1, 1, "3+2"), 3);
  assert.equal(feePercent(20, 1, 1, "5+0"), 5);
  assert.equal(feePercent(29900, 2, 1794, "3+2"), 3);
  assert.equal(feePercent(29900, 2, 2990, "3+2"), 5); // the host moved to 5% after the page loaded: the order's fee decides
  assert.equal(feePercent(29900, 2, 1800, "3+2"), null);
  assert.equal(feePercent(29900, 2, 0, "5+0"), null); // included: nothing on top
});

test("only an event whose every ticket type is free books on one page", () => {
  const t = (pricePaise: number) => ({ pricePaise });
  assert.equal(onePage([t(0)]), true);
  assert.equal(onePage([t(0), t(0)]), true);
  assert.equal(onePage([t(29900)]), false); // paid, fee on top or included (the price is above 0 either way): two steps
  assert.equal(onePage([t(29900), t(0)]), false); // paid with a free type: two steps (call 11)
  assert.equal(onePage([]), false);
});

// Whether Book shows, and its rows (tiers.ts): on load, and when the types are read again after a refund (W30). When
// nothing can be booked, every type is off and says why, never "N left".
test("nothing to book turns every type off, saying why", () => {
  const at = Date.parse("2026-12-16T10:00:00Z");
  const type = (name: string, left: number | null, note = "Open seating") =>
    ({ id: name, name, note, pricePaise: 29900, quantity: left === null ? null : 20, left, salesStartAt: null, salesEndAt: null, perPersonLimit: 10 });
  const event = (status: string, tiers: ReturnType<typeof type>[]) =>
    ({ status, startsAt: "2026-12-19T14:30:00Z", endsAt: "2026-12-19T16:30:00Z", publishedAt: "2026-12-01T00:00:00Z", pricePaise: 29900, tiers }) as unknown as Parameters<typeof bookOf>[0];
  const rows = (r: ReturnType<typeof bookOf>) => r.tiers.map((t) => [t.line, t.off]);

  const open = bookOf(event("published", [type("General", 8), type("Front row", 0)]), at);
  assert.equal(open.open, true);
  assert.deepEqual(rows(open), [["Open seating · 8 left", false], ["Open seating · Sold out", true]]);

  const cancelled = bookOf(event("cancelled", [type("General", 8), type("Front row", null)]), at);
  assert.equal(cancelled.open, false);
  assert.deepEqual(rows(cancelled), [["Open seating · Closed", true], ["Open seating · Closed", true]]);

  const soldOut = bookOf(event("published", [type("General", 0), type("Front row", 0)]), at);
  assert.equal(soldOut.open, false);
  assert.equal(soldOut.status.kind, "soldOut");
  assert.deepEqual(rows(soldOut), [["Open seating · Sold out", true], ["Open seating · Sold out", true]]);

  assert.equal(bookOf(event("published", []), at).open, false);
});

// Which types read "Already yours" (W31): a confirmed ticket of this event, as the API's "booked" counts them. A cancelled
// or refunded one has no link and doesn't count, nor does a ticket for another event. The mark is on bookOf, so the
// types read again after a refund (actions.ts fresh) keep it.
test("a type they hold is theirs and can't be picked; cancelled (a refund cancels too) or another event's isn't", () => {
  const at = Date.parse("2026-12-16T10:00:00Z");
  const ticket = (eventId: string, typeId: string, status: string, link: string | null) => ({ status, link, ticketType: { id: typeId, name: typeId }, event: { id: eventId } });
  const mine = {
    upcoming: [ticket("e1", "General", "confirmed", "L1"), ticket("e2", "Front row", "confirmed", "L2"), ticket("e1", "Standing", "cancelled", "L3"), ticket("e1", "Balcony", "confirmed", null), ticket("e1", "Front row", "cancelledByHost", "L4")],
    past: [ticket("e1", "Balcony", "cancelled", null)],
  } as unknown as MyTickets;
  const held = heldOf(mine, "e1");
  assert.deepEqual(held, { General: "L1" });
  const type = (name: string) => ({ id: name, name, note: "Open seating", pricePaise: 29900, quantity: 20, left: 8, salesStartAt: null, salesEndAt: null, perPersonLimit: 10 });
  const e = { status: "published", startsAt: "2026-12-19T14:30:00Z", endsAt: "2026-12-19T16:30:00Z", publishedAt: "2026-12-01T00:00:00Z", pricePaise: 29900, tiers: ["General", "Front row", "Standing", "Balcony"].map(type) } as unknown as Parameters<typeof bookOf>[0];
  assert.deepEqual(
    bookOf(e, at, held).tiers.map((t) => [t.name, t.line, t.off, t.held]),
    [["General", "Open seating · Already yours", true, "L1"], ["Front row", "Open seating · 8 left", false, undefined], ["Standing", "Open seating · 8 left", false, undefined], ["Balcony", "Open seating · 8 left", false, undefined]],
  );
  assert.ok(bookOf(e, at).tiers.every((t) => !t.held && !t.off)); // tickets unread: the plain types
  assert.deepEqual(heldOf({} as MyTickets, "e1"), {}); // an answer without its lists marks nothing
  // Theirs wins over Sold out and over the event's own "Sold out" once nothing's left (the read after a refund).
  const gone = { ...e, tiers: [{ ...type("General"), left: 0 }] } as unknown as Parameters<typeof bookOf>[0];
  assert.deepEqual(bookOf(gone, at, { General: "L1" }).tiers.map((t) => [t.line, t.off, t.held]), [["Open seating · Already yours", true, "L1"]]);
  assert.deepEqual(have("General"), ["You already have a General ticket", "One booking for each ticket type."]);
  assert.equal(have("Early bird")[0], "You already have an Early bird ticket");
  assert.equal(have("Day ticket")[0], "You already have a Day ticket");
});

// 18+ and 21+ events (APP17): one ticket a person, as the API books them.
test("an event with an age is one ticket each", () => {
  const tier = { id: "t", name: "General", note: null, pricePaise: 0, quantity: null, left: null, salesStartAt: null, salesEndAt: null, perPersonLimit: 6 };
  const event = (minAge?: number | null) =>
    ({ status: "published", startsAt: "2026-12-19T14:30:00Z", endsAt: "2026-12-19T16:30:00Z", publishedAt: "2026-12-01T00:00:00Z", pricePaise: 0, minAge, tiers: [tier] }) as unknown as Parameters<typeof bookOf>[0];
  const max = (minAge?: number | null) => bookOf(event(minAge), Date.parse("2026-12-16T10:00:00Z")).tiers[0]!.max;
  assert.deepEqual([18, 21, null, undefined].map(max), [1, 1, 6, 6]);
});

// A hackathon's team ticket (APP23): a whole team a booking, never fewer than its smallest, at 18+ and 21+ too.
test("a team ticket runs from the smallest team to the biggest, or the seats left", () => {
  const at = Date.parse("2026-12-16T10:00:00Z");
  const row = (o: object = {}, minAge?: number) => {
    const t = { id: "t", name: "Team", note: "Lunch included", pricePaise: 20000, quantity: 40, left: 40, salesStartAt: null, salesEndAt: null, perPersonLimit: 4, team: { min: 2, max: 4 }, ...o };
    const e = { status: "published", startsAt: "2026-12-19T14:30:00Z", endsAt: "2026-12-19T16:30:00Z", publishedAt: "2026-12-01T00:00:00Z", pricePaise: 20000, minAge, tiers: [t] };
    return bookOf(e as unknown as Parameters<typeof bookOf>[0], at).tiers[0]!;
  };
  const { line, team, min, max } = row();
  assert.deepEqual([line, team, min, max], ["Team of 2 to 4 · Lunch included", true, 2, 4]);
  assert.equal(row({}, 18).max, 4);
  assert.deepEqual([row({ left: 3 }).max, row({ left: 3 }).line], [3, "Team of 2 to 4 · Lunch included · 3 left"]);
  assert.deepEqual([row({ team: undefined }).team, row({ team: undefined }).min], [false, 1]);
  assert.equal(teamLine({ min: 3, max: 3 }), "Team of 3");
});

test("a team's name goes trimmed, and only one the API takes", () => {
  assert.equal(teamNameOf(" Bit\tHappens "), "Bit Happens");
  for (const no of ["", "  ", "!!", "x".repeat(41)]) assert.equal(teamNameOf(no), null, no);
  const [e, t] = ["0b5e2f6a-1c1d-4e2f-8a3b-4c5d6e7f8a9b", "1b5e2f6a-1c1d-4e2f-8a3b-4c5d6e7f8a9b"];
  assert.equal(seatsOf(e, t, 3, undefined, " Bit Happens ")?.teamName, "Bit Happens");
  for (const bad of ["", "!!", 5, null]) assert.equal(seatsOf(e, t, 3, undefined, bad), null, String(bad));
});

// A fest group's names (APP18): everyone but the booker, and only where the event asks.
test("a group's names are asked for only by an event that asks, one fewer than the tickets", () => {
  assert.deepEqual([0, 1, 2, 10].map((n) => others(true, n)), [0, 0, 1, 9]);
  assert.equal(others(false, 4), 0);
  assert.deepEqual(namesOf([], 0), []);
  assert.equal(namesOf(["Asha"], 2), null);
  assert.equal(namesOf(["Asha", "  "], 2), null);
  assert.deepEqual(namesOf([" Asha ", "Ravi\tK", "typed before the count went down"], 2), ["Asha", "Ravi K"]);
});

test("what a browser sends to book is checked again", () => {
  const [e, t] = ["0b5e2f6a-1c1d-4e2f-8a3b-4c5d6e7f8a9b", "1b5e2f6a-1c1d-4e2f-8a3b-4c5d6e7f8a9b"];
  assert.deepEqual(JSON.parse(JSON.stringify(seatsOf(e, t, 3, undefined))), { ticketTypeId: t, quantity: 3 }); // not asked: sent as before
  assert.deepEqual(seatsOf(e, t, 3, [" Asha ", "Ravi"]), { ticketTypeId: t, quantity: 3, names: ["Asha", "Ravi"] });
  assert.deepEqual(seatsOf(e, t, 1, []), { ticketTypeId: t, quantity: 1, names: [] });
  for (const names of [["Asha"], ["Asha", ""], ["Asha", "x".repeat(61)], ["Asha", "a\nb"], ["Asha", 5], "Asha"]) assert.equal(seatsOf(e, t, 3, names), null, String(names));
  for (const n of [0, 11, 1.5, "2"]) assert.equal(seatsOf(e, t, n, undefined), null, String(n));
  assert.equal(seatsOf(e, t, 1, undefined, undefined, undefined, "ROAST20")?.coupon, "ROAST20"); // EVENT19
  assert.ok(!("coupon" in seatsOf(e, t, 1, undefined)!));
  for (const code of ["", " ", 5, null, "A\nB", "x".repeat(101)]) assert.equal(seatsOf(e, t, 1, undefined, undefined, undefined, code), null, String(code));
  assert.equal(seatsOf("../me", t, 1, undefined), null);
  assert.equal(seatsOf(e, "x", 1, undefined), null);
});

// What the host asks (EVENT18): once a booking, under the question's words as they were shown.
test("answers are kept as typed, sent clean, and dropped once the words or the choice go", () => {
  const id = (n: number) => `${n}b5e2f6a-1c1d-4e2f-8a3b-4c5d6e7f8a9b`;
  const food: Asked = { id: id(1), kind: "choice", ask: "Veg or non-veg?", choices: ["Veg", "Non-veg"], must: true, tickets: null };
  const heard: Asked = { id: id(2), kind: "text", ask: "How did you hear?", must: false, tickets: null };
  const lift: Asked = { id: id(3), kind: "yesno", ask: "Need a lift?", must: true, tickets: null };
  const all = [food, heard, lift];
  assert.deepEqual([unanswered(all, []), unanswered([heard], []), unanswered([], [])], [food, undefined, undefined]);
  let typed = withAnswer(withAnswer([], heard, " A friend\n\u200b"), food, "Veg");
  assert.equal(answerTo(heard, typed), " A friend\n\u200b"); // the field keeps what's typed
  assert.equal(unanswered(all, typed), lift);
  typed = withAnswer(typed, lift, "yes");
  const sent = answersOf(all, typed);
  assert.deepEqual(sent, [
    { q: food.id, ask: food.ask, answer: "Veg" },
    { q: heard.id, ask: heard.ask, answer: "A friend" },
    { q: lift.id, ask: lift.ask, answer: "yes" },
  ]);
  // The host changed one: its answer goes, unless the choice is still there.
  assert.equal(answerTo({ ...food, ask: "Food?" }, typed), "");
  assert.equal(answerTo({ ...food, choices: ["Jain", "Vegan"] }, typed), "");
  assert.equal(answerTo({ ...food, choices: ["Veg", "Jain"] }, typed), "Veg");
  assert.equal(unanswered(all, withAnswer(typed, food, "")), food); // tapped again
  assert.equal(unanswered([{ ...heard, must: true }], withAnswer([], heard, "  "))?.id, heard.id);
  // As the action checks them: [] goes too, none at all isn't sent, and anything else is refused.
  assert.deepEqual(seatsOf(id(4), id(5), 1, undefined, undefined, sent)?.answers, sent);
  assert.deepEqual(seatsOf(id(4), id(5), 1, undefined, undefined, [])?.answers, []);
  assert.equal("answers" in seatsOf(id(4), id(5), 1, undefined)!, false);
  for (const bad of ["yes", [{ q: "x", answer: "Veg" }], [{ q: food.id, answer: "x".repeat(201) }]]) assert.equal(seatsOf(id(4), id(5), 1, undefined, undefined, bad), null);
});

test("Book opens on the ticket picked on the event's page, or with none on the first that can be booked", () => {
  const t = (id: string, off = false, min = 1) => ({ id, name: id, line: "", pricePaise: 0, team: false, min, max: 10, off });
  const tiers = [t("a", true), t("b"), t("c", false, 2), t("d", true)];
  assert.deepEqual(openOn(tiers), { id: "b", n: 1 });
  assert.deepEqual(openOn(tiers, "c"), { id: "c", n: 2 }); // a team's smallest
  for (const gone of ["a", "d"]) assert.equal(openOn(tiers, gone), null, gone); // gone since: nothing they didn't ask for
  assert.deepEqual(openOn(tiers, "x"), { id: "b", n: 1 }); // no type of this event
  assert.equal(openOn([t("a", true)], "a"), null);
  assert.equal(openOn([]), null);
});

test("Book turns to another ticket picked on the event's page, but never over an answer or a payment still out", () => {
  const free = { busy: false, wait: false };
  assert.equal(turnsTo("b", "a", free), true);
  assert.equal(turnsTo("b", undefined, free), true);
  for (const [want, was] of [["a", "a"], [undefined, "a"], [undefined, undefined]] as const) assert.equal(turnsTo(want, was, free), false);
  assert.equal(turnsTo("b", "a", { ...free, busy: true }), false);
  assert.equal(turnsTo("b", "a", { ...free, wait: true }), false);
  // What it last said stays: it may be a refund that came while the page was out of sight
  const book = readFileSync(new URL("./app/(flow)/event/[slug]/book/book.tsx", import.meta.url), "utf8");
  const turn = book.slice(book.indexOf("if (turnsTo("), book.indexOf("setCodeSaid(null);", book.indexOf("if (turnsTo(")));
  assert.ok(turn.includes("openOn(p.tiers, p.want)"));
  assert.doesNotMatch(turn, /setSay|back\(/);
});
