import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicSlots, StationRow, Week } from "@orbit/contract";
import { ahead, hoursFact, isGone, noStarts, offPeakLine, offWhy, openLine, overlap, pickedStart, pickOf, pickQuery, plural, priceFact, railDays, refusal, settle, startOf, units, whenLine, withPick } from "./app/(home)/h/[slug]/venue.ts";

// The venue page's words and rules (WEB51). Thu 17 Dec 2026 is the boards' today.

const ist = (day: string, hm: string) => Date.parse(`${day}T${hm}:00+05:30`);
const thu = (hm: string) => ist("2026-12-17", hm);
const all = (h: Week[number]) => Array<Week[number]>(7).fill(h) as Week;
const week = (...days: Week[number][]) => days as Week; // Sunday first

test("openLine: open, before opening, after closing, and past midnight", () => {
  const daily = all([6, 24]);
  assert.equal(openLine(daily, thu("20:00")), "Open till 12 AM");
  assert.equal(openLine(daily, thu("05:00")), "Opens at 6 AM");
  assert.equal(openLine(daily, thu("06:00")), "Open till 12 AM");
  assert.equal(openLine(all([10, 22]), thu("22:00")), "Opens tomorrow at 10 AM");
  const late = all([11, 26]);
  assert.equal(openLine(late, thu("23:00")), "Open till 2 AM");
  assert.equal(openLine(late, thu("01:30")), "Open till 2 AM"); // still Wednesday's
  assert.equal(openLine(late, thu("02:00")), "Opens at 11 AM");
});

test("openLine: closed days are skipped; a week with none is Closed", () => {
  const weekend = week([6, 22], null, null, null, null, null, [6, 22]);
  assert.equal(openLine(weekend, thu("12:00")), "Opens Sat at 6 AM");
  const thursdays = week(null, null, null, null, [6, 22], null, null);
  assert.equal(openLine(thursdays, thu("23:00")), "Opens next Thu at 6 AM");
  assert.equal(openLine(all(null), thu("12:00")), "Closed");
});

test("openLine: openings that touch are one", () => {
  assert.equal(openLine(all([0, 24]), thu("12:00")), "Open 24 hours");
  assert.equal(openLine(all([6, 30]), thu("03:00")), "Open 24 hours");
  // Thursday to midnight, then Friday from midnight to 3 AM: not "till 12 AM".
  const on = week(null, null, null, null, [18, 24], [0, 3], null);
  assert.equal(openLine(on, thu("20:00")), "Open till 3 AM");
  // Open right through to Saturday 10 PM: said with its day.
  const through = week(null, null, null, null, [6, 24], [0, 24], [0, 22]);
  assert.equal(openLine(through, thu("20:00")), "Open till 10 PM Sat");
});

test("hoursFact: every day only when all seven match, else the running opening's or today's", () => {
  assert.deepEqual(hoursFact(all([6, 24]), thu("12:00")), { value: "6 AM", label: "to 12 AM, every day" });
  assert.deepEqual(hoursFact(all([0, 24]), thu("12:00")), { value: "24 hours", label: "every day" });
  // Six days the same and one closed isn't every day
  assert.deepEqual(hoursFact(week([6, 24], null, [6, 24], [6, 24], [6, 24], [6, 24], [6, 24]), thu("12:00")), { value: "6 AM", label: "to 12 AM, today" });
  const mixed = week([10, 26], null, [11, 23], [11, 26], [12, 24], [0, 24], [10, 26]);
  assert.deepEqual(hoursFact(mixed, thu("12:00")), { value: "12 PM", label: "to 12 AM, today" });
  assert.deepEqual(hoursFact(mixed, thu("01:00")), { value: "11 AM", label: "to 2 AM, today" }); // Wednesday's, till 2
  assert.deepEqual(hoursFact(mixed, thu("02:00")), { value: "12 PM", label: "to 12 AM, today" });
  assert.deepEqual(hoursFact(mixed, ist("2026-12-18", "12:00")), { value: "24 hours", label: "today" });
  assert.deepEqual(hoursFact(mixed, ist("2026-12-21", "12:00")), { value: "Closed", label: "today" });
});

const row = (x: Partial<StationRow>) => ({ pricePaise: 120000, offPeak: null, ...x }) as StationRow;
const off = { from: 6, to: 16, weekdays: true, pricePaise: 90000 };

