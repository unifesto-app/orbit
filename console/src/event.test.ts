import type { DoorGuest, DoorGuests, EventAnswers, HostEventMoney, RefundAsk, TeamEvent, TicketType } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  admitBody, afterAdmit, afterFail, afterUndo, alreadyIn, capped, comingLine, merged, pruneMine, countLine, csvCell, csvOf, doorState, lastIn, peopleRows, stillToCome, TABS, tabsFor, undoBody,
  announceOff, answerRows, barsLabel, csvAnswers, hasAnswers, leadPayout, PAGE_ROLES, canSend, closesLine, MAYBE_SENT, moneyRows, paiseOf, reachOf, refundRows, refundRule, sendError, soldBars, soldTotal, statusWord, tabHref, teamOf, teamTicketLine, ticketBody, ticketDraft,
  ticketsLocked, tiles, hoursLine, repeatsOf, whenLine,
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
  assert.equal(one.path, ""); // one day, and it's today: the lit bar alone
  assert.equal(one.lit!.tag, "3");
  assert.match(one.label, /, 3 today$/);
  assert.equal(one.first, "Fri 11 Dec");
  const days = Array.from({ length: 45 }, (_, i) => ({ day: new Date(ist("2026-10-28T12:00") + i * DAY).toISOString().slice(0, 10), tickets: i === 40 ? 9 : 1 }));
  const many = soldBars(days, NOW)!;
  assert.equal(many.path.split("M").length - 1, 29);
  assert.deepEqual([many.lit!.tag, many.lit!.up], ["1", 136]); // clear of the 9 of 4 days before (index 40)
  assert.equal(many.last, "Today");
  assert.equal(many.first, "Thu 12 Nov");
  assert.equal(barsLabel(days), "Tickets sold each day since Wed 28 Oct, 53 in all, most on Mon 7 Dec");
  assert.equal(soldBars(days, NOW + 3 * DAY)!.last, "Fri 11 Dec"); // ended: its last day by name
  assert.equal(soldBars(days, NOW + 3 * DAY)!.lit, null); // and none lit: today isn't in it
  const quiet = soldBars([{ day: "2026-12-10", tickets: 3 }, { day: "2026-12-11", tickets: 0 }], NOW)!;
  assert.match(quiet.lit!.d, /v2\.0h/); // a zero today is a sliver, "0" on its tag
  assert.match(quiet.label, /, 0 today$/);
});

test("soldTotal: the running total, its moments merged by day, none outside the span, no two labels touching", () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(ist("2026-11-28T12:00") + i * DAY).toISOString().slice(0, 10), tickets: i + 1 }));
  const update = (d: string) => ({ at: iso(`${d}T18:00`), kind: "update" as const });
  const ended = (d: string, name: string) => ({ at: iso(`${d}T18:00`), kind: "ended" as const, name });
  assert.equal(soldTotal(days, undefined, NOW), null); // an API without moments: the page as it was
  assert.equal(soldTotal(days.slice(0, 1), [], NOW), null);
  assert.equal(soldTotal(days.map((d) => ({ ...d, tickets: 0 })), [], NOW), null);
  assert.deepEqual(soldTotal(days, [], NOW)!.marks, []);

  const t = soldTotal(days, [update("2026-11-20"), update("2026-12-02"), ended("2026-12-02", "Early bird"), ended("2026-12-08", "Couples and friends of the band")], NOW)!;
  assert.deepEqual(t.marks.map((m) => [m.label, m.from]), [["Update sent +1", 300], ["Couples and f… ended", 240]]);
  assert.equal(t.label, "105 tickets sold in all from Sat 28 Nov to today. Update sent and Early bird ended Wed 2 Dec. Couples and friends of the band ended Tue 8 Dec.");
  assert.match(t.path, /^M0\.0,150\.7 L.* L600\.0,12\.0$/);

  // An update every day: the latest six are marked, and at every width the labels drawn stay apart and inside.
  const busy = soldTotal(days, days.map((d) => update(d.day)), NOW)!;
  assert.equal(busy.marks.length, 6);
  assert.ok(busy.marks.some((m) => m.from === null));
  for (const w of [240, 299, 300, 316, 499, 500, 620]) {
    const at = busy.marks.filter((m) => m.from && m.from <= w).map((m) => ({ h: m.half, x: Math.min(w - m.half, Math.max(m.half, (m.x * w) / 100)) }));
    assert.ok(at.length > 0);
    at.forEach((m, i) => {
      assert.ok(m.x - m.h >= 0 && m.x + m.h <= w);
      if (i) assert.ok(m.x - at[i - 1].x >= m.h + at[i - 1].h - 0.001, `${w}`);
    });
  }
});

