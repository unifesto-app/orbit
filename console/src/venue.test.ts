import type { CounterStation, SlotClaim, StationRow, VenueDay, VenueEventAsk, VenueSettings, Week } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askLine, bars, booked, closeHours, closesWord, cutoffOptions, editOf, find, freeNow, hoursLine, isToday, kindBody, kindDraft, kindLine, nextUp, noShow, nudge, openLine, putBody, spanWords, stateOf,
  tillClosing, weekBody, weekDraft, what,
} from "./venue.ts";

const MIN = 60_000;
// India time, as an instant: "2026-12-11T18:00" → 6 PM on 11 Dec in India.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-11T18:20");

const station = (o: Partial<CounterStation>): CounterStation => ({
  id: "p", name: "5-a-side football", unit: "pitch", tile: "sports", count: 2, whole: true, step: 60, archived: false, charges: true, ...o,
});
const claim = (o: Partial<SlotClaim>): SlotClaim => ({
  id: "c1", stationId: "p", kind: "booking", status: "paid", count: 1, start: iso("2026-12-11T18:00"), end: iso("2026-12-11T19:00"), who: "Rahul Verma",
  why: null, admitted: 0, checkedInAt: null, checkedInBy: null, releasedAt: null, holdEndsAt: null, ...o,
});
const opening = (opens = "2026-12-11T06:00", closes = "2026-12-12T00:00"): VenueDay["opening"] => ({
  day: iso("2026-12-11T00:00"), opens: iso(opens), closes: iso(closes), state: "open",
});
// The API's free list: every 30 minutes from opening, by station.
const freeList = (o: VenueDay["opening"], f: (at: number) => number) => {
  const out = [];
  for (let t = Date.parse(o.opens); t < Date.parse(o.closes); t += 30 * MIN) out.push({ at: new Date(t).toISOString(), free: f(t) });
  return out;
};
const day = (stations: CounterStation[], claims: SlotClaim[], free: Record<string, (at: number) => number> = {}): VenueDay => {
  const o = opening();
  return { opening: o, logsWalkIns: false, stations, claims, free: Object.fromEntries(stations.map((s) => [s.id, freeList(o, free[s.id] ?? (() => s.count))])) };
};
const col = (b: ReturnType<typeof bars>[number], at: string) => b.columns.find((c) => c.at === iso(at))!;

test("bars: sports hourly, gaming half-hourly; free is the API's; a hold counts as booked", () => {
  const pc = station({ id: "g", name: "Gaming PC", unit: "PC", tile: "gaming", count: 4, whole: false, step: 30 });
  const hold = claim({ id: "h", stationId: "g", status: "held", count: 2, holdEndsAt: new Date(NOW + 5 * MIN).toISOString() });
  const [p, g] = bars(day([station({}), pc], [claim({}), hold], { p: () => 1, g: () => 2 }), NOW);
  assert.equal(p.columns.length, 18);
  assert.equal(g.columns.length, 36);
  const now = col(p, "2026-12-11T18:00");
  assert.equal(now.now, true);
  assert.deepEqual(now.n, { booked: 1, walkin: 0, block: 0, free: 1 });
  assert.deepEqual(now.cells.map((c) => c.kind), ["booked", "free"]);
  assert.deepEqual(p.now, now.n);
  assert.deepEqual(col(g, "2026-12-11T18:00").n, { booked: 2, walkin: 0, block: 0, free: 2 });
  assert.equal(col(p, "2026-12-11T17:00").past, true);
  assert.equal(col(p, "2026-12-11T19:00").past, false);
  assert.deepEqual(p.ticks.slice(0, 3).map((t) => t.label), ["6 AM", "9 AM", "12 PM"]);
  assert.ok(p.nowLeft! > 60 && p.nowLeft! < 70);
});

test("bars: released and refunded take nothing; a lapsed hold neither; a freed walk-in stops at its end", () => {
  const claims = [
    claim({ id: "r", status: "released" }),
    claim({ id: "f", status: "refunded" }),
    claim({ id: "l", status: "held", holdEndsAt: new Date(NOW - MIN).toISOString() }),
    claim({ id: "w", kind: "walkin", status: "freed", start: iso("2026-12-11T17:00"), end: iso("2026-12-11T18:10"), who: null }),
  ];
  const [p] = bars(day([station({})], claims), NOW);
  assert.deepEqual(col(p, "2026-12-11T18:00").n, { booked: 0, walkin: 0, block: 0, free: 2 });
  assert.equal(col(p, "2026-12-11T17:00").n.walkin, 1);
});

