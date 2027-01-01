import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { BigEvent, EventCard, PublicSlots, TierCard } from "@orbit/contract";
import { byDay } from "./app/(home)/byday.ts";
import { bigOrder, dayWord, firstDay, lanes, mixedCities, openPass, passAction, passNote, placeLine, saturday, spread, stretchLabel, sunDay, week, whenShort } from "./app/(new)/_home/rules.ts";

// The new Home's rules (home-plan.md, S2).

const HOUR = 3_600_000;
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();

const tier = (x: Partial<TierCard> = {}): TierCard => ({ id: "t", name: "General", pricePaise: 99900, quantity: 100, left: 60, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, ...x });
const ev = (id: string, start: string, x: Partial<EventCard> = {}): EventCard => {
  const tiers = x.tiers ?? [tier()];
  return {
    id, slug: id, title: id, category: null, startsAt: iso(start), endsAt: new Date(ist(start) + 2 * HOUR).toISOString(), timezone: "Asia/Kolkata",
    publishedAt: iso("2026-11-01T10:00"), status: "published", visibility: "public", place: null, online: true, poster: null, wide: null, wideEdge: null, tone: null,
    pricePaise: tiers.length ? Math.min(...tiers.map((t) => t.pricePaise)) : null, tiers, host: { id: "h", slug: "h", name: "H", kind: "other", city: null, verified: false, logo: null },
    distanceKm: null, inRoom: false, ...x,
  };
};

// Friday 1 January 2027, 6 PM in India
const now = ist("2027-01-01T18:00");

test("dayWord turns at 5 PM India time", () => {
  assert.equal(dayWord(ist("2027-01-01T16:59")), "today");
  assert.equal(dayWord(ist("2027-01-01T17:00")), "tonight");
  assert.equal(dayWord(ist("2027-01-01T00:00")), "today");
  assert.equal(dayWord(ist("2027-01-01T23:59")), "tonight");
});

test("week: seven India days, each event on its start day, one still running on today", () => {
  const days = week([ev("fest", "2026-12-31T10:00", { endsAt: iso("2027-01-03T22:00") }), ev("late", "2027-01-01T23:59"), ev("midnight", "2027-01-02T00:00"), ev("sun", "2027-01-03T10:00")], 4, now);
  assert.deepEqual(days.map((d) => d.label), ["tonight", "tomorrow", "Sun 3", "Mon 4", "Tue 5", "Wed 6", "Thu 7"]);
  assert.deepEqual(days.map((d) => d.long), ["tonight", "tomorrow", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]);
  assert.equal(days[1]!.weekday, "Saturday");
  assert.equal(days[1]!.date, "2027-01-02");
  assert.deepEqual(days.slice(0, 3).map((d) => d.events.map((e) => e.id)), [["fest", "late"], ["midnight"], ["sun"]]);
  assert.deepEqual(days.map((d) => d.count), [2, 1, 1, 0, 0, 0, 0]);
  assert.equal(week([], 0, ist("2027-01-01T09:00"))[0]!.label, "today");
});

test("week keeps every event of a day; today's Home still takes 3", () => {
  const many = Array.from({ length: 8 }, (_, i) => ev(`e${i}`, `2027-01-01T${19 + (i % 4)}:00`));
  assert.equal(week(many, 8, now)[0]!.count, 8);
  assert.equal(byDay(many, now)[0]!.events.length, 3);
});

test("week: past the read's cap, the last day reached and later have no count", () => {
  const read = [ev("a", "2027-01-01T20:00"), ev("b", "2027-01-02T10:00"), ev("c", "2027-01-03T10:00")];
  assert.deepEqual(week(read, 60, now).map((d) => d.count), [1, 1, null, null, null, null, null]);
  // The 50 reach past the seventh day: all seven are whole
  assert.deepEqual(week([...read, ev("far", "2027-01-08T10:00")], 60, now).map((d) => d.count), [1, 1, 1, 0, 0, 0, 0]);
});

test("week: an older API sends no total, and only a full 50 is taken as cut", () => {
  const fifty = [...Array.from({ length: 49 }, (_, i) => ev(`e${i}`, "2027-01-01T20:00")), ev("last", "2027-01-02T10:00")];
  assert.deepEqual(week(fifty, undefined, now).map((d) => d.count), [49, null, null, null, null, null, null]);
  assert.deepEqual(week(fifty.slice(1), undefined, now).map((d) => d.count), [48, 1, 0, 0, 0, 0, 0]);
});

test("firstDay: the first with anything, else today", () => {
  assert.equal(firstDay(week([ev("a", "2027-01-03T10:00")], 1, now)), 2);
  assert.equal(firstDay(week([ev("a", "2027-01-01T20:00")], 1, now)), 0);
  assert.equal(firstDay(week([], 0, now)), 0);
});