test("priceFact: off-peak counted, one price, free", () => {
  assert.deepEqual(priceFact([row({ offPeak: off }), row({ pricePaise: 100000 })]), { value: "₹900", label: "to ₹1,200 an hour" });
  assert.deepEqual(priceFact([row({})]), { value: "₹1,200", label: "an hour" });
  assert.deepEqual(priceFact([row({ pricePaise: 0 })]), { value: "Free", label: undefined });
  assert.equal(priceFact([]), null);
});

test("units: English plurals, already plural left alone, other scripts counted", () => {
  const many = { pitch: "pitches", box: "boxes", PC: "PCs", bay: "bays", PCs: "PCs", lobby: "lobbies", PS5: "PS5s", table: "tables", glass: "glasses" };
  for (const [one, more] of Object.entries(many)) assert.equal(plural(one), more);
  assert.equal(units("pitch", 1), "1 pitch");
  assert.equal(units("pitch", 2), "2 pitches");
  assert.equal(plural("టేబుల్"), null);
  assert.equal(units("మేజా", 2), "2 × మేజా");
});

test("offPeakLine: before, from and to, weekdays or every day", () => {
  assert.equal(offPeakLine(off, all([6, 24])), "₹900 before 4 PM on weekdays");
  assert.equal(offPeakLine({ ...off, weekdays: false }, all([11, 26])), "₹900 before 4 PM");
  assert.equal(offPeakLine({ ...off, from: 10 }, all([6, 24])), "₹900 from 10 AM to 4 PM on weekdays");
  // Only the days it runs on count: Sunday opens at 5, but it's a weekday price.
  assert.equal(offPeakLine(off, week([5, 24], [6, 24], [6, 24], null, [6, 24], [6, 24], [5, 24])), "₹900 before 4 PM on weekdays");
  assert.equal(offPeakLine({ ...off, weekdays: false }, week([5, 24], [6, 24], [6, 24], null, [6, 24], [6, 24], [5, 24])), "₹900 from 6 AM to 4 PM");
  assert.equal(offPeakLine(off), "₹900 from 6 AM to 4 PM on weekdays"); // hours not known
  assert.equal(offPeakLine({ ...off, from: 0, to: 24 }, all([6, 24])), "₹900 on weekdays");
});

test("railDays: 14, Today by India's date and not the first place", () => {
  const d = railDays("2026-12-17", thu("12:00"));
  assert.equal(d.length, 14);
  assert.deepEqual(d[0], { day: "2026-12-17", n: "17", label: "Today", name: "Today, Thu 17 Dec" });
  assert.deepEqual(d[2], { day: "2026-12-19", n: "19", label: "Sat", name: "Sat 19 Dec" });
  // 1 AM on Friday, still Thursday's opening
  assert.deepEqual(railDays("2026-12-17", ist("2026-12-18", "01:00")).slice(0, 3).map((x) => x.label), ["Thu", "Today", "Sat"]);
  assert.equal(railDays("2026-12-25", thu("12:00"))[7]!.name, "Fri 1 Jan");
});

type St = PublicSlots["stations"][number];
const SAT = "2026-12-19";
const st = (free: [string, number][], x: Partial<St> = {}, day = SAT) =>
  ({ id: "a", name: "Football", unit: "pitch", count: 2, whole: true, step: 60, free: free.map(([hm, n]) => ({ at: new Date(ist(day, hm)).toISOString(), free: n })), ...x }) as St;
const slots = (stations: St[], day = SAT, opening: PublicSlots["opening"] = { opens: "", closes: "" }): PublicSlots => ({ day, opening, stations });
const said = (s: St, hours: number, now = thu("12:00"), day = SAT) => noStarts(slots([s], day), s, hours, now);