test("closesLine: a set close; none is when it ends", () => {
  assert.equal(closesLine({ salesEndAt: iso("2026-12-11T19:30") }, ev({})), "Fri 11 Dec, 7:30 PM");
  assert.equal(closesLine({ salesEndAt: null }, ev({})), "When it ends, 10 PM");
});

const ticket: TicketType = {
  id: "00000000-0000-4000-8000-000000000001", name: "General", pricePaise: 29_900, quantity: 40, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, team: false, sortOrder: 0,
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
  assert.deepEqual(rows.map((r) => r.label), ["Ticket sales", "Refunded", "Orbit commission", "Buyer fee you included", "Fee on cancel or date-change refunds"]);
  const paise = (v: string) => (v.startsWith("−") ? -1 : 1) * Math.round(Number(v.replace(/[−₹,]/g, "")) * 100);
  assert.equal(rows.reduce((n, r) => n + paise(r.value), 0), m.earningsPaise);
  assert.equal(earned, "−₹70");
  assert.equal(rows[0].note, ""); // the sales hold refunded tickets: no count beside them
  assert.equal(moneyRows(undefined, "5+0", 1).rows[0].note, "1 ticket");
  // A lead's: no plan, so commission's note is blank; the amounts the same.
  const lead = moneyRows(m, null, 4);
  assert.equal(lead.rows[2].note, "");
  assert.deepEqual(lead.rows.map((r) => r.value), rows.map((r) => r.value));
  assert.equal(lead.earned, earned);
});

test("leadPayout: one line per state, an Admin requests it", () => {
  const now = ist("2026-12-11T20:00");
  const m = { earningsPaise: 5_000, opensAt: iso("2026-12-14T23:00") };
  assert.equal(leadPayout(m, "cancelled", now), "Cancelled");
  assert.equal(leadPayout({ ...m, earningsPaise: 0 }, "published", now), "Nothing to pay out");
  assert.equal(leadPayout(undefined, "published", now), "Nothing to pay out");
  assert.equal(leadPayout(m, "published", now), "Payout opens Mon 14 Dec · an Admin requests it");
  assert.equal(leadPayout(m, "published", ist("2026-12-15T00:00")), "Payout ready · an Admin requests it");
});

// ---------- Attendees and Door (WEB18) ----------
const guest = (o: Partial<DoorGuest>): DoorGuest => ({ id: "g", name: "Meera Iyer", quantity: 1, admitted: 0, checkedInAt: null, ...o });
const AT = iso("2026-12-11T20:35");

test("tabsFor: Team for those who manage its team", () => {
  assert.equal(tabsFor(true).at(-1)?.label, "Team");
  assert.deepEqual(tabsFor(false).map((t) => t.label), ["Overview", "Tickets", "Attendees", "Door", "Messages"]);
});

test("TABS: Attendees and Door between Tickets and Messages, Team last", () => {
  assert.deepEqual(TABS.map((t) => t.label), ["Overview", "Tickets", "Attendees", "Door", "Messages", "Team"]);
});

test("peopleRows: one seat, a part-admitted group, all in, no name", () => {
  const [one, part, all, none] = peopleRows(
    [
      guest({ id: "a" }),
      guest({ id: "b", name: "Aditya Rao", quantity: 2, admitted: 1, checkedInAt: AT }),
      guest({ id: "c", name: "Riya", quantity: 2, admitted: 2, checkedInAt: iso("2026-12-10T20:35") }),
      guest({ id: "d", name: "  " }),
    ],
    NOW,
  );
  assert.deepEqual(one, { id: "a", name: "Meera Iyer", tickets: "1", in: "Not in yet", out: true, at: "", line: "1 ticket · Not in yet", team: "" });
  assert.equal(part.in, "1 of 2 in");
  assert.equal(part.line, "2 tickets · 1 of 2 in · 8:35 PM");
  assert.equal(all.in, "In");
  assert.equal(all.at, "Thu 10 Dec, 8:35 PM");
  assert.equal(none.name, "Guest");
});

