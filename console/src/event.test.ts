import type { HostEventMoney, RefundAsk, TeamEvent, TicketType } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  announceOff, barsLabel, canSend, closesLine, MAYBE_SENT, moneyRows, paiseOf, reachOf, refundRows, sendError, soldBars, statusWord, tabHref, ticketBody, ticketDraft,
  ticketsLocked, tiles,
} from "./event.ts";

const MIN = 60_000;
const DAY = 86_400_000;
// India time, as an instant: "2026-12-11T20:00" → 8 PM on 11 Dec in India.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-11T18:00");

const ev = (o: Partial<TeamEvent>) => ({ status: "published", startsAt: iso("2026-12-11T20:00"), endsAt: iso("2026-12-11T22:00"), ...o }) as TeamEvent;

test("statusWord", () => {
  assert.equal(statusWord(ev({ status: "draft" }), NOW), "Draft");
  assert.equal(statusWord(ev({ status: "cancelled" }), NOW), "Cancelled");
  assert.equal(statusWord(ev({}), ist("2026-12-11T20:00")), "On now");
  assert.equal(statusWord(ev({}), ist("2026-12-11T21:59")), "On now");
  assert.equal(statusWord(ev({}), ist("2026-12-11T22:00")), "Ended");
  assert.equal(statusWord(ev({}), NOW - DAY), "Fri 11 Dec");
});

test("tiles: with and without a limit; a draft has no In", () => {
  const limited = [{ id: "a", name: "General", sold: 31, quantity: 40 }];
  assert.deepEqual(tiles(ev({}), limited, 926_900, { booked: 33, in: 24 }), [
    { v: "31 of 40", l: "Sold · 9 left" },
    { v: "₹9,269", l: "Sales" },
    { v: "24", l: "In · 9 still to come" },
  ]);
  const open = [...limited, { id: "b", name: "Door", sold: 2, quantity: null }];
  assert.deepEqual(tiles(ev({}), open, null, null), [{ v: "33", l: "Sold" }]);
  assert.equal(tiles(ev({ status: "draft" }), limited, 0, { booked: 0, in: 0 }).length, 2);
});

test("soldBars: none, one day, 45 days to the last 30; the label's most on", () => {
  assert.equal(soldBars([], NOW), null);
  assert.equal(soldBars([{ day: "2026-12-11", tickets: 0 }], NOW), null);
  const one = soldBars([{ day: "2026-12-11", tickets: 3 }], NOW)!;
  assert.equal(one.path.split("M").length - 1, 1);
  assert.equal(one.first, "Fri 11 Dec");
  const days = Array.from({ length: 45 }, (_, i) => ({ day: new Date(ist("2026-10-28T12:00") + i * DAY).toISOString().slice(0, 10), tickets: i === 40 ? 9 : 1 }));
  const many = soldBars(days, NOW)!;
  assert.equal(many.path.split("M").length - 1, 30);
  assert.equal(many.last, "Today");
  assert.equal(many.first, "Thu 12 Nov");
  assert.equal(barsLabel(days), "Tickets sold each day since Wed 28 Oct, 53 in all, most on Mon 7 Dec");
  assert.equal(soldBars(days, NOW + 3 * DAY)!.last, "Fri 11 Dec"); // ended: its last day by name
});

test("closesLine: a set close; none is when it ends", () => {
  assert.equal(closesLine({ salesEndAt: iso("2026-12-11T19:30") }, ev({})), "Fri 11 Dec, 7:30 PM");
  assert.equal(closesLine({ salesEndAt: null }, ev({})), "When it ends, 10 PM");
});

const ticket: TicketType = {
  id: "00000000-0000-4000-8000-000000000001", name: "General", pricePaise: 29_900, quantity: 40, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, sortOrder: 0,
};

test("ticketBody", () => {
  assert.equal(paiseOf("299"), 29_900);
  assert.equal(paiseOf("0.5"), null);
  assert.equal(paiseOf(""), null);
  assert.equal(paiseOf("0"), 0);
  const d = { ...ticketDraft(), name: "General", price: "299" };
  const made = ticketBody(d);
  assert.ok("body" in made);
  assert.equal(made.body.pricePaise, 29_900);
  assert.equal(made.body.quantity, null); // blank How many: no limit
  assert.deepEqual(ticketBody({ ...d, price: "0.5" }), { why: "A price is ₹0 for free, or ₹1 and up." });
  // An edit sends only what changed.
  assert.deepEqual(ticketBody({ ...ticketDraft(ticket), note: "One ticket covers four" }, ticket), { body: { note: "One ticket covers four" } });
  assert.deepEqual(ticketBody({ ...ticketDraft(ticket), closes: "2026-12-11T19:00" }, ticket), { body: { salesEndAt: "2026-12-11T19:00:00+05:30" } });
  assert.deepEqual(ticketBody(ticketDraft(ticket), ticket), { why: "Nothing changed yet." });
  assert.deepEqual(ticketBody({ ...ticketDraft(ticket), quantity: "60" }, ticket), { body: { quantity: 60 } });
  assert.deepEqual(ticketBody({ ...ticketDraft(ticket), name: "Early bird" }, ticket), { body: { name: "Early bird" } });
  // A blank price is refused, on Add and on an edit.
  assert.deepEqual(ticketBody({ ...d, price: "" }), { why: "Say a price, or 0 for free." });
  assert.deepEqual(ticketBody({ ...ticketDraft(ticket), price: " " }, ticket), { why: "Say a price, or 0 for free." });
  assert.deepEqual(ticketBody({ ...d, opens: "2026-12-10T10:00", closes: "2026-12-10T09:00" }), { why: "Sales close after they open." });
});

