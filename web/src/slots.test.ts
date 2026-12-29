import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlaceCard, PublicSlots, StationRow } from "@orbit/contract";
import { pickedStart, pickOf, startHref } from "./app/(home)/h/[slug]/venue.ts";
import { fromPrice, indiaDate, nextDay, nextFree, rotate, startsFor, venueRow } from "./app/(home)/slots.ts";

// Play by the hour on the new Home (plan F48 W5): which venues, which starts, what price.

const DAY = 86_400_000;
const noonIST = Date.parse("2026-12-10T12:00:00+05:30");

test("rotate takes 6 a day, wrapping, and the whole list when short", () => {
  assert.deepEqual(rotate([1, 2, 3], noonIST), [1, 2, 3]);
  const list = Array.from({ length: 10 }, (_, i) => i);
  const a = rotate(list, noonIST);
  const b = rotate(list, noonIST + DAY);
  assert.equal(a.length, 6);
  assert.notDeepEqual(a, b);
  for (const r of [a, b]) for (let i = 1; i < 6; i++) assert.equal(r[i], (r[i - 1]! + 1) % 10); // consecutive, wrapping
  // The India day: 11:59 pm and 12:01 am IST are different days.
  assert.notDeepEqual(rotate(list, Date.parse("2026-12-10T23:59:00+05:30")), rotate(list, Date.parse("2026-12-11T00:01:00+05:30")));
});

const at = (hm: string) => new Date(Date.parse(`2026-12-10T${hm}:00+05:30`)).toISOString();
const station = (step: 30 | 60, free: [string, number][], extra: Partial<StationRow> = {}) =>
  ({
    id: "s", name: "PS5", unit: "PS5", tile: "gaming", count: 2, whole: false, step, archived: false, charges: true,
    pricePaise: 10000, coopPaise: null, offPeak: null, games: null,
    free: free.map(([hm, n]) => ({ at: at(hm), free: n })), ...extra,
  }) as PublicSlots["stations"][number];
const slots = (...stations: PublicSlots["stations"]): PublicSlots => ({ day: "2026-12-10", opening: null, stations });

const times = (starts?: { at: string }[]) => starts?.map((x) => x.at);

test("nextFree: step 60 starts, past ones dropped", () => {
  const s = slots(station(60, [["11:00", 1], ["13:00", 2], ["14:00", 1], ["15:00", 0]]));
  assert.deepEqual(times(nextFree(s, noonIST)), [at("13:00"), at("14:00")]);
});

test("nextFree: step 30 needs both half hours", () => {
  // 13:00 and 13:30 free → 13:00; 13:30 then 14:00 full → no; 14:30 is the last listed step → no.
  const s = slots(station(30, [["13:00", 1], ["13:30", 1], ["14:00", 0], ["14:30", 1]]));
  assert.deepEqual(times(nextFree(s, noonIST)), [at("13:00")]);
});

test("nextFree: de-dupes across stations, caps at 3, skips a full station", () => {
  const full = station(60, [["12:30", 0], ["13:00", 0]]);
  const a = station(60, [["13:00", 1], ["15:00", 1], ["17:00", 1]]);
  const b = station(60, [["13:00", 1], ["14:00", 1], ["16:00", 1]]);
  assert.deepEqual(times(nextFree(slots(full), noonIST)), []);
  assert.deepEqual(times(nextFree(slots(full, a, b), noonIST)), [at("13:00"), at("14:00"), at("15:00")]);
});

test("fromPrice: lowest of peak and off-peak, null with none", () => {
  const off = { from: 10, to: 16, weekdays: true, pricePaise: 6000 };
  assert.equal(fromPrice([station(60, []), station(60, [], { pricePaise: 8000, offPeak: off })]), 6000);
  assert.equal(fromPrice([station(60, [], { pricePaise: 0 })]), 0);
  assert.equal(fromPrice([]), null);
});

test("nextDay: month and year end", () => {
  assert.equal(nextDay("2026-12-10"), "2026-12-11");
  assert.equal(nextDay("2026-02-28"), "2026-03-01");
  assert.equal(nextDay("2026-12-31"), "2027-01-01");
});

test("nextFree: a full half hour inside the hour blocks that start", () => {
  const s = slots(station(30, [["13:00", 1], ["13:30", 0], ["14:00", 1], ["14:30", 1], ["15:00", 1]]));
  assert.deepEqual(times(nextFree(s, noonIST)), [at("14:00"), at("14:30")]);
});

test("startsFor: every step the booking covers must be listed, the fewest free across them", () => {
  const gaming = station(30, [["20:00", 3], ["20:30", 1], ["21:00", 4], ["21:30", 2]]);
  assert.deepEqual(startsFor(gaming, 1), [
    { at: Date.parse(at("20:00")), free: 1 },
    { at: Date.parse(at("20:30")), free: 1 },
    { at: Date.parse(at("21:00")), free: 2 },
  ]);
  assert.deepEqual(startsFor(gaming, 2), [{ at: Date.parse(at("20:00")), free: 1 }]);
  const pitch = station(60, [["20:00", 0], ["21:00", 1]]);
  assert.deepEqual(startsFor(pitch, 1).map((x) => x.free), [0, 1]); // a full start is still listed
  assert.deepEqual(startsFor(pitch, 3), []);
});