test("csvOf: header, BOM, quoting, formulas, India time across midnight, blank when not in", () => {
  const out = csvOf([
    guest({ name: 'Rao, "Adi"', quantity: 2, admitted: 2, checkedInAt: "2026-12-11T18:45:00Z" }), // 12:15 AM on 12 Dec in India
    guest({ name: '=HYPERLINK("http://x")' }),
    guest({ name: "Line\nbreak", admitted: 1, checkedInAt: AT }),
    guest({ name: "+1", quantity: 1 }),
  ], { questions: [] });
  assert.ok(out.startsWith("\uFEFF"));
  const lines = out.slice(1).split("\r\n");
  assert.equal(lines[0], '"Name","Tickets","In","Checked in"');
  assert.equal(lines[1], '"Rao, ""Adi""","2","In","12 Dec 2026, 12:15 AM"');
  assert.equal(lines[2], '"\'=HYPERLINK(""http://x"")","1","Not in yet",""');
  assert.equal(lines[3], '"Line\nbreak","1","In","11 Dec 2026, 8:35 PM"');
  assert.equal(lines[4], '"\'+1","1","Not in yet",""');
  for (const c of ["-1", "@x"]) assert.equal(csvCell(c), `"'${c}"`);
  assert.equal(csvCell("Ok"), '"Ok"');
});

const TOLD: EventAnswers = {
  questions: [
    { id: "q1", ask: "Veg, or not?", off: false, asked: 3, answered: 2, kind: "choice", counts: [{ answer: "Veg", n: 2 }, { answer: "Jain", n: 0 }], answers: [{ bookingId: "b2", name: "Bala", answer: "Veg" }, { bookingId: "b1", name: null, answer: "Veg" }] },
    { id: "q2", ask: "=Anything else?", off: true, asked: 1, answered: 1, kind: "text", answers: [{ bookingId: "b1", name: null, answer: "=1+1" }] },
    { id: "q3", ask: "Coming by car?", off: false, asked: 1, answered: 1, kind: "yesno", counts: [{ answer: "yes", n: 1 }, { answer: "no", n: 0 }], answers: [{ bookingId: "b2", name: "Bala", answer: "yes" }] },
    { id: "q4", ask: "Stopped, never answered", off: true, asked: 0, answered: 0, kind: "text", answers: [] },
  ],
};

test("csvOf: a column a question, joined on the booking, never run; a stopped one nobody answered has none", () => {
  const lines = csvOf([guest({ id: "b1", name: "Asha" }), guest({ id: "b2", name: "Bala" }), guest({ id: "b3", name: "Chitra" })], TOLD).slice(1).split("\r\n");
  assert.equal(lines[0], `"Name","Tickets","In","Checked in","Veg, or not?","'=Anything else? (no longer asked)","Coming by car?"`);
  assert.equal(lines[1], `"Asha","1","Not in yet","","Veg","'=1+1",""`);
  assert.equal(lines[2], '"Bala","1","Not in yet","","Veg","","Yes"');
  assert.equal(lines[3], '"Chitra","1","Not in yet","","","",""');
});

test("csvAnswers: a failed read stops the file only where the event has questions, stopped ones too", () => {
  const asks = (o: object) => ev({ questions: [{ id: "q1", kind: "text", ask: "Food?", must: false, tickets: null, ...o }] });
  assert.equal(csvAnswers(asks({}), null), null);
  assert.equal(csvAnswers(asks({ off: true }), null), null);
  for (const e of [ev({ questions: [] }), ev({})]) assert.deepEqual(csvAnswers(e, null), { questions: [] });
  assert.equal(csvAnswers(ev({}), TOLD), TOLD);
});

test("answerRows: counts with their share, typed answers with names, a stopped question says so", () => {
  const [veg, more, car, none] = answerRows(TOLD);
  assert.deepEqual([veg.line, veg.counts, veg.said], ["2 of 3 bookings", [{ label: "Veg", n: "2", pct: 100 }, { label: "Jain", n: "0", pct: 0 }], null]);
  assert.deepEqual([more.line, more.counts, more.said], ["1 booking · No longer asked", null, [{ id: "b1", text: "=1+1", name: "Guest" }]]);
  assert.deepEqual([car.line, car.counts!.map((c) => c.label)], ["1 of 1 booking", ["Yes", "No"]]);
  assert.equal(none, undefined);
  assert.equal(hasAnswers(TOLD), true);
  assert.equal(hasAnswers({ questions: [TOLD.questions[3]] }), false);
});