test("noStarts: closed, nothing left, too long, full, and null when there's a start", () => {
  const none = st([]);
  assert.deepEqual(noStarts(slots([none], "2026-12-21", null), none, 1, thu("12:00")), { title: "Closed on Mon 21 Dec", line: "Pick another day." });
  assert.equal(noStarts(slots([none], "2026-12-17", null), none, 1, thu("12:00"))!.title, "Closed today");
  assert.deepEqual(said(none, 1, thu("23:30"), "2026-12-17"), { title: "Nothing left to book today.", line: "Pick another day." });
  assert.equal(said(none, 1)!.title, "Nothing left to book on Sat 19 Dec.");
  const two = st([["22:00", 1], ["23:00", 1]], {}, "2026-12-17");
  assert.deepEqual(said(two, 3, thu("21:30"), "2026-12-17"), { title: "Nothing left for 3 hours today", line: "Try 1 hour or another day." });
  assert.equal(said(two, 2, thu("21:30"), "2026-12-17"), null);
  const gaps = st([["20:00", 1], ["21:00", 0], ["22:00", 1]]);
  assert.deepEqual(said(gaps, 2), { title: "Full for 2 hours on Sat 19 Dec", line: "Try 1 hour or another day." });
  const full = st([["20:00", 0], ["21:00", 0]]);
  assert.deepEqual(said(full, 2), { title: "Full for 2 hours on Sat 19 Dec", line: "Pick another day." });
  assert.deepEqual(said(full, 1), { title: "Full for 1 hour on Sat 19 Dec", line: "Pick another day." });
  // Too few for the count still has starts: the grid says how many.
  assert.equal(said(st([["20:00", 2]], { whole: false, count: 12 }), 1), null);
});

test("a start's label, and one the clock has passed", () => {
  assert.equal(offWhy(0, 1), "Full");
  assert.equal(offWhy(2, 3), "2 free");
  assert.equal(offWhy(3, 3), null);
  const s = st([["20:00", 1], ["21:00", 1]]);
  assert.deepEqual(ahead(s, 1, ist(SAT, "20:00")).length, 2);
  assert.deepEqual(ahead(s, 1, ist(SAT, "20:01")).map((x) => x.at), [ist(SAT, "21:00")]);
});

test("settle keeps the start only while it can be booked, on another day too", () => {
  const now = thu("12:00");
  const day = slots([st([["20:00", 1], ["21:00", 0], ["22:00", 1]]), st([["20:00", 2], ["21:00", 2]], { id: "b", whole: false, count: 4 })]);
  const p = { station: "a", hours: 1, count: 1, start: startOf(day, ist(SAT, "20:00")) };
  assert.deepEqual(settle(p, day, now), p);
  assert.equal(settle({ ...p, hours: 2 }, day, now).start, null);
  assert.equal(settle({ ...p, station: "b", hours: 2 }, day, now).start, p.start);
  assert.equal(settle({ ...p, station: "b", count: 3 }, day, now).start, null);
  assert.equal(settle({ ...p, station: "b", count: 9 }, day, now).count, 4);
  assert.equal(settle({ ...p, count: 3 }, day, now).count, 1); // booked whole
  assert.equal(settle(p, day, ist(SAT, "20:30")).start, null);
  assert.deepEqual(settle({ ...p, station: "gone" }, day, now), { ...p, station: "a", start: null }); // 8 PM is free there, but isn't what they picked
  const sun = slots([st([["20:00", 1]], {}, "2026-12-20")], "2026-12-20");
  assert.equal(pickedStart(settle(p, sun, now), sun, now)!.at, ist("2026-12-20", "20:00"));
});

test("isGone: an address's pick that's full, past, on a station or a day that's gone", () => {
  const now = thu("12:00");
  const day = slots([st([["20:00", 1], ["21:00", 0]]), st([["20:00", 2]], { id: "b", whole: false, count: 4 })]);
  const came = (x: Partial<typeof picks> = {}, on = SAT) => ({ day: on, picks: { ...picks, ...x } });
  const picks = { station: "a", hours: 1, count: 1, start: startOf(day, ist(SAT, "20:00")) };
  assert.equal(isGone(came(), day, now), false);
  assert.equal(isGone(came({ count: 3 }), day, now), false); // booked whole
  assert.equal(isGone(came({ start: startOf(day, ist(SAT, "21:00")) }), day, now), true); // full
  assert.equal(isGone(came({ station: "b", count: 3 }), day, now), true); // 2 free
  assert.equal(isGone(came(), day, ist(SAT, "20:30")), true); // past
  assert.equal(isGone(came({ station: "gone" }), day, now), true);
  assert.equal(isGone(came({}, "2026-12-01"), day, now), true); // its day isn't in the rail, so another was read
});