const ask = (o: Partial<RefundAsk>) =>
  ({
    id: "r1", buyerName: "Kiran Mehta", amountPaise: 29_900, status: "open", decides: "host", hostUntil: iso("2026-12-12T09:00"), createdAt: iso("2026-12-10T21:12"), ...o,
  }) as RefundAsk;

test("refundRows: each state's word; the host's open one answerable only before hostUntil", () => {
  const [mine] = refundRows([ask({})], NOW);
  assert.equal(mine.text, "Kiran Mehta asked for ₹299 back");
  assert.equal(mine.state, "You decide until Sat 12 Dec, 9 AM");
  assert.ok(mine.answer);
  const [late] = refundRows([ask({})], ist("2026-12-12T09:00"));
  assert.equal(late.state, "With Orbit");
  assert.equal(late.answer, null);
  assert.equal(late.line, "Thu 10 Dec, 9:12 PM · with Orbit since Sat 12 Dec, 9 AM");
  assert.equal(refundRows([ask({ decides: "orbit" })], NOW)[0].state, "With Orbit");
  assert.equal(refundRows([ask({ status: "approved", decides: null })], NOW)[0].state, "Refunded");
  assert.equal(refundRows([ask({ status: "declined", decides: null })], NOW)[0].state, "Declined");
  assert.equal(refundRows([ask({ status: "closed", decides: null })], NOW)[0].state, "Closed");
  const none = refundRows([ask({ amountPaise: 0 })], NOW)[0];
  assert.equal(none.state, "Nothing left to refund");
  assert.equal(none.answer, null);
  // Newest first.
  assert.deepEqual(refundRows([ask({ id: "old" }), ask({ id: "new", createdAt: iso("2026-12-11T10:00") })], NOW).map((r) => r.id), ["new", "old"]);
});

test("canSend and reachOf", () => {
  assert.equal(reachOf({ holders: 31, notIn: 9 }, "everyone"), 31);
  assert.equal(reachOf({ holders: 31, notIn: 9 }, "notCheckedIn"), 9);
  assert.equal(canSend("Doors at 7", 2, 31), true);
  assert.equal(canSend("Doors at 7", 0, 31), false);
  assert.equal(canSend("Doors at 7", 2, 0), false);
  assert.equal(canSend("   ", 2, 31), false);
});

test("announceOff", () => {
  assert.equal(announceOff(ev({ status: "draft" }), NOW), "Messages open once the event is published.");
  assert.equal(announceOff(ev({ status: "cancelled" }), NOW), "This event is cancelled.");
  assert.equal(announceOff(ev({}), ist("2026-12-19T22:01")), "This event ended more than a week ago, so announcements are closed.");
  assert.equal(announceOff(ev({}), ist("2026-12-12T22:00")), null);
});

test("sendError", () => {
  assert.equal(sendError(0, "Can't reach the Orbit API."), MAYBE_SENT);
  assert.equal(sendError(500, "Something went wrong."), MAYBE_SENT);
  assert.equal(sendError(429, "You've sent 3 announcements for this event today. Try again tomorrow."), "You've sent 3 announcements for this event today. Try again tomorrow.");
});

test("tabHref: Overview is the bare address", () => {
  assert.equal(tabHref("h", "e", ""), "/h/events/e");
  assert.equal(tabHref("h", "e", "messages"), "/h/events/e/messages");
});

test("statusWord's minute before the start is the day", () => {
  assert.equal(statusWord(ev({}), ist("2026-12-11T20:00") - MIN), "Fri 11 Dec");
});

test("ticketsLocked", () => {
  assert.equal(ticketsLocked(ev({}), NOW), null);
  assert.equal(ticketsLocked(ev({ status: "cancelled" }), NOW), "A cancelled event can't be edited.");
  assert.equal(ticketsLocked(ev({}), ist("2026-12-11T22:00")), "This event has ended, so its tickets are locked.");
  assert.equal(ticketsLocked(ev({ status: "draft" }), ist("2026-12-12T22:00")), null); // a draft never ends
});

test("moneyRows add up to Earned, with a cancel charge and an included fee", () => {
  const m = {
    salesPaise: 100_000, refundedPaise: 20_000, commissionPaise: 5_000, includedPaise: 2_000, chargePaise: 80_000, earningsPaise: -7_000,
  } as HostEventMoney;
  const { rows, earned } = moneyRows(m, "5+0", 4);
  assert.deepEqual(rows.map((r) => r.label), ["Ticket sales", "Refunded", "Orbit commission", "Buyer fee you included", "Cancel charge"]);
  const paise = (v: string) => (v.startsWith("−") ? -1 : 1) * Math.round(Number(v.replace(/[−₹,]/g, "")) * 100);
  assert.equal(rows.reduce((n, r) => n + paise(r.value), 0), m.earningsPaise);
  assert.equal(earned, "−₹70");
  assert.equal(rows[0].note, ""); // the sales hold refunded tickets: no count beside them
  assert.equal(moneyRows(undefined, "5+0", 1).rows[0].note, "1 ticket");
});
