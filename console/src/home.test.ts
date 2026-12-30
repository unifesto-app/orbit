import type { EventRow, HostMoney, HostStats, RefundAsk } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { dropsKey } from "./key.ts";
import { amountOf, answerOf, bookHours, clock, comingUp, dayWord, isUuid, reasonOf, rupees, sales, soldPct, tonight, tonightSold, tonightWhen, waiting } from "./home.ts";

const H = 3_600_000;
// India time, as an instant: "2026-12-25T19:00" → 7 PM on 25 Dec in India.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-23T12:00");

const ev = (o: Partial<EventRow>): EventRow => ({
  id: "e1", slug: "e", status: "published", visibility: "public", title: "Open Mic Night", category: null,
  startsAt: iso("2026-12-23T20:00"), endsAt: iso("2026-12-23T23:00"), timezone: "Asia/Kolkata", area: null, city: null,
  online: false, sold: 31, checkedIn: 0, capacity: 40, refundsOpen: 0, soldDays: [],
  picture: null, venue: null, publishedAt: null, updatedAt: iso("2026-12-20T10:00"), pricePaise: null, salesStartAt: null, salesEndAt: null, missing: [], series: null, ...o,
});

const ask = (o: Partial<RefundAsk>): RefundAsk => ({
  id: "r1", bookingId: "b1", eventId: "e2", eventTitle: "Year-end Roast", startsAt: iso("2026-12-26T19:00"), hostId: "h1", hostName: "Punchline",
  buyerName: "Riya Sharma", ticketTypeName: "General", quantity: 1, paidPaise: 52_400, amountPaise: 49_900, earningsPaise: 48_400,
  reason: "Can't come", status: "open", decides: "host", hostUntil: iso("2026-12-25T19:00"), answer: null, decidedAs: null, decidedAt: null,
  createdAt: iso("2026-12-22T10:00"), ...o,
});

const event = (o: Partial<HostMoney["events"][number]>): HostMoney["events"][number] => ({
  eventId: "e9", eventTitle: "Late Night Laughs", hostId: "h1", hostName: "Punchline", salesPaise: 0, commissionPaise: 0, includedPaise: 0,
  refundedPaise: 0, earningsPaise: 1_106_300, paidOutPaise: 0, requestedPaise: 0, availablePaise: 1_106_300, endsAt: iso("2026-12-04T23:00"),
  opensAt: iso("2026-12-07T23:00"), ...o,
});

const money = (o: Partial<HostMoney>): HostMoney => ({
  plan: "standard" as HostMoney["plan"], feeIncluded: false, readyPaise: 1_106_300, venue: null, payouts: [],
  account: { kind: "bank", bankName: "HDFC Bank", last4: "4821", holder: "Punchline", state: "verified", reason: null, until: null },
  events: [event({})], ...o,
});

test("Waiting on you: only open asks that are the host's to answer, oldest first", () => {
  const rows = waiting(
    [
      ask({ id: "new", createdAt: iso("2026-12-23T09:00"), buyerName: null }),
      ask({ id: "old" }),
      ask({ id: "orbit", decides: "orbit" }),
      ask({ id: "answered", status: "approved", decides: null }),
      ask({ id: "late", hostUntil: iso("2026-12-23T11:00") }),
      ask({ id: "nothing", amountPaise: 0 }),
    ],
    money({ readyPaise: 0 }),
    NOW,
  );
  assert.deepEqual(rows.map((r) => r.id), ["old", "new"]);
  const [riya, anon] = rows;
  assert.equal(riya.text, "Riya Sharma asked for ₹499 back");
  assert.equal(riya.detail, "Year-end Roast, Sat 26 Dec · you decide until Fri 25 Dec, 7 PM");
  assert.ok(riya.kind === "refund" && anon.kind === "refund");
  assert.equal(riya.why, "Why? Riya reads this");
  assert.equal(anon.text, "A buyer asked for ₹499 back");
  assert.equal(anon.why, "Why? The buyer reads this");
});

