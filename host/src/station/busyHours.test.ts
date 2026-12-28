import assert from 'node:assert/strict';
import { test } from 'node:test';

import { busyHours } from './busyHours.ts';

type Week = ([number, number] | null)[];
const none = () => Array.from({ length: 7 }, () => new Array<number>(24).fill(0)); // Monday first
const same = (open: [number, number]): Week => Array.from({ length: 7 }, () => open);
// Mon to Thu 11 AM to 2 AM, Fri to Sun 10 AM to 3 AM; the week is Sunday first.
const week: Week = [[10, 27], [11, 26], [11, 26], [11, 26], [11, 26], [10, 27], [10, 27]];
/** Every day played for `n` minutes at each of 6 to 11 PM: enough to read. */
const evenings = (n = 480) => none().map((d) => d.map((_, h) => (h >= 18 && h < 23 ? n : 0)));
const read = (minutes: number[][], w: Week = week, total = 18, claims = 20) => busyHours({ minutes, claims }, w, total);

test('columns run from the first opening to the last close, past midnight at the right; hours a day is shut are empty', () => {
  const m = evenings();
  m[5]![20] = 17.4 * 240; // Sat, 8 PM
  m[4]![2] = 240; // Fri's 2 AM, the last column
  const v = read(m)!;
  assert.deepEqual(v.rows.map((r) => r.day), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.ok(v.rows.every((r) => r.cells.length === 17));
  assert.deepEqual(v.axis, ['10 AM', '3 PM', '8 PM', '2 AM']);
  assert.deepEqual([v.rows[0]!.cells[0]!.on, v.rows[0]!.cells[16]!.on], [null, null]);
  assert.equal(v.rows[4]!.cells[16]!.on, 240 / (17.4 * 240));
  assert.deepEqual(v.rows[5]!.cells[10], { on: 1, peak: true });
  assert.deepEqual(v.facts, [
    { when: 'Sat, 8 PM', line: 'Busiest · 17 of 18 in use' },
    { when: 'Mon, 11 AM', line: 'Quietest · none in use' },
  ]);
  assert.equal(
    v.label,
    'Busy hours, last 4 weeks. Busiest Saturday, 8 PM, 17 of 18 in use. Quietest Monday, 11 AM, none in use. Busiest by day: Monday 6 PM, Tuesday 6 PM, Wednesday 6 PM, Thursday 6 PM, Friday 6 PM, Saturday 8 PM, Sunday 6 PM.',
  );
});

test('too little to read is no section: under 20 claims, under 5 hours played, or nothing rented out', () => {
  assert.equal(read(evenings(), week, 18, 19), null);
  const m = none();
  for (const h of [12, 13, 14, 15]) m[0]![h] = 6000;
  assert.equal(read(m, week, 18, 90), null);
  m[0]![16] = 1;
  assert.ok(read(m, week, 18, 20));
  assert.equal(read(evenings(), week, 0), null);
  assert.equal(read(evenings(), [null, null, null, null, null, null, null]), null);
});

test('play outside the hours now is left out, of the peak too', () => {
  const m = evenings();
  m[0]![5] = 90_000; // no day is open at 5 AM
  m[0]![10] = 90_000; // Mon opens at 11 AM; Fri to Sun are open at 10
  const v = read(m)!;
  assert.equal(v.facts[0]!.when, 'Mon, 6 PM');
  assert.equal(v.rows[0]!.cells[0]!.on, null);
  const gone = none();
  gone.forEach((d) => (d[5] = 480));
  assert.equal(read(gone), null);
});

test('a tie rings the first only', () => {
  const v = read(evenings())!;
  assert.equal(v.rows.flatMap((r) => r.cells).filter((c) => c.peak).length, 1);
  assert.equal(v.facts[0]!.when, 'Mon, 6 PM');
});

test('a closed day is a row of empty cells, and says so', () => {
  const v = read(evenings(), week.map((o, i) => (i === 1 ? null : o)))!; // Monday
  assert.ok(v.rows[0]!.cells.every((c) => c.on === null));
  assert.match(v.label, /by day: Monday closed, Tuesday 6 PM/);
});

test('in use: rounded, at least 1 for the busiest, never above what the venue rents out', () => {
  assert.equal(read(evenings(60))!.facts[0]!.line, 'Busiest · 1 of 18 in use');
  assert.equal(read(evenings(360))!.facts[0]!.line, 'Busiest · 2 of 18 in use');
  assert.equal(read(evenings(480), week, 1)!.facts[0]!.line, 'Busiest · 1 of 1 in use'); // it had two till lately
  const low = none().map((d) => d.map(() => 100));
  low[5]![20] = 2400;
  assert.equal(read(low)!.facts[1]!.line, 'Quietest · almost none in use'); // some play, under half a station
});

test('every open hour alike: Busiest only', () => {
  const v = read(evenings(), same([18, 23]))!;
  assert.deepEqual(v.facts, [{ when: 'Mon, 6 PM', line: 'Busiest · 2 of 18 in use' }]);
});

test('round the clock is 24 columns; a late close beside it adds its own, each hour once a day', () => {
  const v = read(evenings(), same([0, 24]))!;
  assert.equal(v.rows[0]!.cells.length, 24);
  assert.deepEqual(v.axis, ['12 AM', '7 AM', '3 PM', '11 PM']);
  assert.equal(read(evenings(), same([6, 30]))!.rows[0]!.cells.length, 24);
  const m = evenings();
  m[0]![1] = 9600; // Mon's 1 AM: open 0 to 24, so its own early morning
  const w = same([0, 24]);
  w[6] = [10, 26];
  const mixed = read(m, w)!;
  assert.equal(mixed.rows[0]!.cells.length, 26);
  assert.deepEqual([mixed.rows[0]!.cells[1]!.on, mixed.rows[0]!.cells[25]!.on], [1, null]);
});

test('a short day has fewer axis words, never one twice', () => {
  assert.deepEqual(read(evenings(), same([18, 20]))!.axis, ['6 PM', '7 PM']);
});