test("indiaDate: India's midnight, not UTC's", () => {
  assert.equal(indiaDate(Date.parse("2026-12-10T23:59:00+05:30")), "2026-12-10");
  assert.equal(indiaDate(Date.parse("2026-12-11T00:01:00+05:30")), "2026-12-11");
});

// venueRow, with the venue's reads faked: each query answers with its day's slots.
const place = { id: "v", slug: "respawn", name: "Respawn", kind: "venue", city: null, verified: false, logo: null, tile: "gaming", area: "Madhapur", stations: "PS5", banner: null, distanceKm: null } satisfies PlaceCard;
const on = (day: string, hm: string) => new Date(Date.parse(`${day}T${hm}:00+05:30`)).toISOString();
const dayOf = (day: string, hms: string[]): PublicSlots => ({
  day,
  opening: null,
  stations: [{ ...station(60, []), free: hms.map((hm) => ({ at: on(day, hm), free: 1 })) }],
});
const reads = (answers: Record<string, PublicSlots | Error>) => {
  const asked: string[] = [];
  const read = async (q: string) => {
    asked.push(q);
    const a = answers[q];
    if (!a || a instanceof Error) throw a ?? new Error(`unexpected ${q}`);
    return a;
  };
  return { asked, read };
};

test("venueRow: today's starts, one read, the row's words", async () => {
  const r = reads({ "": dayOf("2026-12-10", ["13:00", "14:00"]) });
  const row = await venueRow(place, r.read, noonIST);
  assert.deepEqual(r.asked, [""]);
  assert.deepEqual(row, {
    id: "v", slug: "respawn", name: "Respawn", banner: null, line: "PS5 · Madhapur", price: "From ₹100 an hour",
    starts: [{ at: on("2026-12-10", "13:00"), station: "s" }, { at: on("2026-12-10", "14:00"), station: "s" }], day: "2026-12-10", tomorrow: false,
  });
});

test("venueRow: nothing left today reads the next day, said Tomorrow", async () => {
  const late = Date.parse("2026-12-10T23:00:00+05:30");
  const r = reads({ "": dayOf("2026-12-10", []), "?day=2026-12-11": dayOf("2026-12-11", ["06:00"]) });
  const row = await venueRow(place, r.read, late);
  assert.deepEqual(r.asked, ["", "?day=2026-12-11"]);
  assert.equal(row?.tomorrow, true);
  assert.deepEqual(times(row?.starts), [on("2026-12-11", "06:00")]);
});

test("venueRow: past midnight in last night's opening, its next day is today, not Tomorrow", async () => {
  const halfPast = Date.parse("2026-12-11T00:30:00+05:30");
  const r = reads({ "": dayOf("2026-12-10", []), "?day=2026-12-11": dayOf("2026-12-11", ["10:00"]) });
  assert.equal((await venueRow(place, r.read, halfPast))?.tomorrow, false);
});

test("venueRow: null with no start either day; a failed read rejects", async () => {
  const none = reads({ "": dayOf("2026-12-10", []), "?day=2026-12-11": dayOf("2026-12-11", []) });
  assert.equal(await venueRow(place, none.read, noonIST), null);
  const broken = reads({ "": dayOf("2026-12-10", []), "?day=2026-12-11": new Error("down") });
  await assert.rejects(venueRow(place, broken.read, noonIST));
});

// Home's times open the venue with that start picked (WEB55).
const A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

test("nextFree: a start's station is the first that can take the whole hour", () => {
  const a = station(30, [["13:00", 1], ["13:30", 0], ["14:00", 1], ["14:30", 1]], { id: A });
  const b = station(60, [["13:00", 1], ["14:00", 1]], { id: B });
  assert.deepEqual(nextFree(slots(a, b), noonIST), [{ at: at("13:00"), station: B }, { at: at("14:00"), station: A }]);
});

test("startHref: there and back to the same start, past midnight and tomorrow too", async () => {
  const opening = (day: string, instants: string[]): PublicSlots => ({ day, opening: null, stations: [station(60, [], { id: A }), { ...station(60, [], { id: B }), free: instants.map((x) => ({ at: x, free: 1 })) }] });
  const check = async (answers: Record<string, PublicSlots>, now: number, day: string, start: string) => {
    const row = (await venueRow(place, reads(answers).read, now))!;
    const url = new URL(startHref(row.slug, row.day, row.starts[0]!), "https://x.in");
    const came = pickOf(url.searchParams)!;
    assert.equal(url.pathname, "/h/respawn");
    assert.equal(came.day, day);
    assert.equal(came.picks.station, B);
    const slotsThen = Object.values(answers).find((x) => x.day === came.day)!;
    assert.equal(pickedStart(came.picks, slotsThen, now)?.at, Date.parse(start));
    return row;
  };
  const today = on("2026-12-10", "18:00");
  await check({ "": opening("2026-12-10", [today]) }, noonIST, "2026-12-10", today);
  // 1 AM on the 11th, in the 10th's opening
  const late = on("2026-12-11", "01:00");
  await check({ "": opening("2026-12-10", [late]) }, Date.parse("2026-12-11T00:30:00+05:30"), "2026-12-10", late);
  const next = on("2026-12-11", "06:00");
  const row = await check({ "": opening("2026-12-10", []), "?day=2026-12-11": opening("2026-12-11", [next]) }, Date.parse("2026-12-10T23:00:00+05:30"), "2026-12-11", next);
  assert.equal(row.tomorrow, true);
});
