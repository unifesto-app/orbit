import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CheckInEvent, CheckInEventPage, StaffSlotHold } from '@orbit/contract';

import { afterUndo, alertTag, clock, doorHead, doorRow, guestSub, holdFigure, isUuid, rate, releaseBody, slotSub, stayIn, stayOf, undoBody, undoLabel, undoLine, undoReady } from './checkin.ts';

const EVENT: CheckInEvent = {
  id: '11111111-1111-4111-8111-111111111111', title: 'Open Mic Night', hostId: 'h', hostName: 'The Daily Grind',
  startsAt: '2026-12-18T13:00:00Z', endsAt: '2026-12-18T16:30:00Z', booked: 120, in: 86, // Fri 18 Dec, 6:30 to 10 PM in India
};
const riya = { id: 'b1', name: 'Riya Sharma', quantity: 2, admitted: 2, checkedInAt: '2026-12-18T13:34:00Z', by: 'Divya N.' };
const arjun = { id: 'b2', name: 'Arjun Nair', quantity: 4, admitted: 3, checkedInAt: '2026-12-18T13:28:00Z', by: null };

test('stay in is clamped to 0..from', () => {
  assert.equal(stayIn(1, 2), 1);
  assert.equal(stayIn(5, 2), 2); // typed above
  assert.equal(stayIn(-3, 2), 0); // typed below
  assert.equal(stayIn(2, 2), 2); // total = from
  assert.equal(stayIn(0, 0), 0); // from = 0
  assert.equal(stayIn(4, 0), 0);
  assert.equal(stayIn(1.7, 3), 1);
  assert.equal(stayIn(Number.NaN, 3), 0);
  assert.equal(stayOf('9', 2), 2);
  assert.equal(stayOf('-1', 2), 1); // only digits are read
  assert.equal(stayOf('', 2), 0);
  assert.equal(stayOf('1', 2), 1);
});

test('undo is ready only when someone leaves', () => {
  assert.equal(undoReady(2, 1), true);
  assert.equal(undoReady(2, 2), false);
  assert.equal(undoReady(2, 9), false);
  assert.equal(undoReady(0, 0), false);
  assert.equal(undoLabel(2, 1), 'Undo 1 of 2');
  assert.equal(undoLabel(2, 0), 'Undo 2 of 2');
});

test('the undo body carries from as shown, the clamped total and the reason', () => {
  assert.deepEqual(undoBody(2, 1, '  Tapped twice '), { from: 2, total: 1, reason: 'Tapped twice' });
  assert.deepEqual(undoBody(2, 7, 'Wrong ticket'), { from: 2, total: 2, reason: 'Wrong ticket' });
  assert.deepEqual(undoBody(3, -1, 'Wrong ticket'), { from: 3, total: 0, reason: 'Wrong ticket' });
  assert.deepEqual(Object.keys(undoBody(1, 0, 'abc')), ['from', 'total', 'reason']);
});

test('an undo updates the door in place', () => {
  const page: CheckInEventPage = { event: EVENT, guests: [riya, arjun] };
  const one = afterUndo(page, { id: 'b1', name: 'Riya Sharma', quantity: 2, admitted: 1, checkedInAt: riya.checkedInAt });
  assert.equal(one.event.in, 85);
  assert.equal(one.guests[0]!.admitted, 1);
  assert.equal(one.guests[0]!.by, 'Divya N.'); // the answer has no `by`; the row keeps it
  const none = afterUndo(page, { id: 'b2', name: 'Arjun Nair', quantity: 4, admitted: 0, checkedInAt: null });
  assert.equal(none.event.in, 83);
  assert.deepEqual(none.guests.map((g) => g.id), ['b1']);
  assert.equal(afterUndo(page, { ...riya, id: 'nope' }), page);
});

test('door rows, head and lines', () => {
  assert.equal(rate(0, 0), '–');
  assert.equal(rate(120, 86), '72%');
  const open = doorRow(EVENT, Date.parse('2026-12-18T19:00:00Z')); // 3 hours after the end is 19:30Z
  assert.equal(open.sub, 'The Daily Grind · doors open');
  assert.deepEqual(open.figure, { value: '72%', label: '86 of 120' });
  assert.equal(doorRow(EVENT, Date.parse('2026-12-20T00:00:00Z')).sub, 'The Daily Grind · closed Sat 19 Dec'); // shut 1 AM India
  assert.deepEqual(doorHead(EVENT), { big: '86', sub: 'in of 120 booked · 72%' });
  assert.equal(guestSub(riya, EVENT.startsAt), '2 of 2 · 7:04 PM · Divya N.');
  assert.equal(guestSub(arjun, EVENT.startsAt), '3 of 4 · 6:58 PM');
  assert.equal(undoLine(riya, EVENT.startsAt), '2 of 2 let in at 7:04 PM by Divya N.');
  assert.equal(clock('2026-12-19T13:00:00Z', EVENT.startsAt), 'Sat 19 Dec · 6:30 PM'); // another India day
  assert.equal(clock(null, EVENT.startsAt), null);
});

test('slot holds', () => {
  const h: StaffSlotHold = { id: 'c', hostId: 'h', venue: 'Smash Arena', station: 'Court 2', person: 'Riya', start: '2026-12-23T12:30:00Z', count: 1, holdEndsAt: '', minutesLeft: 4 };
  assert.equal(slotSub(h), 'Smash Arena · Court 2 · Wed 23 Dec · 6:00 PM');
  assert.equal(slotSub({ ...h, count: 2 }), 'Smash Arena · Court 2 · Wed 23 Dec · 6:00 PM · 2 stations');
  assert.deepEqual(holdFigure(h), { value: '4 min', label: 'left' });
  assert.deepEqual(holdFigure({ ...h, minutesLeft: -1 }), { value: '0 min', label: 'left' });
  assert.deepEqual(alertTag({ state: 'waiting' } as never), { text: 'Waiting', tone: 'act' });
  assert.deepEqual(releaseBody(' Stuck hold '), { reason: 'Stuck hold' });
  assert.equal(isUuid(EVENT.id), true);
  assert.equal(isUuid('../x'), false);
});