const T = "2027-01-01T21:00";
const plain = ev("open", T);
const few = ev("few", T, { tiers: [tier({ quantity: 12, left: 4 })] });
const free = ev("free", T, { tiers: [tier({ pricePaise: 0 })] });
const soldOut = ev("sold", T, { tiers: [tier({ left: 0 })] });
const waitlist = ev("wait", T, { tiers: [tier({ left: 0 })], waitlist: true });
const opens = ev("opens", "2027-01-09T21:00", { tiers: [tier({ salesStartAt: iso("2027-01-02T10:00") })] });
const closed = ev("closed", T, { tiers: [tier({ salesEndAt: iso("2027-01-01T12:00") })] });
const onNow = ev("on", "2027-01-01T17:00");
const cancelled = ev("off", T, { status: "cancelled" });

test("passNote and passAction, a status at a time", () => {
  const book = (slug: string, label = "Book ₹999") => ({ label, href: `/event/${slug}/book` });
  const cases: [EventCard, string | null, ReturnType<typeof passAction>][] = [
    [plain, null, book("open")],
    [few, "4 left", book("few")],
    [free, null, book("free", "Register")],
    [ev("filling", T, { tiers: [tier({ left: 30 })] }), "Filling fast", book("filling")],
    [ev("new", T, { publishedAt: iso("2026-12-31T10:00") }), "Just announced", book("new")],
    [soldOut, "Sold out", null],
    [waitlist, "Sold out", { label: "Join waitlist", href: "/event/wait" }],
    [opens, "Opens Sat 2 Jan", null],
    [closed, "Booking closed", null],
    [onNow, "On now", book("on")],
    [cancelled, "Cancelled", null],
    [ev("over", "2027-01-01T10:00"), null, null],
    [ev("none", T, { tiers: [] }), null, null],
  ];
  for (const [e, note, action] of cases) {
    assert.equal(passNote(e, now), note, e.id);
    assert.deepEqual(passAction(e, now), action, e.id);
  }
});

test("openPass: the second, else the first that books, else the first", () => {
  assert.equal(openPass([plain, few, free], now), 1);
  assert.equal(openPass([soldOut, waitlist, closed, free], now), 3);
  assert.equal(openPass([plain, soldOut], now), 0);
  assert.equal(openPass([soldOut, waitlist, closed], now), 0);
  assert.equal(openPass([plain], now), 0);
  assert.equal(openPass([], now), 0);
});

const place = (venue: string, area: string, city = "Hyderabad") => ({ venue, area, city, address: "", lat: null, lng: null });
const at = (id: string, p: EventCard["place"]) => ev(id, T, { place: p, online: !p });

test("placeLine: the area in one city, the city once there are two", () => {
  const clay = at("a", place("Clay Corner Studio", "Banjara Hills"));
  const online = at("b", null);
  const pune = at("c", place("The Box", "Baner", "Pune"));
  assert.equal(mixedCities([clay, online, clay]), false);
  assert.equal(mixedCities([clay, pune]), true);
  assert.deepEqual(placeLine(clay, false), { venue: "Clay Corner Studio", second: { text: "Banjara Hills", kind: "area" } });
  assert.deepEqual(placeLine(clay, true), { venue: "Clay Corner Studio", second: { text: "Hyderabad", kind: "city" } });
  assert.equal(placeLine(online, true), "Online");
  assert.deepEqual(placeLine(at("d", place("Durgam Cheruvu", "Durgam Cheruvu")), false), { venue: "Durgam Cheruvu", second: null });
});

test("sunDay: the coming Saturday, Sunday on a Saturday", () => {
  assert.equal(sunDay(now), "2027-01-02"); // Friday
  assert.equal(sunDay(ist("2027-01-02T00:00")), "2027-01-03"); // Saturday
  assert.equal(sunDay(ist("2027-01-03T23:59")), "2027-01-09"); // Sunday
  assert.equal(sunDay(ist("2027-01-04T09:00")), "2027-01-09"); // Monday
});

test("spread: by time, evenly, the first and last kept", () => {
  const day = [9, 0, 5, 3, 7, 1, 8, 2, 6, 4].map((h) => ev(`${h}`, `2027-01-02T${10 + h}:00`));
  assert.deepEqual(spread(day).map((e) => e.id), ["0", "2", "5", "7", "9"]);
  assert.deepEqual(spread(day.slice(0, 3)).map((e) => e.id), ["0", "5", "9"]);
  assert.equal(spread(day.slice(0, 5)).length, 5);
});

test("saturday: three to five bands, the count the whole day's; under three, none", () => {
  const sat = (n: number) => week(Array.from({ length: n }, (_, i) => ev(`${i}`, `2027-01-02T${10 + i}:00`)), n, now);
  assert.equal(saturday(sat(2), now), null);
  assert.equal(saturday(sat(3), now)!.events.length, 3);
  const full = saturday(sat(9), now)!;
  assert.deepEqual([full.date, full.weekday, full.count, full.events.map((e) => e.id)], ["2027-01-02", "Saturday", 9, ["0", "2", "4", "6", "8"]]);
  assert.equal(saturday([], now), null);
});