test("capped: 499 no, 500 yes", () => {
  assert.equal(capped(Array(499).fill(0)), false);
  assert.equal(capped(Array(500).fill(0)), true);
});

test("stillToCome and lastIn: order, five at most, a group's × 2, this visit's on top with Undo", () => {
  const gs = [
    guest({ id: "a", name: "Anita" }),
    guest({ id: "b", name: "Bala", quantity: 2, admitted: 1, checkedInAt: iso("2026-12-11T20:01") }),
    ...[2, 3, 4, 5, 6].map((m) => guest({ id: `i${m}`, name: `In ${m}`, quantity: m === 6 ? 2 : 1, admitted: m === 6 ? 2 : 1, checkedInAt: iso(`2026-12-11T20:0${m}`) })),
  ];
  assert.deepEqual(stillToCome(gs).map((g) => g.id), ["a", "b"]);
  const l = lastIn(gs, [], NOW);
  assert.deepEqual(l.map((r) => r.id), ["i6", "i5", "i4", "i3", "i2"]);
  assert.equal(l[0].name, "In 6 × 2");
  assert.equal(l[0].what, "8:06 PM");
  assert.equal(l[0].undo, null);
  const mine = lastIn(gs, [{ id: "i2", before: 0 }], NOW);
  assert.equal(mine[0].id, "i2");
  assert.equal(mine[0].what, "Just now · by you");
  assert.deepEqual(mine[0].undo, { id: "i2", before: 0 });
  assert.equal(mine.length, 5);
});

test("afterAdmit and afterUndo: the count moves by the seats and back", () => {
  const g = guest({ id: "r", quantity: 2, admitted: 0 });
  const d: DoorGuests = { guests: [g], booked: 33, in: 24 };
  const body = admitBody(g);
  assert.deepEqual(body, { from: 0, total: 2 });
  const inNow = afterAdmit(d, { ...g, admitted: 2, checkedInAt: AT });
  assert.equal(inNow.in, 26);
  assert.equal(stillToCome(inNow.guests).length, 0);
  const g2 = inNow.guests[0];
  assert.deepEqual(undoBody(g2, { id: "r", before: 0 }), { from: 2, total: 0 });
  const back = afterUndo(inNow, { ...g2, admitted: 0, checkedInAt: null });
  assert.equal(back.in, 24);
  assert.deepEqual(back.guests, [g]);
});

test("afterFail: a failed Let in leaves the row and its count; changed swaps the guest; ended drops the pill", () => {
  const g = guest({ id: "k" });
  const d: DoorGuests = { guests: [g], booked: 33, in: 24 };
  const apply = (f: ReturnType<typeof afterFail>) => (f.guest ? afterAdmit(d, f.guest) : d);
  const down = afterFail({ status: 0, code: "offline", message: "Can't reach the Orbit API." }, "admit", NOW);
  assert.deepEqual(down, { line: "Couldn't let them in. Try again.", pill: true, offline: true });
  assert.deepEqual(apply(down), d);
  const broken = afterFail({ status: 500, code: "server", message: "x" }, "undo", NOW);
  assert.deepEqual(broken, { line: "Couldn't undo. Try again.", pill: true, offline: false });
  const fresh = { ...g, admitted: 1, checkedInAt: AT };
  const changed = afterFail({ status: 409, code: "changed", message: "Someone else…", guest: fresh }, "admit", NOW);
  assert.equal(changed.line, "Changed at another door.");
  assert.equal(apply(changed).in, 25);
  assert.equal(apply(changed).guests[0], fresh);
  assert.deepEqual(afterFail({ status: 409, code: "ended", message: "Check-in for this event has closed." }, "admit", NOW), {
    line: "Check-in for this event has closed.", pill: false, offline: false,
  });
  assert.equal(afterFail({ status: 409, code: "hostClosed", message: "This host can't change anything right now." }, "admit", NOW).pill, true);
  assert.equal(afterFail({ status: 404, code: "notFound", message: "There's nothing here." }, "admit", NOW).line, "This ticket is gone. Reload.");
  assert.equal(afterFail({ status: 400, code: "invalid", message: "Invalid input: expected number" }, "admit", NOW).line, "Couldn't let them in. Try again.");
});

