import type { CounterStation, SlotClaim, VenueDay } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, claimWords, column, dayKey, dayParam, hourWord, LANES, linesIn, mondayOf, noonOf, nowAt, place, rangeWords, spanOf, type WeekDay } from "./week.ts";

const HOUR = 3_600_000;
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const MON = ist("2026-12-21T00:00");
// Hours from Monday's midnight as an instant; day `d` of the week, `h` past its midnight.
const at = (h: number, d = 0) => new Date(MON + (d * 24 + h) * HOUR).toISOString();
const NOW = ist("2026-12-24T18:20");

const st = (o: Partial<CounterStation> = {}): CounterStation => ({ id: "p", name: "Court", unit: "court", tile: "sports", count: 2, whole: true, step: 60, archived: false, charges: true, ...o });
const live = new Map([["p", st()]]);
let n = 0;
const claim = (from: number, to: number, o: Partial<SlotClaim> = {}, d = 0): SlotClaim => ({
  id: `c${++n}`, stationId: "p", kind: "booking", status: "paid", count: 1, start: at(from, d), end: at(to, d), who: "Rohan Kumar", why: null, admitted: 0,
  checkedInAt: null, checkedInBy: null, releasedAt: null, holdEndsAt: null, ...o,
});
const open = (d: number, from: number, to: number, claims: SlotClaim[] = []): WeekDay => ({
  opening: { day: at(0, d), opens: at(from, d), closes: at(to, d), state: "before" } satisfies VenueDay["opening"], claims,
});

test("days in the address: real ones only, Monday first, across a year", () => {
  assert.equal(dayParam("2026-12-24"), "2026-12-24");
  for (const x of ["2026-02-30", "2026-1-5", "tomorrow", "", undefined, ["2026-12-24"], "1999-12-24", "2150-01-01"]) assert.equal(dayParam(x), undefined, String(x));
  assert.equal(mondayOf("2026-12-24"), "2026-12-21");
  assert.equal(mondayOf("2026-12-27"), "2026-12-21");
  assert.equal(mondayOf("2026-12-21"), "2026-12-21");
  assert.equal(addDays("2026-12-28", 7), "2027-01-04");
  assert.equal(dayKey(at(0)), "2026-12-21"); // India's midnight, the evening before in UTC
  assert.equal(Date.parse(noonOf("2026-12-21")), MON + 12 * HOUR);
  assert.equal(rangeWords([open(0, 6, 24), open(6, 6, 24)]), "21 to 27 Dec");
  assert.equal(rangeWords([open(7, 6, 24), open(13, 6, 24)]), "28 Dec to 3 Jan");
});

test("spanOf: the earliest opening to the latest close; closed days count for nothing", () => {
  assert.deepEqual(spanOf([open(0, 11, 26), open(1, 0, 0), open(2, 9, 22)]), [9, 26]);
  assert.equal(spanOf([open(0, 0, 0), open(1, 0, 0)]), null);
  assert.deepEqual([11, 12, 24, 25].map(hourWord), ["11 AM", "12 PM", "midnight", "1 AM"]);
});

test("column: a late hour sits under the day that opened; one after another share a lane; two at once split it", () => {
  const { blocks, more } = column(open(0, 11, 26, [claim(11, 12), claim(12, 14), claim(13, 14), claim(25, 26)]), live, 9);
  assert.deepEqual(blocks.map((b) => [b.top, b.height, b.lane, b.lanes]), [[2, 1, 0, 1], [3, 2, 0, 2], [4, 1, 1, 2], [16, 1, 0, 1]]);
  assert.deepEqual(more, []);
});

test("column: past LANES at once the last lane is +N, one for each stretch", () => {
  const all = Array.from({ length: 5 }, () => claim(11, 12));
  const { blocks, more } = column(open(0, 11, 26, [...all, claim(11, 20), claim(15, 16), claim(15, 16), claim(15, 16)]), live, 11);
  assert.ok(blocks.every((b) => b.lanes === LANES));
  assert.equal(blocks.length + more.reduce((s, m) => s + m.n, 0), 9);
  assert.deepEqual(more.map((m) => [m.top, m.height]), [[0, 1], [4, 1]]);
  // Exactly LANES at once all show.
  assert.equal(column(open(0, 11, 26, all.slice(0, LANES)), live, 11).blocks.length, LANES);
});

test("column: nothing drawn is ever on top of anything else", () => {
  let seed = 7;
  const r = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
  for (let i = 0; i < 200; i++) {
    const claims = Array.from({ length: r(30) }, () => {
      const a = 11 + r(29) / 2;
      return claim(a, Math.min(a + (1 + r(8)) / 2, 26), r(5) ? {} : { status: "released" });
    });
    const { blocks, more } = column(open(0, 11, 26, claims), live, 11);
    assert.equal(blocks.length + more.reduce((s, m) => s + m.n, 0), claims.length);
    const boxes = [...blocks, ...more.map((m) => ({ ...m, lane: LANES - 1 }))];
    for (const a of boxes) for (const b of boxes) {
      const apart = a === b || a.top >= b.top + b.height || b.top >= a.top + a.height || a.lane / a.lanes >= (b.lane + 1) / b.lanes || b.lane / b.lanes >= (a.lane + 1) / a.lanes;
      assert.ok(apart, JSON.stringify([a, b]));
    }
  }
});

