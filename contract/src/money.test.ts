import { test } from "node:test";
import assert from "node:assert/strict";
import { EditEvent, EditEventDetails } from "./events.ts";
import { CANCELLED_REFUND, cutoffAt, EventFees, feeTerms, formatPrice, hostUntil, NOTHING_TO_REFUND, REFUND_BANK, REFUND_CUTOFF_WORDS, REFUND_CUTOFFS, refundAnswer, refundLine, refundSays, refundWhy, untilWords } from "./money.ts";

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
    otherTicket: "You already have another ticket for this event. We’ve refunded this payment in full.",
    cancelled: "This event was cancelled. We’ve refunded you in full.",
    ended: "This event has ended. We’ve refunded you in full.",
    closed: "Booking closed while you were paying. We’ve refunded you in full.",
    notOpen: "Booking isn’t open yet. We’ve refunded you in full.",
    tooMany: "That’s more tickets than one person can book. We’ve refunded you in full.",
    teamSize: "The team size changed while you were paying. We’ve refunded you in full.",
    runsIt: "You’re running this hackathon, so you can’t be on a team. We’ve refunded you in full.",
    onTeam: "You’re already on a team here. We’ve refunded you in full.",
    demo: "This is a demo for app review. We’ve refunded you in full.",
    doorLate: "The door’s QR ran out while you were paying. We’ve refunded you in full.",
    other: "We couldn’t give you this ticket, so we’ve refunded you in full.",
  };
  const why = {
    fewLeft: "That sold out while you were paying.",
    booked: "You already have this ticket.",
    otherTicket: "You already have another ticket for this event.",
    cancelled: "This event was cancelled.",
    ended: "This event has ended.",
    closed: "Booking closed while you were paying.",
    notOpen: "Booking isn’t open yet.",
    tooMany: "That’s more tickets than one person can book.",
    teamSize: "The team size changed while you were paying.",
    runsIt: "You’re running this hackathon, so you can’t be on a team.",
    onTeam: "You’re already on a team here.",
    demo: "This is a demo for app review.",
    doorLate: "The door’s QR ran out while you were paying.",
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

// EVENT21. Roast Battle starts Sat 9 Jan 2027, 9 PM India time (board Cutoff).
const roast = "2027-01-09T21:00:00+05:30";
const at = (iso: string) => Date.parse(iso);

test("hostUntil: the cut-off or 3 days after the ask, whichever comes first", () => {
  const start = new Date(roast), H = 3600_000;
  for (const h of REFUND_CUTOFFS) {
    assert.equal(hostUntil(new Date(at(roast) - (h + 1) * H), start, h).getTime(), at(roast) - h * H);
    assert.equal(hostUntil(new Date(at(roast) - (h + 73) * H), start, h).getTime(), at(roast) - (h + 1) * H);
  }
});

test("the cut-off in words: each choice, India time, minutes only when there are some; none sent is 1 day", () => {
  assert.deepEqual(REFUND_CUTOFFS.map((h) => [REFUND_CUTOFF_WORDS[h], untilWords(cutoffAt({ startsAt: roast, refundCutoffHours: h }))]), [
    ["6 hours", "Sat 9 Jan, 3 PM"],
    ["12 hours", "Sat 9 Jan, 9 AM"],
    ["1 day", "Fri 8 Jan, 9 PM"],
    ["2 days", "Thu 7 Jan, 9 PM"],
    ["1 week", "Sat 2 Jan, 9 PM"],
  ]);
  assert.equal(untilWords(cutoffAt({ startsAt: roast })), "Fri 8 Jan, 9 PM");
  assert.equal(untilWords(new Date("2027-01-08T10:30:00+05:30")), "Fri 8 Jan, 10:30 AM");
  assert.equal(untilWords(new Date("2027-01-08T10:00:00+05:30")), "Fri 8 Jan, 10 AM");
});

test("refundLine: the host’s 3 days while they end before the cut-off, then until when, Orbit once the cut-off has passed, nothing once it has started", () => {
  const e = { startsAt: roast };
  const line = "Refunds: ask until it starts. Punchline decides until Fri 8 Jan, 9 PM, then Orbit does. The booking fee isn’t refunded.";
  const early = "Refunds: ask until it starts. Punchline has 3 days to answer, until Fri 8 Jan, 9 PM at the latest, then Orbit decides. The booking fee isn’t refunded.";
  assert.equal(refundLine(e, "Punchline", at("2027-01-01T09:00:00+05:30")), early);
  assert.equal(refundLine(e, "Punchline", at("2027-01-05T21:00:00+05:30") - 1), early);
  assert.equal(refundLine(e, "Punchline", at("2027-01-05T21:00:00+05:30")), line); // 3 days left: the cut-off comes first
  assert.equal(refundLine(e, "Punchline", at("2027-01-08T21:00:00+05:30") - 1), line);
  assert.equal(refundLine(e, "Punchline", at("2027-01-08T21:00:00+05:30")), "Refunds: ask until it starts. Orbit decides. The booking fee isn’t refunded.");
  assert.match(refundLine({ ...e, refundCutoffHours: 6 }, "Punchline", at("2027-01-08T21:00:00+05:30"))!, /until Sat 9 Jan, 3 PM, then Orbit does/);
  assert.equal(refundLine(e, "Punchline", at(roast)), null);
});

test("refundAnswer is refundLine without its lead, in all three cases; a cancelled event's words", () => {
  const e = { startsAt: roast };
  for (const [when, who] of [
    ["2027-01-01T09:00:00+05:30", "Punchline has 3 days to answer, until Fri 8 Jan, 9 PM at the latest, then Orbit decides."],
    ["2027-01-07T09:00:00+05:30", "Punchline decides until Fri 8 Jan, 9 PM, then Orbit does."],
    ["2027-01-09T09:00:00+05:30", "Orbit decides."],
  ] as const) {
    assert.equal(refundAnswer(e, "Punchline", at(when)), `Ask until it starts. ${who} The booking fee isn’t refunded.`);
    assert.equal(refundLine(e, "Punchline", at(when)), `Refunds: ask until it starts. ${who} The booking fee isn’t refunded.`);
  }
  assert.equal(refundAnswer(e, "Punchline", at(roast)), null);
  assert.equal(CANCELLED_REFUND, "Every ticket is refunded in full, back to how it was paid.");
  assert.equal(REFUND_BANK, "Your bank usually shows it in 5 to 7 working days.");
  assert.equal(NOTHING_TO_REFUND, "It was free, so there’s nothing to refund.");
});

test("EditEvent takes the five cut-offs only, and staff's kind fields none", () => {
  for (const h of REFUND_CUTOFFS) assert.ok(EditEvent.safeParse({ refundCutoffHours: h }).success);
  for (const bad of [0, 1, 25, "24", null]) assert.ok(!EditEvent.safeParse({ refundCutoffHours: bad }).success, `${bad}`);
  assert.ok(!EditEventDetails.safeParse({ refundCutoffHours: 24 }).success);
});
