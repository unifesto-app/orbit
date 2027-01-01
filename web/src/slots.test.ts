import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicSlots, StationRow } from "@orbit/contract";
import { pickedStart, pickOf, startHref } from "./app/(home)/h/[slug]/venue.ts";
import { fromPrice, indiaDate, nextDay, rotate, startsFor } from "./app/(home)/slots.ts";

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

const on = (day: string, hm: string) => new Date(Date.parse(`${day}T${hm}:00+05:30`)).toISOString();

// A time on Home opens the venue with that start picked (WEB55).
const A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

test("startHref: there and back to the same start, past midnight and tomorrow too", () => {
  const check = (day: string, start: string, now: number) => {
    const opening: PublicSlots = { day, opening: null, stations: [station(60, [], { id: A }), { ...station(60, [], { id: B }), free: [{ at: start, free: 1 }] }] };
    const url = new URL(startHref("respawn", day, { at: start, station: B }), "https://x.in");
    const came = pickOf(url.searchParams)!;
    assert.equal(url.pathname, "/h/respawn");
    assert.equal(came.day, day);
    assert.equal(came.picks.station, B);
    assert.equal(pickedStart(came.picks, opening, now)?.at, Date.parse(start));
  };
  check("2026-12-10", on("2026-12-10", "18:00"), noonIST);
  check("2026-12-10", on("2026-12-11", "01:00"), Date.parse("2026-12-11T00:30:00+05:30")); // 1 AM on the 11th, in the 10th's opening
  check("2026-12-11", on("2026-12-11", "06:00"), Date.parse("2026-12-10T23:00:00+05:30"));
});