test("bars: more than 16 splits each column by share; closed, no now", () => {
  const big = station({ id: "b", name: "Lanes", unit: "lane", count: 20 });
  const [b] = bars(day([big], [claim({ stationId: "b", count: 5 }), claim({ id: "k", stationId: "b", kind: "block", count: 3, why: "Maintenance" })], { b: () => 12 }), NOW);
  assert.deepEqual(col(b, "2026-12-11T18:00").cells, [
    { kind: "booked", flex: 5 },
    { kind: "block", flex: 3 },
    { kind: "free", flex: 12 },
  ]);
  const [shut] = bars(day([station({})], []), ist("2026-12-11T05:00"));
  assert.equal(shut.now, null);
  assert.equal(shut.nowLeft, null);
});

test("freeNow: free of how many, one of a kind, shut", () => {
  const n = (free: number) => ({ booked: 0, walkin: 0, block: 0, free });
  assert.equal(freeNow(station({}), n(1)), "1 of 2 pitches free now");
  assert.equal(freeNow(station({ count: 1, unit: "box" }), n(0)), "In use now");
  assert.equal(freeNow(station({ count: 1, unit: "box" }), n(1)), "Free now");
  assert.equal(freeNow(station({}), null), "2 pitches");
});

test("stateOf: from check-in opening to released", () => {
  const c = claim({ start: iso("2026-12-11T19:00"), end: iso("2026-12-11T20:00") });
  assert.deepEqual(stateOf(c, ist("2026-12-11T18:20")), { word: "Check-in opens 6:45 PM", dot: "soon", check: false, release: false });
  assert.deepEqual(stateOf(c, ist("2026-12-11T18:45")), { word: "Check-in open", dot: "soon", check: true, release: false });
  assert.deepEqual(stateOf(c, ist("2026-12-11T19:10")), { word: "Late, 10 minutes", dot: "late", check: true, release: false });
  assert.deepEqual(stateOf(c, ist("2026-12-11T19:15")), { word: "Late, 15 minutes", dot: "late", check: true, release: true });
  const inAt = claim({ status: "checked_in", admitted: 1, checkedInAt: iso("2026-12-11T17:55") });
  assert.equal(stateOf(inAt, NOW)!.word, "Checked in 5:55 PM");
  assert.equal(stateOf(inAt, NOW)!.check, false);
  const part = claim({ status: "checked_in", count: 4, admitted: 2, checkedInAt: iso("2026-12-11T17:55") });
  assert.deepEqual(stateOf(part, NOW), { word: "2 of 4 in", dot: "in", check: true, release: false });
  assert.deepEqual(stateOf(claim({ status: "released" }), NOW), { word: "Released", dot: "gone", check: false, release: false });
  const hold = claim({ status: "held", holdEndsAt: new Date(NOW + 7 * MIN).toISOString() });
  assert.equal(stateOf(hold, NOW)!.word, "Paying, 7 min left");
  assert.equal(stateOf(hold, NOW, false)!.word, "Holding, 7 min left");
  assert.equal(stateOf(claim({ status: "held", holdEndsAt: new Date(NOW - MIN).toISOString() }), NOW), null);
});

test("nextUp: two hours ahead, ended ones out, checked-in and released in, live holds in; find by part of a name", () => {
  const claims = [
    claim({ id: "a", start: iso("2026-12-11T17:00"), end: iso("2026-12-11T18:00") }), // ended
    claim({ id: "b", status: "checked_in", admitted: 1, start: iso("2026-12-11T18:00"), end: iso("2026-12-11T20:00"), who: "Ananya Iyer" }),
    claim({ id: "c", status: "released" }),
    claim({ id: "d", start: iso("2026-12-11T20:00"), end: iso("2026-12-11T21:00"), who: "Neha Gupta" }),
    claim({ id: "e", start: iso("2026-12-11T20:30"), end: iso("2026-12-11T21:30"), who: "Omar Khan" }), // past two hours
    claim({ id: "f", status: "held", start: iso("2026-12-11T22:00"), end: iso("2026-12-11T23:00"), holdEndsAt: new Date(NOW + MIN).toISOString() }),
    claim({ id: "w", kind: "walkin", status: "checked_in", who: null }),
  ];
  assert.deepEqual(nextUp(claims, NOW).map((c) => c.id), ["b", "c", "d", "f"]);
  assert.deepEqual(find(claims, "  OMAR ", NOW).map((c) => c.id), ["e"]);
  assert.deepEqual(find(claims, "an", NOW).map((c) => c.id), ["b", "e"]);
  assert.deepEqual(find(claims, " ", NOW), []);
});

