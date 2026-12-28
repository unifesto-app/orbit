import { test } from "node:test";
import assert from "node:assert/strict";
import { EventFees, feeTerms, formatPrice, refundSays, refundWhy } from "./money.ts";

test("formatPrice", () => {
  assert.equal(formatPrice(0), "Free");
  assert.equal(formatPrice(49900), "₹499");
  assert.equal(formatPrice(149900), "₹1,499");
  assert.equal(formatPrice(4950), "₹49.50");
  assert.equal(formatPrice(5), "₹0.05");
});

test("feeTerms: 3+2 and 5+0, on top and included, rounding half up per seat", () => {
  // ₹1,200 on top: 3% fee ₹36, 2% commission ₹24, buyer pays ₹1,236. 5+0: fee ₹60, no commission.
  const a = feeTerms(120000, 1, "3+2", false);
  assert.deepEqual([a.buyerFeePaise, a.commissionPaise, a.amountPaise], [3600, 2400, 123600]);
  const b = feeTerms(120000, 1, "5+0", false);
  assert.deepEqual([b.buyerFeePaise, b.commissionPaise, b.amountPaise], [6000, 0, 126000]);
  // Included: fee = 1200 × 0.03 / 1.03 = ₹34.951… → 3495; commission 2% of 116505 = 2330.1 → 2330; buyer pays the price.
  const c = feeTerms(120000, 1, "3+2", true);
  assert.deepEqual([c.buyerFeePaise, c.commissionPaise, c.amountPaise], [3495, 2330, 120000]);
  // 5+0 included: 120000 × 5/105 = 5714.28 → 5714 (Orbit keeps ₹57.14, as host/src/money.ts says).
  assert.equal(feeTerms(120000, 1, "5+0", true).buyerFeePaise, 5714);
  // Half up: ₹0.50 × 3% = 1.5 paise → 2 per seat, × 3 seats = 6 (not round(4.5) = 5 on the total).
  const d = feeTerms(50, 3, "3+2", false);
  assert.deepEqual([d.buyerFeePaise, d.commissionPaise, d.pricePaise, d.amountPaise], [6, 3, 150, 156]);
  // Float drift: 0.29 × 300 bps would be 0.87 in floats; integers give the exact 87/100 → 1 paisa.
  assert.equal(feeTerms(29, 1, "3+2", false).buyerFeePaise, 1);
});

// The public event's fee plan (W32): the web parses the whole event with it and keeps the two fields, or nothing from an
// API that sends neither (or a plan this web doesn't know), and then Book says "fee at Review".
test("EventFees: the two fields from the public event, or no parse", () => {
  const event = { id: "e1", title: "Open Mic", tiers: [], feePlan: "3+2", feeIncluded: false, commissionBps: 200 };
  assert.deepEqual(EventFees.parse(event), { feePlan: "3+2", feeIncluded: false });
  assert.deepEqual(EventFees.parse({ feePlan: "5+0", feeIncluded: true }), { feePlan: "5+0", feeIncluded: true });
  for (const bad of [{ id: "e1" }, { feePlan: "3+2" }, { feeIncluded: false }, { feePlan: "4+1", feeIncluded: false }, { feePlan: "3+2", feeIncluded: "no" }, null])
    assert.equal(EventFees.safeParse(bad).success, false, JSON.stringify(bad));
  // Book's numbers on those terms, the boards' 2 × ₹299: ₹17.94 on top and ₹615.94 to pay on 3+2; nothing on top included.
  const { feePlan, feeIncluded } = EventFees.parse(event);
  const t = feeTerms(29900, 2, feePlan, feeIncluded);
  assert.deepEqual([t.buyerFeePaise, t.amountPaise], [1794, 61594]);
  assert.equal(feeTerms(29900, 2, "5+0", true).amountPaise, 59800);
});

// The phone app shows refundSays as it is (app/src/pay.ts), so its lines are pinned here; the web's Book says the
// reason alone, refundWhy (plan F51 W30), which must stay the same reason as refundSays's line.
test("refundSays and refundWhy: one reason each, in the same words", () => {
  const says = {
    fewLeft: "That sold out while you were paying. We’ve refunded you in full.",
    booked: "You already have this ticket. We’ve refunded this payment in full.",
    cancelled: "This event was cancelled. We’ve refunded you in full.",
    ended: "This event has ended. We’ve refunded you in full.",
    closed: "Booking closed while you were paying. We’ve refunded you in full.",
    notOpen: "Booking isn’t open yet. We’ve refunded you in full.",
    tooMany: "That’s more tickets than one person can book. We’ve refunded you in full.",
    teamSize: "The team size changed while you were paying. We’ve refunded you in full.",
    runsIt: "You’re running this hackathon, so you can’t be on a team. We’ve refunded you in full.",
    onTeam: "You’re already on a team here. We’ve refunded you in full.",
    demo: "This is a demo for app review. We’ve refunded you in full.",
    other: "We couldn’t give you this ticket, so we’ve refunded you in full.",
  };
  const why = {
    fewLeft: "That sold out while you were paying.",
    booked: "You already have this ticket.",
    cancelled: "This event was cancelled.",
    ended: "This event has ended.",
    closed: "Booking closed while you were paying.",
    notOpen: "Booking isn’t open yet.",
    tooMany: "That’s more tickets than one person can book.",
    teamSize: "The team size changed while you were paying.",
    runsIt: "You’re running this hackathon, so you can’t be on a team.",
    onTeam: "You’re already on a team here.",
    demo: "This is a demo for app review.",
    other: "We couldn’t give you this ticket.",
  };
  for (const [reason, line] of Object.entries(says)) {
    assert.equal(refundSays(reason), line, reason);
    assert.equal(refundWhy(reason), why[reason as keyof typeof why], reason);
    assert.ok(line.startsWith(refundWhy(reason).slice(0, -1)), reason); // the same sentence, less its full stop
  }
  for (const none of [undefined, "", "seatCheck"]) {
    assert.equal(refundSays(none), says.other);
    assert.equal(refundWhy(none), why.other);
  }
});
