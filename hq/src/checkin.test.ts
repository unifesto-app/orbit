import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CheckInEvent, CheckInEventPage, StaffSlotHold } from '@orbit/contract';

import { afterUndo, alertTag, seenAgain, shownDoor, clock, doorHead, doorRow, guestSub, holdFigure, isUuid, rate, releaseBody, slotSub, stayIn, stayOf, undoBody, undoLabel, undoLine, undoReady } from './checkin.ts';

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
  assert.equal(stayIn(Number.NaN, 3), 3); // unreadable: nobody leaves
  assert.equal(stayIn(Infinity, 3), 3);
  assert.equal(stayIn(-Infinity, 3), 3);
  assert.equal(stayOf('9', 2, 0), 2);
  assert.equal(stayOf('-1', 2, 0), 1); // only digits are read
  assert.equal(stayOf('', 2, 1), 1); // cleared: the value stays
  assert.equal(stayOf('٣', 4, 1), 1); // native digits aren't read
  assert.equal(stayOf('abc', 4, 9), 4); // the kept value is still clamped
  assert.equal(stayOf('9'.repeat(400), 2, 0), 2); // a long paste reads its last digit, clamped to from
  assert.equal(stayOf('1'.repeat(399) + '3', 12, 0), 12); // its last two for a two-digit from: 13, clamped
  assert.equal(stayOf('10', 2, 1), 0); // a keystroke after the 1 replaces it
  assert.equal(stayOf('12', 2, 1), 2);
  assert.equal(stayOf('105', 12, 10), 5); // two digits kept for 12: "05"
  assert.equal(stayOf('1', 2, 0), 1);
});

test('undo is ready only when someone leaves', () => {
  assert.equal(undoReady(2, 1), true);
  assert.equal(undoReady(2, 2), false);
  assert.equal(undoReady(2, 9), false);
  assert.equal(undoReady(0, 0), false);
  assert.equal(undoReady(2, Number.NaN), false);
  assert.equal(undoLabel(2, 2), 'Undo'); // nobody leaves (the button is off)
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
  const same = afterUndo(page, { id: 'b1', name: 'Riya Sharma', quantity: 2, admitted: 2, checkedInAt: riya.checkedInAt }); // a no-op answer (a retry)
  assert.equal(same.event.in, 86);
  assert.deepEqual(same.guests, page.guests);
});

test('the door as shown, and the sheet after a refusal', () => {
  const read: CheckInEventPage = { event: EVENT, guests: [riya, arjun] };
  const edited = afterUndo(read, { ...arjun, admitted: 1 });
  assert.equal(shownDoor(read, { base: read, now: edited }), edited);
  const fresh: CheckInEventPage = { event: { ...EVENT, in: 85 }, guests: [{ ...riya, admitted: 1 }, arjun] };
  assert.equal(shownDoor(fresh, { base: read, now: edited }), fresh); // a newer read drops the edits
  assert.equal(shownDoor(null, null), null);
  // Count moved: the sheet shows the re-read's count, and sends it as from.
  const again = seenAgain(riya, fresh)!;
  assert.equal(again.admitted, 1);
  assert.equal(undoBody(again.admitted, 0, 'Wrong ticket').from, 1);
  // A stay picked against the old count (2 of 2, stay 1) is now at the new from: Undo is off.
  assert.equal(undoReady(again.admitted, 1), false);
  assert.equal(undoLabel(again.admitted, 1), 'Undo');
  // Guest gone: nobody to show.
  assert.equal(seenAgain(riya, { event: EVENT, guests: [arjun] }), null);
  assert.equal(seenAgain(riya, null), null);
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
