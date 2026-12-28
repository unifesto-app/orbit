import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CounterStation, SlotClaim, WeekDay } from '@orbit/contract';

import { dayOf, linesUnder, namesOf, sevenDays, spanOver, turn, wordsOf } from './week.ts';

const SAT = Date.parse('2026-12-12T00:00:00+05:30');
const at = (h: number) => new Date(SAT + h * 3_600_000).toISOString();
const NOW = SAT + 18 * 3_600_000;
const pc: CounterStation = { id: 'pc', name: 'Gaming PC', unit: 'PC', tile: 'gaming', count: 12, whole: false, step: 30, archived: false, charges: true };
const live = new Map([['pc', pc]]);
let n = 0;
const claim = (from: number, to: number, o: Partial<SlotClaim> = {}): SlotClaim => ({
  id: `c${++n}`, stationId: 'pc', kind: 'booking', status: 'paid', count: 1, start: at(from), end: at(to), who: 'Ananya Rao', why: null, admitted: 0,
  checkedInAt: null, checkedInBy: null, releasedAt: null, holdEndsAt: null, ...o,
});
const day = (claims: SlotClaim[], from = 11, to = 26): WeekDay => ({ opening: { day: at(0), opens: at(from), closes: at(to), state: 'open' }, claims });
const walkIn = () => claim(12, 13, { kind: 'walkin', status: 'checked_in', who: null });
const hold = (h: number) => claim(20, 21, { status: 'held', holdEndsAt: at(h) });

test('the open day: the one tapped, else today, else Monday; back on this week is the venue’s own', () => {
  assert.equal(sevenDays('2026-12-07', '2026-12-08', null).on, '2026-12-08');
  assert.equal(sevenDays('2026-12-07', '2026-12-08', '2026-12-12').on, '2026-12-12');
  assert.equal(sevenDays('2026-12-14', '2026-12-08', '2026-12-12').on, '2026-12-14'); // a day of another week
  assert.equal(sevenDays('2026-12-07', '2026-12-08', null).days[6], '2026-12-13');
  assert.equal(turn('2026-12-07', 1, '2026-12-08'), '2026-12-14');
  assert.equal(turn('2026-12-14', -1, '2026-12-08'), null);
  assert.equal(turn('2026-12-28', 1, '2026-12-08'), '2027-01-04');
});

test('the count is the bookings that stand', () => {
  const d = dayOf(day([claim(12, 13), claim(12, 13, { status: 'checked_in', admitted: 1 }), hold(18.1), hold(17.9), claim(14, 15, { status: 'released' }), claim(14, 15, { status: 'refunded' }), walkIn()]), live, NOW);
  assert.equal(d.head, '3 bookings');
  assert.equal(d.claims.length, 5); // the lapsed hold and the refunded one are gone
  assert.equal(dayOf(day([claim(12, 13)]), live, NOW).head, '1 booking');
  assert.deepEqual(dayOf(day([claim(12, 13, { stationId: 'gone' })]), live, NOW), { claims: [], head: 'No bookings', grid: null }); // an archived kind's
});

test('no grid with nothing on it or shut; a walk-in alone still has one, over its own hours', () => {
  assert.deepEqual(dayOf(day([]), live, NOW), { claims: [], head: 'No bookings', grid: null });
  assert.equal(dayOf(day([], 0, 0), live, NOW).grid, null);
  const w = dayOf(day([walkIn()]), live, NOW);
  assert.equal(w.head, 'No bookings');
  assert.deepEqual([w.grid?.first, w.grid?.last, w.grid?.drawn.length], [11, 26, 1]);
});

test('past two at once the last lane is the rest, in one', () => {
  const { grid } = dayOf(day([claim(18, 20), claim(18.5, 20.5), claim(19, 21, { who: 'Meera Iyer' }), claim(19, 20, { kind: 'block', who: null, why: 'League night' })]), live, NOW);
  assert.deepEqual(grid!.drawn.map((b) => [b.claims.length, b.lane, b.lanes, b.top, b.height]), [[1, 0, 2, 7, 2], [3, 1, 2, 7.5, 2.5]]);
  assert.equal(namesOf(grid!.drawn[1]!.claims, live, NOW), 'Ananya, Meera, League night');
  assert.equal(spanOver(grid!.drawn[1]!.claims), '6:30 to 9 PM');
  // One that doesn't stand never reads as one that does.
  assert.equal(namesOf([claim(18, 20, { who: 'Zoya Khan', status: 'released' }), hold(18.1), claim(18, 20)], live, NOW), 'Zoya (released), Ananya (paying), Ananya');
});

test('words: a standing booking has no flag; paying, released, an event do; the sheet says where it stands', () => {
  const w = (c: SlotClaim) => {
    const x = wordsOf(c, pc, NOW);
    return [x.who, x.what, x.when, x.flag, x.stands];
  };
  assert.deepEqual(w(claim(20, 22, { count: 2 })), ['Ananya Rao', '2 PCs', '8 to 10 PM', '', '']);
  assert.deepEqual(w(hold(18.1)).slice(3), ['Paying', 'Paying, 6 min left']);
  assert.deepEqual(w(claim(12, 13, { status: 'released' })).slice(3), ['Released', 'Released']);
  assert.deepEqual(w(claim(12, 13)).slice(3), ['', 'Never came']);
  assert.deepEqual(w(claim(17, 19, { status: 'checked_in', admitted: 1, checkedInAt: at(17) })).slice(3), ['', 'Checked in 5 PM']);
  assert.deepEqual(w(walkIn()), ['Walk-in', 'PC', '12 to 1 PM', '', '']);
  assert.deepEqual(w(claim(16, 18, { kind: 'block', who: null, why: 'League night', count: 6 })), ['League night', '6 PCs blocked', '4 to 6 PM', '', '']);
  assert.deepEqual(w(claim(16, 18, { kind: 'block', who: null, why: 'LAN Cup', count: 6, event: true })), ['LAN Cup', '6 PCs', '4 to 6 PM', 'Event', 'Held for an event']);
});

test('lines under the name: none in half an hour, one in an hour, two after; none in an hour at large text', () => {
  assert.deepEqual([0.5, 1, 1.5, 4].map((h) => linesUnder(h, 1)), [0, 1, 2, 2]);
  assert.deepEqual([0.5, 1, 1.5, 2].map((h) => linesUnder(h, 3)), [0, 0, 2, 2]);
});