test("column: refunded and archived are out; released goes under +N first; a short one is still half an hour tall", () => {
  const gone = claim(12, 13, { status: "released" });
  const d = open(0, 11, 26, [gone, claim(12, 13, { status: "refunded" }), claim(12, 13, { stationId: "old" }), claim(12, 13), claim(12, 13), claim(12, 13)]);
  const { blocks, more } = column(d, live, 11);
  assert.ok(!blocks.some((b) => b.claim.id === gone.id));
  assert.equal(more[0].n, 3);
  const [quick] = column(open(0, 11, 26, [claim(25.9, 26, { kind: "walkin", status: "freed" })]), live, 11).blocks;
  assert.deepEqual([quick.top, quick.height], [14.5, 0.5]);
});

test("linesIn: half an hour is one line, an hour gives the rest two, longer lets a name wrap", () => {
  assert.deepEqual([0.5, 1, 1.5, 2].map(linesIn), [{ who: 1, rest: 0 }, { who: 1, rest: 2 }, { who: 2, rest: 2 }, { who: 2, rest: 4 }]);
});

test("nowAt: only in the open day, past midnight on the one that opened", () => {
  assert.equal(nowAt(open(3, 6, 24), 6, NOW), 18 + 1 / 3 - 6);
  assert.equal(nowAt(open(4, 6, 24), 6, NOW), null);
  assert.equal(nowAt(open(2, 11, 26), 9, ist("2026-12-24T01:00")), 16);
});

test("claimWords: every kind says what it is, not by colour alone", () => {
  const w = (c: SlotClaim, s = st()) => {
    const x = claimWords(c, s, NOW);
    return [x.look, x.who, x.flag, x.station, x.when, x.state.word];
  };
  assert.deepEqual(w(claim(20, 21, {}, 3)), ["booking", "Rohan Kumar", "", "Court", "Thu 24, 8 to 9 PM", "Check-in opens 7:45 PM"]);
  assert.deepEqual(w(claim(18, 19, { count: 2 }, 3)), ["booking", "Rohan Kumar", "Late", "Court × 2", "Thu 24, 6 to 7 PM", "Late, 20 minutes"]);
  assert.deepEqual(w(claim(18, 19, { status: "checked_in", admitted: 1, checkedInAt: at(17.9, 3) }, 3)).slice(2, 3), ["Checked in"]);
  assert.equal(w(claim(18, 19, { status: "checked_in", count: 4, admitted: 2, checkedInAt: at(17.9, 3) }, 3))[2], "2 of 4 in");
  assert.deepEqual(w(claim(10, 11)).slice(2), ["Never came", "Court", "Mon 21, 10 to 11 AM", "Never came"]);
  assert.deepEqual(w(claim(18, 19, { status: "released" }, 3)).slice(0, 3), ["released", "Rohan Kumar", "Released"]);
  const hold = claim(20, 21, { status: "held", holdEndsAt: new Date(NOW + 7 * 60_000).toISOString() }, 3);
  assert.deepEqual(w(hold), ["held", "Rohan Kumar", "Paying", "Court", "Thu 24, 8 to 9 PM", "Paying, 7 min left"]);
  assert.equal(w(hold, st({ charges: false }))[2], "Holding");
  assert.deepEqual(w(claim(18, 19, { kind: "walkin", status: "checked_in", who: null }, 3)), ["walkin", "Walk-in", "", "Court", "Thu 24, 6 to 7 PM", "Here now"]);
  assert.equal(w(claim(18, 18.2, { kind: "walkin", status: "freed", who: null }, 3))[5], "Freed early");
  assert.deepEqual(w(claim(20, 22, { kind: "block", who: null, why: "Maintenance", count: 2 }, 3)), ["block", "Maintenance", "Blocked", "Court × 2", "Thu 24, 8 to 10 PM", "2 courts blocked"]);
  assert.deepEqual(w(claim(20, 22, { kind: "block", who: null, why: "Sunday League", event: true }, 3)).slice(0, 3), ["event", "Sunday League", "Event"]);
  // After midnight says its own date.
  assert.equal(w(claim(25, 26, {}, 3))[4], "Fri 25, 1 to 2 AM");
});

test("place: right, else left, else under, else over; always on screen", () => {
  const pop = { width: 240, height: 160 };
  const win = { width: 1440, height: 900 };
  assert.deepEqual(place({ left: 400, top: 300, width: 140, height: 56 }, pop, win), { left: 550, top: 300 });
  assert.deepEqual(place({ left: 1250, top: 850, width: 140, height: 56 }, pop, win), { left: 1000, top: 730 });
  const phone = { width: 390, height: 844 };
  assert.deepEqual(place({ left: 70, top: 300, width: 300, height: 56 }, pop, phone), { left: 70, top: 366 });
  assert.deepEqual(place({ left: 270, top: 760, width: 100, height: 56 }, { width: 300, height: 160 }, phone), { left: 80, top: 590 });
});