test("Waiting on you: the payout row", () => {
  const [one] = waiting([], money({}), NOW);
  assert.equal(one.text, "₹11,063 is ready to pay out");
  assert.equal(one.detail, "From Late Night Laughs, Fri 4 Dec · to HDFC Bank ••4821");
  assert.ok(one.kind === "payout" && one.amountPaise === 1_106_300);
  const several = waiting([], money({ events: [event({}), event({ eventId: "e8" }), event({ eventId: "e7" })] }), NOW);
  assert.equal(several[0].detail, "From 3 events · to HDFC Bank ••4821");
  assert.equal(waiting([], money({ account: null }), NOW).length, 0);
  assert.equal(waiting([], money({ account: { ...money({}).account!, state: "checking" } }), NOW).length, 0);
  assert.equal(waiting([], money({ readyPaise: 0 }), NOW).length, 0);
  // An ask already open doesn't hide it: readyPaise leaves that event out already.
  const asked = { id: "p", eventId: null, eventTitle: null, amountPaise: 100, status: "requested" as const, utr: null, reason: null, askedAt: "", at: "", heldPaise: 0, heldFor: [] };
  assert.equal(waiting([], money({ payouts: [asked] }), NOW).length, 1);
  assert.equal(one.id, "payout:1106300");
  // "From …" counts only events with money available whose payout has opened.
  const mixed = money({ events: [event({}), event({ eventId: "e8", availablePaise: 0 }), event({ eventId: "e6", requestedPaise: 100 }), event({ eventId: "e7", eventTitle: "Later", opensAt: iso("2026-12-30T23:00") })] });
  assert.equal(waiting([], mixed, NOW)[0].detail, "From Late Night Laughs, Fri 4 Dec · to HDFC Bank ••4821");
});

const stats = (days: number[], o: Partial<HostStats> = {}): HostStats => ({
  week: { tickets: 0, earningsPaise: 0 }, lastWeek: { tickets: 0, earningsPaise: 0 },
  days: days.map((t, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, tickets: t, earningsPaise: t * 29_900 })),
  lastDays: { tickets: 0, earningsPaise: 0 }, weeks: Array.from({ length: 12 }, () => ({ from: "", earningsPaise: 0 })),
  followers: 0, newFollowers: 0, saves: 0, newSaves: 0, ...o,
});
const zeros = Array<number>(30).fill(0);

test("Sales: a new host and a host with older sales", () => {
  const fresh = sales(stats(zeros), "month");
  assert.equal(fresh.amount, "₹0");
  assert.equal(fresh.line, "No tickets sold yet");
  assert.equal(fresh.change, null);
  assert.equal(fresh.chart, false);
  const older = sales(stats(zeros, { lastDays: { tickets: 4, earningsPaise: 119_600 } }), "month");
  assert.equal(older.line, "No tickets sold in the last 30 days");
  assert.equal(sales(stats([...zeros.slice(1), 2]), "week").line, "Earned in the last 7 days · 2 tickets");
  const month = sales(stats([...zeros.slice(1), 1]), "month");
  assert.equal(month.line, "Earned in the last 30 days · 1 ticket");
  assert.equal(month.chart, true);
  assert.equal(month.label, "Tickets sold a day over the last 30 days, 1 in all");
  assert.equal(month.ax0, "1 Nov");
  assert.equal(month.ax1, "16 Nov");
  assert.equal(sales(stats(zeros), "week").ax0, "Tue 24 Nov");
});

