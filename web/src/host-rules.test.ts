import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventCard, TierCard } from "@orbit/contract";
import { billOf, byMonth, countsLine, dateRow, kindLine, nameSize, nextChange, nextLine, nightOf, pastDay, priceOf, rowsOf, wordsOf } from "./app/(new)/_host/rules.ts";

// The host and performer pages' rules (docs/design/website/hosts/), on the drawings' own evening: 5 PM on Thu 31 Dec 2026.
const NOW = Date.parse("2026-12-31T17:00:00+05:30");
const DAY = 86_400_000;
const at = (day: number, hour: number) => new Date(Date.parse("2026-12-31T00:00:00+05:30") + day * DAY + hour * 3_600_000).toISOString();
const tier = (x: Partial<TierCard> = {}) => ({ id: "t", name: "General", pricePaise: 20000, quantity: 100, left: 80, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, ...x }) as TierCard;
const COURT = { venue: "The Courtyard", address: "", area: "Jubilee Hills", city: "Hyderabad", lat: null, lng: null };
const ATTIC = { ...COURT, venue: "The Attic", area: "Banjara Hills" };
let n = 0;
const ev = (day: number, hour: number, title: string, x: Partial<EventCard> = {}) =>
  ({ id: `e${++n}`, slug: title, title, category: "comedy", startsAt: at(day, hour), endsAt: at(day, hour + 2), publishedAt: at(-20, 10), status: "published", visibility: "public", place: COURT, online: false, pricePaise: 20000, tiers: [tier()], host: { id: "punch", name: "Punchline Collective" }, minAge: null, series: null, ...x }) as EventCard;

test("a host's line: its kind and city, its city alone, or what it's part of", () => {
  assert.equal(kindLine({ kind: "comedy-group", city: "Hyderabad", parent: null }), "Comedy group in Hyderabad");
  assert.equal(kindLine({ kind: "other", city: "Hyderabad", parent: null }), "In Hyderabad");
  assert.equal(kindLine({ kind: "college-club", city: "Hyderabad", parent: { slug: "musi", name: "Musi" } }), "College club of");
});

test("followers and loves, each only when the API sends it", () => {
  assert.equal(countsLine(3240, 1106), "3,240 followers, loved by 1,106");
  assert.equal(countsLine(null, 962), "Loved by 962");
  assert.equal(countsLine(412, null), "412 followers");
  assert.equal(countsLine(null, undefined), null);
});

test("a name is set as the drawings have it, and smaller when a word wouldn't fit a phone's line", () => {
  const size = (name: string) => Object.values(nameSize(name));
  assert.deepEqual(size("Punchline Collective"), [0, 0]);
  assert.deepEqual(size("Musi Institute of Technology"), [1, 1]);
  assert.deepEqual(size("The Hyderabad Society for Improvised Theatre, Street Plays and Anything Else"), [2, 2]);
  assert.deepEqual(size("Photographers"), [0, 1]);
});

test("a night says when in its own words: tonight, the day, or that it's on", () => {
  const night = (e: EventCard) => { const { label, res, time, far } = nightOf(e, NOW, false); return [label, res, time, far]; };
  assert.deepEqual(night(ev(0, 21, "a")), ["tonight", true, "9 PM", null]);
  assert.deepEqual(night(ev(1, 20, "a")), ["tomorrow", true, "8 PM", null]);
  assert.deepEqual(night(ev(5, 18, "a")).slice(3), ["Tue 5 Jan, 6 PM"]);
  assert.deepEqual(night(ev(0, 16, "a", { endsAt: at(0, 23) })), ["On now", false, "till 11 PM", null]);
  assert.equal(nightOf(ev(1, 20, "a", { series: { every: "week" } }), NOW, false).where, "Every Friday, The Courtyard, Jubilee Hills");
  assert.equal(nightOf(ev(1, 20, "a"), NOW, true).where, "The Courtyard, Hyderabad");
  assert.equal(nightOf(ev(1, 20, "a", { place: null, online: true }), NOW, true).where, "Online");
  assert.equal(nextLine(ev(0, 21, "a"), NOW), "Next: tonight, 9 PM");
  assert.equal(nextLine(ev(0, 16, "a", { endsAt: at(0, 23) }), NOW), "On now, till 11 PM");
});

test("what it costs, or why there's none to have", () => {
  const price = (x: Partial<TierCard>, e: Partial<EventCard> = {}) => { const { says, quiet, note } = priceOf(ev(1, 20, "a", { tiers: [tier(x)], ...e }), NOW); return [says, quiet, note]; };
  assert.deepEqual(price({}), ["₹200", false, null]);
  assert.deepEqual(price({ pricePaise: 0 }, { pricePaise: 0 }), ["Free", false, null]);
  assert.deepEqual(price({ left: 35 }), ["₹200", false, "Filling fast"]);
  assert.deepEqual(price({ left: 6 }), ["₹200", false, "Almost full"]);
  assert.deepEqual(price({ left: 6 }, { minAge: 21 }), ["₹200", false, "Almost full, 21+"]);
  assert.deepEqual(price({ left: 0 }), ["Sold out", true, null]);
  assert.deepEqual(price({ left: 0 }, { waitlist: true }), ["Waitlist open", false, null]);
  assert.deepEqual(price({ salesStartAt: at(9, 10) }), ["Opens Sat 9 Jan", false, null]);
  assert.deepEqual(price({ salesEndAt: at(-1, 10) }), ["Booking closed", true, null]);
  // One type closed with seats left and the other sold out is as shut as both
  assert.deepEqual(price({}, { tiers: [tier({ salesEndAt: at(-1, 10) }), tier({ left: 0 })] }), ["Booking closed", true, null]);
  // Once it's on, the status says only that; what's left to book still shows
  const on = { startsAt: at(0, 16), endsAt: at(0, 23) };
  assert.deepEqual(price({ left: 35 }, on), ["₹200", false, "Filling fast"]);
  assert.deepEqual(price({ left: 0 }, on), ["Sold out", true, null]);
  assert.deepEqual(price({ salesEndAt: at(0, 15) }, on), ["Booking closed", true, null]);
  assert.deepEqual(priceOf(ev(1, 20, "a", { tiers: [] }), NOW), { says: null, quiet: false, note: null });
});