test("another day: its hours, all its bookings, and which day is today", () => {
  assert.equal(hoursLine(opening()), "Open 6 AM to midnight");
  assert.equal(hoursLine(opening("2026-12-11T00:00", "2026-12-11T00:00")), "Closed");
  assert.equal(isToday(opening(), NOW), true);
  assert.equal(isToday(opening(), ist("2026-12-12T09:00")), false);
  assert.equal(isToday(opening("2026-12-11T18:00", "2026-12-12T02:00"), ist("2026-12-12T01:00")), true); // still on last night's
  const all = [claim({ id: "b", start: iso("2026-12-11T20:00") }), claim({ id: "a" }), claim({ id: "r", status: "refunded" }), claim({ id: "w", kind: "walkin" }), claim({ id: "h", status: "held" })];
  assert.deepEqual(booked(all, NOW).map((c) => c.id), ["a", "b"]);
});

test("noShow and its words", () => {
  const c = claim({ start: iso("2026-12-11T18:00") });
  assert.equal(noShow([c], ist("2026-12-11T18:14"), true, new Set()), undefined);
  assert.equal(noShow([c], ist("2026-12-11T18:15"), true, new Set()), c);
  assert.equal(noShow([c], ist("2026-12-11T18:15"), false, new Set()), undefined);
  assert.equal(noShow([c], ist("2026-12-11T18:15"), true, new Set(["c1"])), undefined);
  assert.deepEqual(nudge(c, station({}), ist("2026-12-11T18:15")), {
    title: "Rahul hasn't come",
    line: "Rahul Verma booked a pitch from 6 PM, 15 minutes ago. Release it and it's free again; Rahul is told, with no refund.",
  });
  assert.equal(what(station({}), 1), "5-a-side football");
  assert.equal(what(station({ unit: "PC", whole: false }), 2), "2 PCs");
});

test("openLine: open, before, after, closed, a close past midnight", () => {
  assert.equal(openLine(opening(), NOW), "Fri 11 Dec · open 6 AM to midnight");
  assert.equal(openLine(opening(), ist("2026-12-11T05:00")), "Fri 11 Dec · opens 6 AM");
  assert.equal(openLine(opening("2026-12-11T06:00", "2026-12-11T22:00"), ist("2026-12-11T23:00")), "Fri 11 Dec · closed at 10 PM");
  assert.equal(openLine(opening("2026-12-11T00:00", "2026-12-11T00:00"), NOW), "Fri 11 Dec · Closed today");
  assert.equal(openLine(opening("2026-12-11T18:00", "2026-12-12T02:00"), NOW), "Fri 11 Dec · open 6 PM to 2 AM");
  assert.equal(spanWords(iso("2026-12-11T18:00"), iso("2026-12-11T20:00")), "6 to 8 PM");
  assert.equal(spanWords(iso("2026-12-11T11:00"), iso("2026-12-11T13:30")), "11 AM to 1:30 PM");
  assert.equal(spanWords(iso("2026-12-11T22:00"), iso("2026-12-12T00:00")), "10 PM to midnight");
  assert.equal(tillClosing(60, iso("2026-12-12T00:00"), NOW), 6);
  assert.equal(tillClosing(60, iso("2026-12-12T00:00"), ist("2026-12-11T06:10")), null);
});

const WEEK: Week = [[6, 24], [6, 24], [6, 24], [6, 24], [6, 24], [6, 26], [5, 26]];
const row = (o: Partial<StationRow>): StationRow => ({
  ...station({}), pricePaise: 120_000, coopPaise: null, offPeak: null, games: null, ...o,
});

