// Run with `pnpm --filter @orbit/app test`. Pins which label an event carries and how a promoted one moves up.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { eventLabel, figureRuns, titleAndLine, promoteOne, passNote } from './labels.ts';
import { eventStatus, type StatusEvent } from './status.ts';

const NOW = Date.parse('2026-11-20T09:00:00+05:30');
const ev = { startsAt: '2026-11-24T08:30:00+05:30', announced: '2026-11-01T10:00:00+05:30', pricePaise: 19900 };
const old = { joined: '2026-05-31T10:00:00+05:30' };
const label = (e: StatusEvent & { promoted?: boolean }, host: { joined: string; lovedBy?: number }) =>
  eventLabel(e, host, eventStatus(e, NOW), NOW);

test('Promoted, then People’s choice, then New on Orbit; none for an ordinary event', () => {
  assert.equal(label({ ...ev, promoted: true }, { joined: '2026-11-15T10:00:00+05:30', lovedBy: 500 }), 'Promoted');
  assert.equal(label(ev, { ...old, lovedBy: 100 }), 'People’s choice');
  assert.equal(label(ev, { ...old, lovedBy: 99 }), undefined);
  assert.equal(label(ev, { joined: '2026-11-15T10:00:00+05:30' }), 'New on Orbit');
  assert.equal(label(ev, { joined: '2026-10-14T10:00:00+05:30' }), undefined); // 37 days
});

test('no label once it can’t be booked: sold out, cancelled or ended', () => {
  assert.equal(label({ ...ev, promoted: true, capacity: 40, left: 0 }, old), undefined);
  assert.equal(label({ ...ev, promoted: true, cancelled: true }, old), undefined);
  assert.equal(label({ ...ev, promoted: true, startsAt: '2026-11-19T08:30:00+05:30' }, old), undefined);
  assert.equal(label({ ...ev, promoted: true, capacity: 40, left: 3 }, old), 'Promoted'); // almost full still is
});

test('waitlist and booking closed carry no label; booking opens soon still does', () => {
  assert.equal(label({ ...ev, promoted: true, capacity: 40, left: 0, waitlist: true }, old), undefined);
  assert.equal(label({ ...ev, promoted: true, salesClose: '2026-11-19T10:00:00+05:30' }, old), undefined);
  assert.equal(label({ ...ev, promoted: true, salesOpen: '2026-11-21T10:00:00+05:30' }, old), 'Promoted');
});

test('New on Orbit lasts exactly 30 days from joining', () => {
  const joined = (ms: number) => ({ joined: new Date(NOW - ms).toISOString() });
  const DAY = 86_400_000;
  assert.equal(label(ev, joined(30 * DAY - 1)), 'New on Orbit');
  assert.equal(label(ev, joined(30 * DAY)), undefined);
});

test('promoteOne moves the first promoted event up, one per list, and never adds one', () => {
  const list = [{ id: 'a' }, { id: 'b', p: true }, { id: 'c', p: true }];
  assert.deepEqual(promoteOne(list, (e) => !!e.p).map((e) => e.id), ['b', 'a', 'c']);
  assert.deepEqual(promoteOne(list, () => false).map((e) => e.id), ['a', 'b', 'c']);
  assert.deepEqual(promoteOne([], () => true), []);
});

test('figureRuns: numbers at odd indexes, words between', () => {
  assert.deepEqual(figureRuns('3 of 4 in · 7:12 PM'), ['', '3', ' of ', '4', ' in · ', '7:12 PM', '']);
  assert.deepEqual(figureRuns('Almost full · 8 seats left'), ['Almost full · ', '8', ' seats left']);
  assert.deepEqual(figureRuns('Every Friday'), ['Every Friday']);
});

test('figureRuns: prices, dates whole, never a digit inside a word', () => {
  assert.deepEqual(figureRuns('1,204 followers'), ['', '1,204', ' followers']);
  assert.deepEqual(figureRuns('₹900 before 4 PM on weekdays'), ['', '₹900', ' before ', '4 PM', ' on weekdays']);
  assert.deepEqual(figureRuns('Next free 7:30 PM'), ['Next free ', '7:30 PM', '']);
  assert.deepEqual(figureRuns('Open at 5.'), ['Open at ', '5', '.']);
  assert.deepEqual(figureRuns('To +91 98765 43210'), ['To ', '+91', ' ', '98765', ' ', '43210', '']);
  assert.deepEqual(figureRuns('4 PS5s'), ['', '4', ' PS5s']);
  assert.deepEqual(figureRuns('Sat 21 Nov'), ['', 'Sat 21 Nov', '']);
  assert.deepEqual(figureRuns('Booking opens Sun 6 Dec · 6:00 PM'), ['Booking opens ', 'Sun 6 Dec', ' · ', '6:00 PM', '']);
  assert.deepEqual(figureRuns('Wed 26 Nov 2025'), ['', 'Wed 26 Nov 2025', '']);
});

test('figureRuns: count keeps later numbers in the words, and the line joins back whole', () => {
  assert.deepEqual(figureRuns('3 results for 7pm fest'), ['', '3', ' results for 7pm fest']);
  const typed = '12 events for “2024 fest”';
  assert.deepEqual(figureRuns(typed, 1), ['', '12', ' events for “2024 fest”']);
  assert.equal(figureRuns(typed, 1).join(''), typed);
});

test('an API message splits into a title and the line under it', () => {
  assert.deepEqual(titleAndLine('Can’t reach Orbit. Check your connection and try again.'), ['Can’t reach Orbit', 'Check your connection and try again.']);
  assert.deepEqual(titleAndLine('Still there? Try again. Or later.'), ['Still there?', 'Try again. Or later.']);
  assert.deepEqual(titleAndLine('Version 1.2 is too old.'), ['Version 1.2 is too old']);
});

test('a pass says one thing across from its host, or joins them in one line', () => {
  assert.equal(passNote({}), undefined);
  assert.equal(passNote({ status: 'Filling fast' }), 'Filling fast');
  assert.equal(passNote({ seats: '2 seats left', status: 'Almost full' }), '2 seats left');
  assert.equal(passNote({ promoted: true, age: '21+', status: 'Filling fast' }), 'Promoted, 21+, filling fast');
  assert.equal(passNote({ age: '21+', status: 'Opens Mon 4 Jan' }), '21+, opens Mon 4 Jan');
  assert.equal(passNote({ going: true, promoted: true, status: 'Sold out' }), 'You’re going'); // it's theirs: none of that matters now
});

test('a weekday and its time are one run', () => {
  assert.deepEqual(figureRuns('Sat 10:30 AM to Sun 7 AM'), ['', 'Sat 10:30 AM', ' to ', 'Sun 7 AM', '']);
});