test("Sales: the change on the range before", () => {
  const thirty = Array<number>(30).fill(1); // 30 × ₹299 = ₹8,970
  assert.equal(sales(stats(thirty, { lastDays: { tickets: 0, earningsPaise: 760_200 } }), "month").change, "+18%");
  assert.equal(sales(stats(thirty, { lastDays: { tickets: 0, earningsPaise: 944_200 } }), "month").change, "−5%");
  assert.equal(sales(stats(thirty, { lastWeek: { tickets: 0, earningsPaise: 0 } }), "week").change, null);
  assert.equal(sales(stats(thirty, { week: { tickets: 7, earningsPaise: 209_300 }, lastWeek: { tickets: 7, earningsPaise: 209_300 } }), "week").change, null); // 0%
});

test("Tonight: check-in open from 24 hours before to 3 hours after the end", () => {
  const e = ev({});
  const start = Date.parse(e.startsAt!);
  const end = Date.parse(e.endsAt!);
  assert.equal(tonight([e], start - 24 * H - 1).length, 0);
  assert.equal(tonight([e], start - 24 * H).length, 1);
  assert.equal(tonight([e], end + 3 * H).length, 1);
  assert.equal(tonight([e], end + 3 * H + 1).length, 0);
  assert.equal(tonight([ev({ status: "cancelled" })], NOW).length, 0);
});

test("Tonight: the day word at 4:59 PM, 5 PM and 12:30 AM", () => {
  assert.equal(dayWord(iso("2026-12-23T16:59"), ist("2026-12-23T12:00")), "Today");
  assert.equal(dayWord(iso("2026-12-23T17:00"), ist("2026-12-23T12:00")), "Tonight");
  assert.equal(dayWord(iso("2026-12-24T00:30"), ist("2026-12-23T12:00")), "Tomorrow");
  // Begun yesterday evening, still on at 12:30 AM: tonight's.
  assert.equal(dayWord(iso("2026-12-23T22:00"), ist("2026-12-24T00:30")), "Tonight");
  const groups = tonight([ev({ id: "late", startsAt: iso("2026-12-24T10:00"), endsAt: iso("2026-12-24T13:00") }), ev({})], NOW);
  assert.deepEqual(groups.map((g) => [g.word, g.events.map((x) => x.id)]), [["Tonight", ["e1"]], ["Tomorrow", ["late"]]]);
  assert.deepEqual(tonightSold(ev({}), 926_900, 1), { sold: "31 of 40 sold", rest: "₹9,269 · 1 Crew on it" });
  assert.deepEqual(tonightSold(ev({ capacity: null }), 0, 0), { sold: "31 sold", rest: "" });
  assert.equal(soldPct(ev({ capacity: null })), null);
});

test("Coming up: Tonight's out, drafts without a date last, three at most", () => {
  const rows = comingUp(
    [ev({ id: "nodate", status: "draft", startsAt: null, endsAt: null, title: "Sunday Jam" }), ev({ id: "draft", status: "draft", startsAt: iso("2026-12-27T18:00") })],
    [ev({ id: "e1" }), ev({ id: "a", startsAt: iso("2026-12-26T19:00"), sold: 62, capacity: 120 }), ev({ id: "b", startsAt: iso("2026-12-31T19:00") })],
    new Set(["e1"]),
    NOW,
  );
  assert.deepEqual(rows.map((r) => r.id), ["a", "draft", "b"]);
  assert.equal(rows[0].line, "Sat 26 Dec, 7 PM · 62 of 120 sold");
  assert.equal(rows[1].line, "Sun 27 Dec, 6 PM · Draft");
  const two = comingUp([ev({ id: "nodate", status: "draft", startsAt: null })], [ev({ id: "a" })], new Set(), NOW);
  assert.deepEqual(two.map((r) => [r.id, r.line.split(" · ")[0]]), [["a", "Wed 23 Dec, 8 PM"], ["nodate", "No date yet"]]);
});

test("Money words", () => {
  assert.equal(rupees(1_106_300), "₹11,063");
  assert.equal(rupees(49_950), "₹499.50");
  assert.equal(rupees(10_000_000), "₹1,00,000");
});