test("kindBody: rupees to paise, off-peak rules, each check its line", () => {
  const d = { ...kindDraft(undefined, WEEK), name: "5-a-side football", unit: "pitch", count: "2", price: "1,200" };
  assert.deepEqual(kindBody(d, WEEK), { body: { tile: "sports", name: "5-a-side football", unit: "pitch", count: 2, pricePaise: 120_000, offPeak: null } });
  const off = kindBody({ ...d, off: "900", from: 6, to: 16, weekdays: true }, WEEK);
  assert.deepEqual("body" in off && off.body.offPeak, { from: 6, to: 16, weekdays: true, pricePaise: 90_000 });
  assert.deepEqual(kindBody({ ...d, off: "1200" }, WEEK), { why: "Off-peak is cheaper than the price an hour." });
  assert.deepEqual(kindBody({ ...d, off: "900", from: 4, to: 8 }, WEEK), { why: "Off-peak hours sit inside your opening, before midnight." });
  assert.deepEqual(kindBody({ ...d, off: "9x" }, WEEK), { why: "The off-peak price in rupees." });
  assert.deepEqual(kindBody({ ...d, name: " " }, WEEK), { why: "Give it a name." });
  assert.deepEqual(kindBody({ ...d, unit: "" }, WEEK), { why: "Say what one is called, like PC or pitch." });
  assert.deepEqual(kindBody({ ...d, price: "" }, WEEK), { why: "Its price an hour, in rupees." });
  assert.deepEqual(kindBody({ ...d, price: "0" }, WEEK), { why: "Its price an hour, in rupees." });
  // A pitch sends no co-op or games, whatever the form holds.
  const pitch = kindBody({ ...d, coop: "300", games: "FIFA" }, WEEK);
  assert.ok("body" in pitch && !("coopPaise" in pitch.body) && !("games" in pitch.body));
  const pc = kindBody({ ...d, tile: "gaming", unit: "PC", coop: "250.50", games: " Valorant " }, WEEK);
  assert.ok("body" in pc && pc.body.coopPaise === 25_050 && pc.body.games === "Valorant");
});

test("kindBody: an edit sends only what changed, never the unit", () => {
  const was = row({ offPeak: { from: 6, to: 16, weekdays: true, pricePaise: 90_000 } });
  const d = kindDraft(was, WEEK);
  assert.equal(d.price, "1200");
  assert.deepEqual(kindBody({ ...d, unit: "court", price: "1500" }, WEEK, was), { body: { pricePaise: 150_000 } });
  assert.deepEqual(kindBody({ ...d, off: "" }, WEEK, was), { body: { offPeak: null } });
  assert.deepEqual(kindBody(d, WEEK, was), { body: {} });
  assert.equal(kindLine(was), "2 pitches · ₹1,200 an hour · ₹900 on weekdays, 6 AM to 4 PM");
});

test("weekBody: Monday-first rows to the Sunday-first week; Closed is null; 2 AM next day is 26", () => {
  const rows = weekDraft(WEEK);
  assert.deepEqual(rows.map((r) => r.d), [1, 2, 3, 4, 5, 6, 0]);
  assert.deepEqual(weekBody(rows), { week: WEEK });
  const edited = rows.map((r) => (r.d === 1 ? { ...r, closed: true } : r.d === 0 ? { ...r, close: 26 } : r));
  const out = weekBody(edited);
  assert.ok("week" in out && out.week[1] === null && out.week[0]![1] === 26);
  assert.equal(closesWord(26), "2 AM next day");
  assert.equal(closesWord(24), "midnight");
  assert.deepEqual(closeHours(6).at(-1), 30);
  assert.deepEqual(closeHours(20).at(-1), 30);
  // A late close running into the next day's opening: the contract's line.
  const clash = rows.map((r) => (r.d === 5 ? { ...r, close: 30 } : r));
  assert.deepEqual(weekBody(clash), { why: "A day's late close runs into the next day's opening." });
});

const FRESH: VenueSettings = {
  hostId: "v", address: "Plot 4, Gachibowli", area: "Gachibowli", lat: 17.44, lng: 78.35, placeId: "ChIJ", deskPhone: "040 2345 6789", week: WEEK,
  cutoffMinutes: 240, logsWalkIns: true, stations: [],
};

test("putBody: hours keep the cut-off, walk-ins and place; the cut-off keeps the week", () => {
  const w: Week = [null, [6, 24], [6, 24], [6, 24], [6, 24], [6, 24], [6, 24]];
  const a = putBody(FRESH, { week: w });
  assert.deepEqual(a, { address: "Plot 4, Gachibowli", area: "Gachibowli", lat: 17.44, lng: 78.35, placeId: "ChIJ", deskPhone: "040 2345 6789", week: w, cutoffMinutes: 240, logsWalkIns: true });
  const b = putBody(FRESH, { cutoffMinutes: 60, logsWalkIns: false });
  assert.deepEqual(b.week, WEEK);
  assert.equal(b.cutoffMinutes, 60);
  assert.equal(b.placeId, "ChIJ");
});