test("countLine: with and without No connection", () => {
  assert.equal(countLine({ booked: 33, in: 24 }, false), "In, of 33 · 9 still to come");
  assert.equal(countLine({ booked: 33, in: 24 }, true), "In, of 33 · 9 still to come · No connection");
  assert.equal(countLine({ booked: 33, in: 33 }, false), "In, of 33");
});

test("doorState: 25 and 24 hours before, 3 hours after the end, a draft, cancelled", () => {
  const e = ev({});
  const start = ist("2026-12-11T20:00");
  const end = ist("2026-12-11T22:00");
  const OPENS = "Check-in opens 24 hours before the start.";
  assert.equal(doorState(e, start - 25 * 60 * MIN), OPENS);
  assert.equal(doorState(e, start - 24 * 60 * MIN), null);
  assert.equal(doorState(e, end + 3 * 60 * MIN), null);
  assert.equal(doorState(e, end + 3 * 60 * MIN + 1), "Check-in for this event has closed.");
  assert.equal(doorState(ev({ status: "draft" }), NOW), OPENS);
  assert.equal(doorState(ev({ status: "cancelled" }), NOW), "This event is cancelled.");
});

test("admitBody and undoBody: a part-admitted group, an undo back to one", () => {
  assert.deepEqual(admitBody(guest({ quantity: 3, admitted: 1 })), { from: 1, total: 3 });
  assert.deepEqual(undoBody(guest({ quantity: 3, admitted: 3 }), { id: "g", before: 1 }), { from: 3, total: 1 });
});

test("merged: the API's in, right when another door changed a row the Find didn't return", () => {
  // Read: X and Y out, 0 of 2 in. Another door lets X in (the API's in is 1). Find returns Y only.
  const x = guest({ id: "x", name: "Xavier" });
  const y = guest({ id: "y", name: "Yamini" });
  const d: DoorGuests = { guests: [x, y], booked: 2, in: 0 };
  const m = merged(d, { guests: [y], booked: 2, in: 1 });
  assert.equal(m.in, 1);
  assert.deepEqual(m.guests, [x, y]);
  const z = guest({ id: "z", name: "Zoya", admitted: 1, checkedInAt: AT });
  assert.deepEqual(merged(m, { guests: [z], booked: 3, in: 2 }).guests.map((g) => g.id), ["x", "y", "z"]);
});

test("alreadyIn: in long before the click is another door's; a retry or a fresh one is ours", () => {
  const sent = ist("2026-12-11T20:35");
  const old = guest({ admitted: 1, checkedInAt: iso("2026-12-11T20:10") });
  assert.equal(alreadyIn(old, 0, false, sent), true);
  assert.equal(alreadyIn(old, 0, true, sent), false);
  assert.equal(alreadyIn(old, 1, false, sent), false);
  assert.equal(alreadyIn(guest({ admitted: 1, checkedInAt: new Date(sent + 200).toISOString() }), 0, false, sent), false);
  assert.equal(alreadyIn(guest({ admitted: 1, checkedInAt: new Date(sent - 4_000).toISOString() }), 0, false, sent), false);
  const f = afterFail({ status: 200, code: "already", message: "", guest: old }, "admit", NOW + 3 * 3_600_000);
  assert.deepEqual(f, { line: "In at 8:10 PM", pill: false, guest: old, offline: false });
});

test("pruneMine: only rows still in past their count before", () => {
  const gs = [guest({ id: "a", admitted: 1 }), guest({ id: "b", admitted: 0 }), guest({ id: "c", quantity: 3, admitted: 1 })];
  const mine = [{ id: "a", before: 0 }, { id: "b", before: 0 }, { id: "c", before: 1 }, { id: "gone", before: 0 }];
  assert.deepEqual(pruneMine(mine, gs), [{ id: "a", before: 0 }]);
});

test("csvCell: a leading tab or return is guarded too", () => {
  assert.equal(csvCell("\t=1"), `"'\t=1"`);
  assert.equal(csvCell("\r=1"), `"'\r=1"`);
});