test("whenLine: one AM or PM where they match, the start's own day, what's counted", () => {
  const now = thu("12:00");
  assert.equal(whenLine(ist(SAT, "20:00"), 2, now), "Sat 19 Dec · 8 to 10 PM");
  assert.equal(whenLine(thu("21:00"), 2, now, "3 PCs"), "Today · 9 to 11 PM · 3 PCs");
  assert.equal(whenLine(ist(SAT, "11:00"), 2, now), "Sat 19 Dec · 11 AM to 1 PM");
  assert.equal(whenLine(ist(SAT, "20:30"), 1, now), "Sat 19 Dec · 8:30 to 9:30 PM");
  assert.equal(whenLine(ist(SAT, "23:00"), 1, now), "Sat 19 Dec · 11 PM to 12 AM");
  assert.equal(whenLine(ist("2026-12-20", "01:00"), 1, now), "Sun 20 Dec · 1 to 2 AM"); // in Saturday's opening
});

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const pick = (q: string) => pickOf(new URLSearchParams(q));

test("overlap: a linked time inside the slot they hold", () => {
  const at = (hour: number, hours: number, station = ID, day = SAT) => ({ day, picks: { station, hours, count: 1, start: hour * 3_600_000 } });
  const held = at(20, 2);
  assert.ok(overlap(held, at(20, 1)) && overlap(held, at(21, 1)) && overlap(held, at(19, 2)));
  assert.ok(!overlap(held, at(22, 1)) && !overlap(held, at(19, 1)));
  assert.ok(!overlap(held, at(20, 1, "other")) && !overlap(held, at(20, 1, ID, "2026-12-20")));
  assert.ok(overlap(at(25, 1), at(1, 1, ID, "2026-12-20"))); // 1 AM, in either day's opening
});

test("the pick in the address: there and back, and nothing but what pickQuery writes", () => {
  const picks = { station: ID, hours: 2, count: 3, start: 1500 * 60_000 }; // 1 AM, in Saturday's opening
  const q = pickQuery(picks, SAT);
  assert.equal(q, `?s=${ID}&d=${SAT}&t=1500&h=2&n=3`);
  assert.deepEqual(pick(q), { day: SAT, picks });
  assert.equal(pickQuery({ ...picks, start: null }, SAT), "");
  assert.ok(pick(q.replace("t=1500", "t=0")));
  for (const [from, to] of [[ID, "a"], [SAT, "2026-02-31"], [SAT, "2026-13-01"], [SAT, "today"], ["t=1500", "t=2881"], ["t=1500", "t=-60"], ["t=1500", "t=1e3"], ["t=1500", "t="], ["h=2", "h=0"], ["h=2", "h=5"], ["h=2", "h=1.5"], ["n=3", "n=0"], ["n=3", "n=101"], ["&n=3", ""]] as const)
    assert.equal(pick(q.replace(from, to)), null, to);
  assert.equal(pick(""), null);
});

test("a pick goes into an address beside what's there, and out again", () => {
  assert.equal(withPick("?utm_source=x&s=old&t=1", "?s=a&t=60"), "?utm_source=x&s=a&t=60");
  assert.equal(withPick("?utm_source=x&s=old&t=1", ""), "?utm_source=x");
  assert.equal(withPick("?s=old&d=1", ""), "");
});

test("refusal: tooMany is two things, told apart by status", () => {
  const no = (status: number, error: string) => refusal(status, { error, message: "Too many. Don't." });
  assert.deepEqual(no(429, "tooMany"), { no: "kept", title: "Too many.", line: "Don’t." });
  assert.deepEqual(no(409, "tooMany"), { no: "again", title: "Too many.", line: "Don’t." });
  assert.equal(no(400, "badTime").no, "again");
  assert.equal(no(404, "notFound").no, "again");
  assert.deepEqual(no(409, "full"), { no: "full", title: "That time just filled up" });
  assert.deepEqual(no(409, "hostClosed"), { no: "closed", title: "Not taking bookings right now" });
  assert.equal(no(0, "offline").title, "Can’t reach Orbit right now");
  assert.equal(no(502, "server").no, "kept");
  assert.equal(no(409, "payOpen").no, "kept"); // their last payment here, not this pick (API38)
});