test("Server Action inputs", () => {
  assert.ok(isUuid("6f1c1a0e-1a2b-4c3d-8e9f-0a1b2c3d4e5f"));
  assert.ok(!isUuid("../me") && !isUuid(42));
  assert.equal(reasonOf("  ok "), null);
  assert.equal(reasonOf("  Sold out show "), "Sold out show");
  assert.equal(reasonOf("x".repeat(501)), null);
  assert.equal(amountOf(1.5), null);
  assert.equal(amountOf(0), null);
  assert.equal(amountOf(100), 100);
});

test("Coming up: no cancelled events, no drafts whose date has passed", () => {
  const rows = comingUp(
    [ev({ id: "oct", status: "draft", startsAt: iso("2026-10-10T18:00") }), ev({ id: "nodate", status: "draft", startsAt: null })],
    [ev({ id: "gone", status: "cancelled", startsAt: iso("2026-12-27T19:00") }), ev({ id: "real", startsAt: iso("2026-12-28T19:00") })],
    new Set(),
    NOW,
  );
  assert.deepEqual(rows.map((r) => r.id), ["real", "nodate"]);
});

test("Sales: the headline, the Week change from week and lastWeek, the cap, and never reading weeks", () => {
  const thirty = Array<number>(30).fill(1); // ₹299 a day
  assert.equal(sales(stats(thirty), "month").amount, "₹8,970");
  assert.equal(sales(stats(thirty), "week").amount, "₹2,093");
  const week = { tickets: 7, earningsPaise: 236_000 };
  assert.equal(sales(stats(thirty, { week, lastWeek: { tickets: 7, earningsPaise: 200_000 } }), "week").change, "+18%");
  assert.equal(sales(stats(thirty, { lastDays: { tickets: 1, earningsPaise: 800 } }), "month").change, null); // +112,025%
  assert.equal(sales(stats(thirty, { lastDays: { tickets: 1, earningsPaise: 89_700 } }), "month").change, "+900%");
  const weeks = Array.from({ length: 12 }, (_, i) => ({ from: "", earningsPaise: i === 0 ? 29_900 : 0 }));
  assert.equal(sales(stats(zeros, { weeks }), "month").line, "No tickets sold in the last 30 days");
});

test("Times and bars", () => {
  assert.equal(clock(iso("2026-12-23T19:30")), "7:30 PM");
  assert.equal(clock(iso("2026-12-23T00:00")), "12 AM");
  assert.equal(clock(iso("2026-12-23T12:00")), "12 PM");
  assert.equal(tonightWhen(iso("2026-12-24T10:00"), NOW), "Tomorrow, 10 AM");
  assert.equal(tonightWhen(iso("2026-12-23T20:00"), NOW), "Today, 8 PM");
  assert.equal(soldPct(ev({})), 77.5);
  assert.equal(soldPct(ev({ sold: 50 })), 100);
});