test("cutoffOptions: the stored one is picked, or added", () => {
  const two = cutoffOptions(120);
  assert.equal(two.length, 5);
  assert.equal(two.find((o) => o.value === 120)!.label, "Up to 2 hours before");
  assert.equal(two[0]!.label, "Up to 1 hour before");
  const three = cutoffOptions(180);
  assert.equal(three.length, 6);
  assert.equal(three.find((o) => o.value === 180)!.label, "Up to 3 hours before");
  assert.equal(cutoffOptions(90)[1]!.label, "Up to 90 minutes before");
});

test("askLine: the day, the hours with one AM or PM, the units; held, by its host", () => {
  const a: VenueEventAsk = {
    id: "a1", units: [{ id: "p:1", name: "Pitch 1" }, { id: "p:2", name: "Pitch 2" }], startsAt: iso("2026-12-20T06:00"), endsAt: iso("2026-12-20T08:00"),
    note: null, status: "asked", askedAt: iso("2026-12-10T10:00"), answeredAt: null,
    event: { id: "e1", title: "Sunday Run Club", status: "published", hostId: "h1", hostName: "Gachibowli Runners" },
  };
  assert.deepEqual(askLine(a), { title: "Gachibowli Runners asked to hold Sunday Run Club here", line: "Sun 20 Dec, 6 to 8 AM · Pitch 1, Pitch 2" });
  const held = { ...a, status: "held" as const, startsAt: iso("2026-12-19T16:00"), endsAt: iso("2026-12-19T22:00"), event: { ...a.event, title: "Weekend League", hostName: "Goal Diggers FC" } };
  assert.deepEqual(askLine(held), { title: "Weekend League", line: "Sat 19 Dec, 4 to 10 PM · by Goal Diggers FC" });
});

test("kindBody: an edit of name and count; a gaming edit clearing co-op and games; count bounds; the most a price can be", () => {
  const was = row({});
  const d = kindDraft(was, WEEK);
  assert.deepEqual(kindBody({ ...d, name: "Turf", count: "3" }, WEEK, was), { body: { name: "Turf", count: 3 } });
  const pc = row({ id: "g", name: "Gaming PC", unit: "PC", tile: "gaming", whole: false, step: 30, count: 12, pricePaise: 16_200, coopPaise: 25_000, games: "Valorant" });
  assert.deepEqual(kindBody({ ...kindDraft(pc, WEEK), coop: "", games: " " }, WEEK, pc), { body: { coopPaise: null, games: null } });
  assert.deepEqual(kindBody({ ...d, count: "0" }, WEEK, was), { why: "How many, 1 to 200." });
  assert.deepEqual(kindBody({ ...d, count: "201" }, WEEK, was), { why: "How many, 1 to 200." });
  assert.deepEqual(kindBody({ ...d, price: "100001" }, WEEK, was), { why: "The price an hour is ₹1,00,000 at most." });
  assert.ok("body" in kindBody({ ...d, price: "100000" }, WEEK, was));
  assert.deepEqual(kindBody({ ...kindDraft(pc, WEEK), coop: "100001" }, WEEK, pc), { why: "The co-op price is ₹1,00,000 at most." });
});

test("editOf: a week or the rules, nothing else", () => {
  assert.deepEqual(editOf({ week: WEEK }), { week: WEEK });
  assert.equal(editOf({ week: [[6, 24]] }), null);
  assert.equal(editOf({ week: [[24, 25], null, null, null, null, null, null] }), null);
  assert.deepEqual(editOf({ cutoffMinutes: 120, logsWalkIns: true }), { cutoffMinutes: 120, logsWalkIns: true });
  assert.equal(editOf({ cutoffMinutes: -1, logsWalkIns: true }), null);
  assert.equal(editOf({ cutoffMinutes: 1441, logsWalkIns: true }), null);
  assert.equal(editOf({ cutoffMinutes: 90.5, logsWalkIns: true }), null);
  assert.equal(editOf({ cutoffMinutes: 120, logsWalkIns: "yes" }), null);
  assert.equal(editOf(null), null);
});