test("PAGE_ROLES: Crew the door and Sent alone; a lead every page; Admins every page", () => {
  const by = (r: string) => Object.entries(PAGE_ROLES).filter(([, rs]) => (rs as readonly string[]).includes(r)).map(([k]) => k);
  assert.deepEqual(by("crew"), ["door", "messages"]);
  assert.deepEqual(by("lead"), ["overview", "tickets", "attendees", "door", "messages", "team", "edit"]);
  assert.deepEqual(by("admin"), by("lead")); // no page is the Admins' alone; their parts inside are
});

test("repeatsOf: weekly, monthly, a lone event; hoursLine with whenLine unchanged", () => {
  const series = { id: "s1", every: "week" as const, until: null, count: 12, index: 0 };
  assert.equal(repeatsOf(ev({ series })), "Every Friday");
  assert.equal(repeatsOf(ev({ series: { ...series, every: "month" } })), "Every month on the 11th");
  assert.equal(repeatsOf(ev({ series: null })), null);
  assert.equal(hoursLine(ev({})), "8 to 10 PM");
  assert.equal(hoursLine(ev({ startsAt: iso("2026-12-11T11:00"), endsAt: iso("2026-12-11T14:00") })), "11 AM to 2 PM");
  assert.equal(hoursLine(ev({ endsAt: null })), null);
  assert.equal(whenLine(ev({})), "Fri 11 Dec, 8 to 10 PM");
  assert.equal(whenLine(ev({ startsAt: iso("2026-12-11T11:00"), endsAt: iso("2026-12-11T14:00") })), "Fri 11 Dec, 11 AM to 2 PM");
  assert.equal(whenLine(ev({ endsAt: iso("2026-12-12T01:00") })), "Fri 11 Dec, 8 PM to Sat 12 Dec, 1 AM");
  assert.equal(whenLine(ev({ startsAt: null })), "No date yet");
});

test("a team ticket: on a hackathon only, sized by its details, sent only when changed", () => {
  const team = teamOf({ category: "hackathons", details: { teamMin: 2, teamMax: 4 } })!;
  assert.deepEqual(team, { min: 2, max: 4, set: true });
  assert.equal(teamOf({ category: "jams", details: { teamMin: 2 } }), null);
  assert.equal(teamTicketLine(team), "One booking is one team of 2 to 4. The price is per person.");
  assert.equal(teamTicketLine(teamOf({ category: "hackathons", details: null })!), "One booking is one team of 1 to 10. The price is per person. Set your team size in Details.");
  assert.deepEqual(ticketBody({ ...ticketDraft(ticket), team: true }, ticket), { body: { team: true } });
  assert.deepEqual(ticketBody({ ...ticketDraft({ ...ticket, team: true }), note: "x" }, { ...ticket, team: true }), { body: { note: "x" } });
  const made = ticketBody({ ...ticketDraft(), name: "Team", price: "200", team: true });
  assert.ok("body" in made && made.body.team === true);
});

test("a hackathon team's guest: the team by their name, and on its lead's ticket the seats nobody claimed", () => {
  const g = (team: object) => guest({ team: { name: "Bit Happens", lead: true, open: 2, ...team } });
  assert.equal(comingLine(g({}), NOW), "1 ticket · Bit Happens · 2 seats not claimed: each teammate needs their own ticket");
  assert.equal(comingLine(g({ open: 1 }), NOW), "1 ticket · Bit Happens · 1 seat not claimed: each teammate needs their own ticket");
  assert.equal(comingLine(g({ lead: false }), NOW), "1 ticket · Bit Happens");
  assert.equal(peopleRows([g({})], NOW)[0].team, "Bit Happens");
});

test("a fest group's names are on the Door's row, never in the CSV", () => {
  const g = guest({ quantity: 3, names: ["Bina", "Chetan Rao"] });
  assert.equal(comingLine(g, NOW), "3 tickets · with Bina, Chetan Rao");
  assert.equal(comingLine(guest({}), NOW), "1 ticket");
  assert.doesNotMatch(csvOf([g], TOLD), /Bina|Chetan/);
});

test("refundRule reads right for each cut-off", () => {
  const says = (last: string) => `You decide for 3 days, and never in the last ${last} before the start. After that, Orbit does.`;
  assert.deepEqual(([6, 12, 24, 48, 168] as const).map(refundRule), ["6 hours", "12 hours", "24 hours", "2 days", "week"].map(says));
  assert.equal(refundRule(), says("24 hours"));
});