test("all the dates, by month, and a far one's year", () => {
  const months = byMonth([ev(0, 21, "a"), ev(1, 20, "b"), ev(31, 21, "c"), ev(34, 20, "d"), ev(366, 20, "e")], NOW);
  assert.deepEqual(months.map((m) => [m.month, m.nights.length]), [["December", 1], ["January", 2], ["February", 1], ["January 2028", 1]]);
  const row = dateRow(ev(1, 20, "a", { series: { every: "week" } }), NOW, false);
  assert.deepEqual([row.day, row.line], ["Fri 1", "Every Friday, 8 PM, The Courtyard"]);
});

test("a past day says its year once it's over six months old", () => {
  assert.equal(pastDay(at(-19, 20), NOW), "Sat 12 Dec");
  assert.equal(pastDay(at(-341, 10), NOW), "Sat 24 Jan 2026");
  assert.equal(pastDay(at(-19, 20), NOW, true), "12 Dec");
});

test("the page asks again at the next start, end, sale or midnight", () => {
  assert.equal(nextChange([], NOW), Date.parse(at(1, 0)));
  assert.equal(nextChange([ev(0, 21, "a"), ev(5, 20, "b")], NOW), Date.parse(at(0, 21)));
  assert.equal(nextChange([ev(5, 20, "b", { tiers: [tier({ salesStartAt: at(0, 18) })] })], NOW), Date.parse(at(0, 18)));
});

test("long words are set small, and short ones aren't", () => {
  assert.deepEqual(wordsOf("One.\n\nTwo."), { all: ["One.", "Two."], long: false });
  assert.equal(wordsOf("x".repeat(201)).long, true);
  assert.deepEqual(wordsOf(null), { all: [], long: false });
});

test("a performer's shows, each once, at its next date", () => {
  const weekly = (days: number[], title: string, x: Partial<EventCard> = {}, id?: string) => days.map((d) => ev(d, 20, title, { series: { every: "week", ...(id && { id }) }, ...x }));
  const bill = (events: EventCard[]) => billOf(events.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))).map(({ e, dates }) => [e.title, e.startsAt, dates]);
  // By its id, even when one date was renamed
  assert.deepEqual(bill([...weekly([1, 8], "Stand-up", {}, "s"), ...weekly([15], "Stand-up, the finale", {}, "s")]), [["Stand-up", at(1, 20), 3]]);
  // An API that doesn't send it: the same words on another weekday, or by another host, are another show
  assert.deepEqual(bill([...weekly([1, 8], "Open mic"), ...weekly([5, 12], "open mic")]).map((x) => x[2]), [2, 2]);
  assert.deepEqual(bill([...weekly([1], "Open mic"), ...weekly([8], "Open mic", { host: { id: "other", name: "Other" } as EventCard["host"] })]).map((x) => x[2]), [1, 1]);
  // A monthly one on the 31st is on the 28th in February: one show, and no one day of the month to name
  const monthly = (day: number) => ev(day, 21, "Late Laughs", { series: { every: "month" } });
  assert.deepEqual(bill([monthly(31), monthly(59)]), [["Late Laughs", at(31, 21), 1]]);
  assert.deepEqual(bill([monthly(5), monthly(36)]), [["Late Laughs", at(5, 21), 2]]);
  // A date moved to another weekday is still of its show, and doesn't make it every one of that day
  assert.deepEqual(bill([...weekly([2], "Stand-up", {}, "s"), ...weekly([8, 15], "Stand-up", {}, "s")]), [["Stand-up", at(2, 20), 1]]);
  // Two nights that only share a name are two
  assert.equal(bill([ev(1, 20, "Jam"), ev(8, 20, "Jam")]).length, 2);
});

test("a row leaves out what the one above has just said, and says Every Friday only when they're on two of them", () => {
  const FRI = { series: { every: "week" as const, id: "s" } };
  const lines = (...events: EventCard[]) => rowsOf(billOf(events), NOW, false).map((r) => r.line);
  assert.deepEqual(lines(ev(0, 21, "Late Laughs"), ev(1, 20, "Stand-up", FRI), ev(8, 20, "Stand-up", FRI), ev(9, 21, "Tiny Room", { place: ATTIC }), ev(10, 19, "Crowd Work")), [
    "9 PM, The Courtyard, Jubilee Hills. With Punchline Collective",
    "8 PM, The Courtyard. Every Friday",
    "9 PM, The Attic, Banjara Hills",
    "7 PM, The Courtyard, Jubilee Hills",
  ]);
  assert.deepEqual(lines(ev(1, 20, "Stand-up", FRI)), ["8 PM, The Courtyard, Jubilee Hills. With Punchline Collective"]);
  assert.deepEqual(lines(ev(0, 16, "Late Laughs", { endsAt: at(0, 23) }))[0], "Till 11 PM, The Courtyard, Jubilee Hills. With Punchline Collective");
});