test("answerOf: done, settled or failed", () => {
  const no = (status: number, error: string, message = "From the API.") => ({ ok: false as const, status, error: { error, message } });
  assert.deepEqual(answerOf("approve", { ok: true, data: ask({ amountPaise: 45_000 }) }), { state: "done", line: "Approved. ₹450 goes back to Riya." });
  assert.deepEqual(answerOf("decline", { ok: true, data: ask({ buyerName: null }) }), { state: "done", line: "Declined. The buyer keeps the ticket." });
  assert.deepEqual(answerOf("request", { ok: true, data: {} }), { state: "done", line: "Requested. We'll tell you when it's sent." });
  // A repeat of the key (API33): done earlier, nothing new; it still spends the key.
  const again = answerOf("request", { ok: true, data: { id: "p1", payouts: [], repeat: true } });
  assert.deepEqual(again, { state: "done", line: "Already done. Nothing new was sent.", repeat: true });
  assert.equal(dropsKey(again), true);
  for (const code of ["answered", "withOrbit", "closed", "ended"]) assert.deepEqual(answerOf("approve", no(409, code)), { state: "settled", line: "From the API." });
  for (const code of ["nothingReady", "askOpen", "hostClosed", "accountNotVerified", "notYet"]) assert.equal(answerOf("request", no(409, code)).state, "settled");
  assert.equal(answerOf("request", no(400, "tooMuch")).state, "settled");
  assert.deepEqual(answerOf("approve", no(409, "checkedIn")).state, "failed");
  assert.deepEqual(answerOf("request", no(409, "keyUsed")), { state: "failed", line: "Already requested for another amount. Reload to see it.", spent: true });
  assert.equal(answerOf("request", no(500, "server")).spent, undefined); // a server error keeps the key: the next press is a repeat
  assert.deepEqual(answerOf("approve", no(409, "nothingBack", "Already refunded. Decline it.")), { state: "failed", line: "Already refunded. Decline it." });
  assert.deepEqual(answerOf("request", no(409, "agreementNeeded")), { state: "failed", line: "Sign the payout agreement first." });
  assert.deepEqual(answerOf("request", no(409, "weekly", "You can ask once a week.")), { state: "failed", line: "You can ask once a week." });
  assert.deepEqual(answerOf("approve", no(503, "paymentsOff")), { state: "failed", line: "Couldn't approve. Try again." });
  assert.deepEqual(answerOf("decline", no(0, "offline")), { state: "failed", line: "Couldn't decline. Try again." });
  assert.deepEqual(answerOf("request", no(500, "server")), { state: "failed", line: "Couldn't request. Try again." });
});

test("bookHours: too few say nothing; the hours with bookings, 8 at least; the peak and its note", () => {
  const grid = (cells: [number, number, number][]) => {
    const g = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    for (const [d, h, n] of cells) g[d][h] = n;
    return g;
  };
  assert.equal(bookHours(undefined), null); // an API without hours: Home as it was
  assert.equal(bookHours(grid([])), null);
  assert.equal(bookHours(grid([[0, 9, 4], [1, 9, 4], [2, 9, 4], [3, 9, 4], [4, 9, 3]])), null); // 19 tickets
  assert.equal(bookHours(grid([[5, 21, 40]])), null); // one group's booking
  const v = bookHours(grid([[5, 21, 128], [4, 20, 64], [0, 19, 5], [1, 22, 5], [6, 23, 5]]))!;
  assert.equal(v.n, 8); // 7 PM to 11 PM, widened back to 4 PM
  assert.deepEqual(v.axis, ["4 PM", "6 PM", "8 PM", "10 PM"]);
  assert.equal(v.note, "Sat, 9 PM · 128 tickets");
  assert.deepEqual(v.rows.map((r) => r.cells.length), new Array(7).fill(8));
  assert.deepEqual(v.rows[5].cells[5], { on: 1, peak: true });
  assert.deepEqual(v.rows[4].cells[4], { on: 0.5, peak: false });
  assert.equal(v.x, 5.5 / 8);
  assert.equal(v.label, "Tickets by the hour they were booked, last 4 weeks: 207 in all, most on Sat, 9 PM, 128. By day: Mon 5, Tue 5, Wed 0, Thu 0, Fri 64, Sat 128, Sun 5.");
  assert.equal(bookHours(grid([[0, 0, 9], [1, 0, 9], [2, 1, 9], [3, 23, 9], [4, 12, 9]]))!.n, 24);
  assert.deepEqual(bookHours(grid([[0, 0, 9], [1, 0, 9], [2, 1, 9], [3, 0, 9], [4, 1, 9]]))!.axis[0], "12 AM"); // widened forward from midnight
});

test("a payout refused for an open ask to be the owner settles with the API's words", () => {
  const message = "An Admin has asked Orbit to be this host's owner. Payouts wait until that's settled.";
  assert.deepEqual(answerOf("request", { ok: false, status: 409, error: { error: "ownerAsked", message } }), { state: "settled", line: message });
});
