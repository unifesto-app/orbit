import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventCard } from "@orbit/contract";
import { byDay } from "./app/(home)/byday.ts";

const ev = (id: string, startsAt: string, endsAt = new Date(Date.parse(startsAt) + 7_200_000).toISOString()) => ({ id, startsAt, endsAt }) as EventCard;
const ids = (days: ReturnType<typeof byDay>) => days.map((d) => d.events.map((e) => e.id));

// Thu 10 Dec 2026, 6 pm in India
const now = Date.parse("2026-12-10T12:30:00Z");

test("seven India days from today, midnight to midnight", () => {
  const days = byDay([ev("late", "2026-12-10T18:29:00Z"), ev("midnight", "2026-12-10T18:30:00Z")], now); // 23:59 and 00:00 IST
  assert.equal(days.length, 7);
  assert.equal(days[0]!.at, "2026-12-09T18:30:00.000Z");
  assert.equal(days[6]!.at, "2026-12-15T18:30:00.000Z");
  assert.deepEqual(ids(days).slice(0, 2), [["late"], ["midnight"]]);
});

test("one that began yesterday and still runs is on today; one that's over is gone", () => {
  const days = byDay([ev("fest", "2026-12-09T04:30:00Z", "2026-12-11T17:30:00Z"), ev("done", "2026-12-09T04:30:00Z", "2026-12-10T10:00:00Z")], now);
  assert.deepEqual(ids(days)[0], ["fest"]);
});

test("the soonest 3 a day, in order, and nothing past the seventh day", () => {
  const sat = ["2026-12-12T15:30:00Z", "2026-12-12T03:30:00Z", "2026-12-12T13:30:00Z", "2026-12-12T09:30:00Z"];
  const days = byDay([...sat.map((at, i) => ev(`s${i}`, at)), ev("wed", "2026-12-16T18:00:00Z"), ev("thu", "2026-12-16T18:30:00Z")], now);
  assert.deepEqual(ids(days)[2], ["s1", "s3", "s2"]);
  assert.deepEqual(ids(days)[6], ["wed"]);
  assert.equal(ids(days).flat().includes("thu"), false);
});

test("one ending right now is over; no events is 7 empty days", () => {
  assert.deepEqual(ids(byDay([ev("ends", "2026-12-09T12:30:00Z", "2026-12-10T12:30:00Z")], now)), [[], [], [], [], [], [], []]);
  assert.deepEqual(ids(byDay([], now)), [[], [], [], [], [], [], []]);
});
