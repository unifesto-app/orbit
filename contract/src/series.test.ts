import { test } from "node:test";
import assert from "node:assert/strict";
import { Repeat } from "./events.ts";
import { datesOf, repeatLabel, SERIES_AHEAD } from "./series.ts";

// A series' dates and label (EVENT16), in India time.
const ist = (s: string) => new Date(`${s}+05:30`);
const starts = (ds: { startsAt: Date }[]) => ds.map((d) => new Date(d.startsAt.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16));

test("weekly: seven days on, same time and length", () => {
  const d = datesOf(ist("2026-12-04T19:00"), ist("2026-12-04T21:30"), { every: "week", count: 3 }, 0, 12);
  assert.deepEqual(starts(d), ["2026-12-04T19:00", "2026-12-11T19:00", "2026-12-18T19:00"]);
  assert.deepEqual(d.map((x) => x.index), [0, 1, 2]);
  for (const x of d) assert.equal(x.endsAt.getTime() - x.startsAt.getTime(), 2.5 * 3_600_000);
});

test("monthly: the same day, or the month's last day, back to the day after (31 Jan, 28 Feb, 31 Mar)", () => {
  const d = datesOf(ist("2027-01-31T19:00"), ist("2027-01-31T22:00"), { every: "month", count: 5 }, 0, 12);
  assert.deepEqual(starts(d), ["2027-01-31T19:00", "2027-02-28T19:00", "2027-03-31T19:00", "2027-04-30T19:00", "2027-05-31T19:00"]);
  // A leap year has 29 Feb.
  assert.deepEqual(starts(datesOf(ist("2028-01-31T19:00"), ist("2028-01-31T20:00"), { every: "month", count: 2 }, 0, 12)), ["2028-01-31T19:00", "2028-02-29T19:00"]);
  // Late at night in India is the day before in UTC: the India day counts.
  assert.deepEqual(starts(datesOf(ist("2026-12-01T01:00"), ist("2026-12-01T03:00"), { every: "month", count: 2 }, 0, 12)), ["2026-12-01T01:00", "2027-01-01T01:00"]);
  // Across the year.
  assert.deepEqual(starts(datesOf(ist("2026-11-15T10:00"), ist("2026-11-15T11:00"), { every: "month", count: 3 }, 0, 12)), ["2026-11-15T10:00", "2026-12-15T10:00", "2027-01-15T10:00"]);
});

test("until: a date starting on it counts, one after doesn't", () => {
  const s = ist("2026-12-04T19:00"), e = ist("2026-12-04T21:00");
  assert.equal(datesOf(s, e, { every: "week", until: ist("2026-12-18T19:00").toISOString() }, 0, 12).length, 3);
  assert.equal(datesOf(s, e, { every: "week", until: ist("2026-12-18T18:59").toISOString() }, 0, 12).length, 2);
  assert.equal(datesOf(s, e, { every: "week", until: s }, 0, 12).length, 1);
});

test("from and n: the next dates, never past the count, capped at what's asked", () => {
  const s = ist("2026-12-04T19:00"), e = ist("2026-12-04T21:00");
  assert.equal(datesOf(s, e, { every: "week", count: 52 }, 0, SERIES_AHEAD).length, 12);
  assert.deepEqual(datesOf(s, e, { every: "week", count: 52 }, 12, SERIES_AHEAD).map((d) => d.index), [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  assert.deepEqual(datesOf(s, e, { every: "week", count: 14 }, 12, SERIES_AHEAD).map((d) => d.index), [12, 13]);
  assert.deepEqual(datesOf(s, e, { every: "week", count: 14 }, 14, SERIES_AHEAD), []);
  assert.equal(starts(datesOf(s, e, { every: "week", count: 52 }, 12, 1))[0], "2027-02-26T19:00");
});

test("labels", () => {
  assert.equal(repeatLabel("week", ist("2026-12-04T19:00")), "Every Friday");
  assert.equal(repeatLabel("week", ist("2026-12-05T01:00").toISOString()), "Every Saturday"); // India's day, not UTC's
  assert.equal(repeatLabel("month", ist("2026-12-05T19:00")), "Every month on the 5th");
  for (const [d, l] of [["01", "1st"], ["02", "2nd"], ["03", "3rd"], ["11", "11th"], ["12", "12th"], ["13", "13th"], ["21", "21st"], ["22", "22nd"], ["23", "23rd"], ["30", "30th"]])
    assert.equal(repeatLabel("month", ist(`2026-12-${d}T19:00`)), `Every month on the ${l}`);
  assert.equal(repeatLabel("month", ist("2026-12-31T19:00")), "Every month on the last day");
});

test("Repeat takes exactly one end, and 2 to 52 dates", () => {
  assert.ok(Repeat.safeParse({ every: "week", count: 2 }).success);
  assert.ok(Repeat.safeParse({ every: "month", until: "2027-06-01T00:00:00Z" }).success);
  for (const bad of [{ every: "week" }, { every: "week", count: 1 }, { every: "week", count: 53 }, { every: "day", count: 3 }, { every: "week", count: 3, until: "2027-06-01T00:00:00Z" }])
    assert.equal(Repeat.safeParse(bad).success, false, JSON.stringify(bad));
});