type Station = PublicSlots["stations"][number];
const station = (id: string, step: 30 | 60, free: string[], x: Partial<Station> = {}): Station => ({
  id, name: id, unit: id, tile: "sports", count: 1, whole: true, step, archived: false, charges: true, pricePaise: 120000, coopPaise: null, offPeak: null, games: null,
  free: free.map((hm) => ({ at: iso(`2027-01-01T${hm}`), free: 1 })), ...x,
});
const slots = (...stations: Station[]): PublicSlots => ({ day: "2027-01-01", opening: null, stations });
const morning = ist("2027-01-01T09:00");
const span = (from: string, to: string, st = "a", pricePaise = 120000, vary = false) => ({ from: iso(`2027-01-01T${from}`), to: to === "24:00" ? iso("2027-01-02T00:00") : iso(`2027-01-01T${to}`), station: st, pricePaise, vary });

test("lanes: hours from 5 PM run together, to midnight", () => {
  assert.deepEqual(lanes(slots(station("a", 60, ["16:00", "17:00", "18:00", "22:00", "23:00"])), morning), [span("17:00", "19:00"), span("22:00", "24:00")]);
  assert.deepEqual(lanes(slots(station("a", 60, [])), morning), []);
});

test("lanes: half-hour steps need both halves", () => {
  assert.deepEqual(lanes(slots(station("a", 30, ["17:30", "18:00", "18:30", "20:00", "23:00", "23:30"])), morning), [span("17:30", "19:00"), span("23:00", "24:00")]);
});

test("lanes: hours already started or full are gone", () => {
  const s = station("a", 60, ["17:00", "18:00", "19:00", "20:00"]);
  s.free[2]!.free = 0;
  assert.deepEqual(lanes(slots(s), ist("2027-01-01T18:00")), [span("20:00", "21:00")]);
});

test("lanes: stations run together, at the lowest price, from the first's station", () => {
  const a = station("a", 60, ["19:00"]);
  const b = station("b", 60, ["20:00", "21:00"], { pricePaise: 90000 });
  assert.deepEqual(lanes(slots(a, b), morning), [span("19:00", "22:00", "a", 90000, true)]);
  // Off-peak inside one station's evening
  const off = station("a", 60, ["17:00", "18:00"], { offPeak: { from: 10, to: 18, weekdays: false, pricePaise: 90000 } });
  assert.deepEqual(lanes(slots(off), morning), [span("17:00", "19:00", "a", 90000, true)]);
});

test("stretchLabel", () => {
  const label = (from: string, to: string, phone?: boolean) => stretchLabel(iso(`2027-01-01T${from}`), to === "24:00" ? iso("2027-01-02T00:00") : iso(`2027-01-01T${to}`), phone);
  assert.equal(label("19:00", "21:00"), "7 to 9 PM");
  assert.equal(label("22:00", "24:00"), "10 PM to 12 AM");
  assert.equal(label("18:00", "19:00"), "6 PM");
  assert.equal(label("17:30", "19:00"), "5:30 to 7 PM");
  assert.equal(label("22:00", "24:00", true), "From 10 PM");
  assert.equal(label("21:00", "23:00", true), "9 to 11 PM");
  assert.equal(label("23:00", "24:00", true), "11 PM");
});

test("bigOrder: the three most taken, in date order", () => {
  const big = (id: string, day: number, taken: number): BigEvent => ({ ...ev(id, `2027-01-${day}T10:00`), taken });
  assert.deepEqual(bigOrder([big("a", 30, 900), big("b", 16, 300), big("c", 23, 1500), big("d", 10, 20)]).map((e) => e.id), ["b", "c", "a"]);
});

test("whenShort", () => {
  const short = (s: string, t = now) => whenShort(iso(s), t);
  assert.equal(short("2027-01-01T22:00"), "Tonight 10 PM");
  assert.equal(short("2027-01-01T22:00", morning), "Today 10 PM");
  assert.equal(short("2027-01-01T23:59"), "Tonight 11:59 PM");
  assert.equal(short("2027-01-02T00:00"), "Tomorrow 12 AM");
  assert.equal(short("2027-01-02T20:00"), "Tomorrow 8 PM");
  assert.equal(short("2027-01-03T21:00"), "Sun 9 PM");
  assert.equal(short("2027-01-07T21:00"), "Thu 9 PM");
  assert.equal(short("2027-01-08T21:00"), "Fri 8 Jan");
  assert.equal(short("2027-01-01T18:00"), "On now");
});

test("nothing in the new pages sorts by price", () => {
  const root = fileURLToPath(new URL("./app/(new)", import.meta.url));
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 0);
  for (const f of files) {
    for (const line of readFileSync(join(root, f), "utf8").split("\n")) assert.ok(!(line.includes("sort(") && /price/i.test(line)), `${f}: ${line.trim()}`);
  }
});
