import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicSlots } from "@orbit/contract";
import { evening, freeAt, HOURS, nextEvening, opensOn } from "./app/(new)/_explore/hours.ts";

const DAY = "2026-12-31";
const ist = (h: number) => Date.parse(`${DAY}T00:00:00+05:30`) + h * 3_600_000;
const station = (id: string, rupees: number, hours: number[], step = 60) => ({ id, name: id, pricePaise: rupees * 100, coopPaise: null, offPeak: null, step, free: hours.map((h) => ({ at: new Date(ist(h)).toISOString(), free: 1 })) });
const slots = (stations: object[], opening: object | null = { opens: "", closes: "" }) => ({ day: DAY, opening, stations }) as unknown as PublicSlots;
const says = (s: PublicSlots, now = ist(12)) => evening(s, now, "tonight").map((x) => [x.says, x.price].filter(Boolean).join(" "));

test("a place at each hour: free till it's taken, then when it's free from", () => {
  // The drawing's Green Box Arena: free at 5, 6, 7, 8, taken at 9, free from 10
  assert.deepEqual(says(slots([station("a", 1200, [17, 18, 19, 20, 22, 23])])), [
    "Free till 9 PM ₹1,200", "Free till 9 PM ₹1,200", "Free till 9 PM ₹1,200", "Free till 9 PM ₹1,200", "Taken, free from 10 PM ₹1,200", "Free till 12 AM ₹1,200", "Free till 12 AM ₹1,200",
  ]);
});

test("nothing later isn't full while an hour before it is free", () => {
  const nets = says(slots([station("a", 500, [21, 22])]));
  assert.deepEqual([nets[0], nets[4], nets[6]], ["Taken, free from 9 PM ₹500", "Free till 11 PM ₹500", "Taken, free till 11 PM ₹500"]);
});

test("full and closed have no price and no hour to pick", () => {
  assert.deepEqual(evening(slots([station("a", 500, [])]), ist(12), "tonight")[0], { free: false, says: "Full tonight", price: null });
  assert.equal(says(slots([], null))[3], "Closed tonight");
  // Free only after midnight, or before 5: not this evening's
  assert.equal(says(slots([station("a", 500, [9, 24, 25])]))[0], "Full tonight");
});

test("an hour already begun is gone, and the link picks the first station that can take it", () => {
  const two = slots([station("late", 900, [22]), station("early", 1200, [18, 19, 22])]);
  const at = evening(two, ist(18.5), "tonight");
  assert.equal(at[1]!.says, "Taken, free from 7 PM");
  assert.deepEqual([at[5]!.station, at[5]!.price], ["late", "₹900"]);
  assert.equal(at[1]!.at, new Date(ist(19)).toISOString());
});

test("half-hour steps need both halves of the hour", () => {
  assert.equal(says(slots([station("a", 500, [19, 20, 20.5], 30)]))[2], "Taken, free from 8 PM ₹500");
});

test("it opens on the next hour with something free", () => {
  const places = [[21], [20, 21], []].map((h) => ({ stands: evening(slots([station("a", 1, h)]), ist(12), "tonight") }));
  assert.deepEqual(freeAt(places), [0, 0, 0, 1, 2, 0, 0]);
  assert.equal(HOURS[opensOn(freeAt(places))], 20);
  assert.equal(opensOn([0, 0, 0, 0, 0, 0, 0]), 0);
});

test("tomorrow's only when tonight is full; every read failing is a failure, never a full night", async () => {
  const place = (...h: number[]) => ({ stands: evening(slots([station("a", 1, h)]), ist(12), "tonight") });
  const of = (tonight: unknown[], tomorrow: unknown[]) => async (next: boolean) => (next ? tomorrow : tonight) as ReturnType<typeof place>[];
  assert.equal((await nextEvening(of([place(20)], [place(21)]), false))?.tomorrow, false);
  assert.equal((await nextEvening(of([place(), null], [place(21)]), false))?.tomorrow, true);
  assert.equal((await nextEvening(of([place(20)], [place(21)]), true))?.tomorrow, true);
  assert.equal(await nextEvening(of([place()], [place()]), false), null);
  assert.equal(await nextEvening(of([], []), false), null); // a city with no venue
  await assert.rejects(nextEvening(of([null, null], [place(21)]), false));
});
