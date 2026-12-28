import assert from 'node:assert/strict';
import { test } from 'node:test';

import { admitBody, admitTotal, afterFail, bump, cardText, countLine, fresh, fromScan, idLine, inLine, left, noSignal, offlineAfter, refused, rowLine, scanFailed, stateLine, toneOf, tooLong, withLine } from './door.ts';

const g = (quantity: number, admitted: number, name: string | null = 'Meera Pillai') => ({ id: 'b1', name, quantity, admitted, checkedInAt: admitted ? '2026-11-26T13:42:00Z' : null });

test('a ticket for one is in on the scan, Undo back to nobody', () => {
  assert.deepEqual(fromScan({ result: 'in', guest: g(1, 1) }), { kind: 'in', guest: g(1, 1), before: 0 });
  assert.equal(inLine(g(1, 1)), 'Meera is in');
});

test('a group asks how many, up to the seats still out', () => {
  assert.equal(fromScan({ result: 'ask', guest: g(4, 1) }).kind, 'ask');
  assert.equal(left(g(4, 1)), 3);
  assert.equal(left(g(4, 4)), 0);
  assert.equal(inLine(g(4, 3)), 'Meera + 2 · 3 of 4 in');
});

test('another door changed it: asked again, or Already in once everyone is', () => {
  assert.deepEqual(fresh(g(4, 2), true), { kind: 'ask', guest: g(4, 2), again: true });
  assert.deepEqual(fresh(g(4, 4), true), { kind: 'already', guest: g(4, 4), by: null });
});

test('refusals keep the API message; only Too early is amber, only unknown offers Find', () => {
  const r = fromScan({ result: 'unknown', message: 'No ticket matches this.' });
  assert.deepEqual(r, { kind: 'no', word: 'Not an Orbit ticket', message: 'No ticket matches this.', amber: false, find: true });
  assert.equal((refused('early', 'x') as { amber: boolean }).amber, true);
  assert.equal((refused('hostClosed', 'x') as { word: string }).word, 'Not let in');
});

test('counts move with each admit and undo, never below zero', () => {
  assert.deepEqual(bump({ booked: 31, in: 3 }, 0, 2), { booked: 31, in: 5 });
  assert.deepEqual(bump({ booked: 31, in: 1 }, 3, 0), { booked: 31, in: 0 });
});

test('Find rows say where a ticket stands', () => {
  assert.equal(stateLine(g(2, 0)), 'Not in yet');
  assert.equal(stateLine(g(2, 1)), '1 of 2 in');
  assert.equal(stateLine(g(2, 2, null)), 'In');
});

test('admitTotal never goes past the ticket', () => {
  assert.equal(admitTotal(g(4, 1), 2), 3);
  assert.equal(admitTotal(g(4, 3), 5), 4);
});

test('a QR over 64 characters is no Orbit ticket, never sent; a 400 reads the same', () => {
  assert.equal(tooLong('x'.repeat(65))?.kind, 'no');
  assert.equal((tooLong('x'.repeat(65)) as { word: string }).word, 'Not an Orbit ticket');
  assert.equal(tooLong('RZ7Q-2M9X'), null);
  assert.equal((scanFailed({ error: 'invalid', message: 'x' }) as { word: string }).word, 'Not an Orbit ticket');
  assert.equal((scanFailed({ error: 'offline', message: 'Can’t reach Orbit.' }) as { retry?: boolean }).retry, true);
});

test('a failed admit or undo: changed asks again, a refusal shows, anything else keeps the card for a retry', () => {
  assert.deepEqual(afterFail({ error: 'changed', message: 'x', guest: g(4, 2) }, 'admit'), { show: fresh(g(4, 2), true) });
  assert.deepEqual(afterFail({ error: 'ended', message: 'Closed.' }, 'undo'), { show: refused('ended', 'Closed.') });
  assert.deepEqual(afterFail({ error: 'offline', message: 'x' }, 'admit'), { retry: 'Couldn’t let them in. Try again.' });
  assert.deepEqual(afterFail({ error: 'hostClosed', message: 'x' }, 'undo'), { retry: 'Couldn’t undo. Try again.' });
  assert.deepEqual(afterFail({ error: 'server', message: 'x' }, 'admit'), { retry: 'Couldn’t let them in. Try again.' });
});

test('each answer has its colour: Lilac in, amber already, early and no signal, red refused', () => {
  assert.equal(toneOf(fromScan({ result: 'in', guest: g(1, 1) })), 'in');
  assert.equal(toneOf(fromScan({ result: 'ask', guest: g(4, 0) })), 'in');
  assert.equal(toneOf(fromScan({ result: 'already', guest: g(1, 1), by: null })), 'amber');
  assert.equal(toneOf(refused('early', 'x')), 'amber');
  assert.equal(toneOf(scanFailed({ error: 'offline', message: 'x' })), 'amber');
  assert.equal(toneOf(scanFailed({ error: 'server', message: 'x' })), 'amber');
  for (const r of ['unknown', 'wrongEvent', 'cancelled', 'ended', 'hostClosed']) assert.equal(toneOf(refused(r, 'x')), 'red');
  assert.equal(toneOf(scanFailed({ error: 'invalid', message: 'x' })), 'red');
});

test('a failed scan keeps an amber card to scan again', () => {
  const s = scanFailed({ error: 'offline', message: 'Can’t reach Orbit.' });
  assert.deepEqual(cardText(s, String), { word: 'Couldn’t check this ticket', line: 'No signal. Scan again once it’s back.' });
  assert.equal(toneOf(s), 'amber');
  assert.equal((s as { retry?: boolean }).retry, true);
  assert.equal((scanFailed({ error: 'server', message: 'Something went wrong.' }) as { message: string }).message, 'Something went wrong.');
});

test('a failed Let in keeps its card: no new card, a retry line, and the retry sends the same from and total', () => {
  const card = fresh(g(4, 1)); // How many are here? for a group with 1 in
  const guest = (card as { guest: ReturnType<typeof g> }).guest;
  const sent = admitBody(guest, 2);
  assert.deepEqual(sent, { from: 1, total: 3 });
  const after = afterFail({ error: 'offline', message: 'x' }, 'admit');
  assert.deepEqual(after, { retry: 'Couldn’t let them in. Try again.' });
  assert.ok(!('show' in after)); // the card stays as it was
  assert.deepEqual(admitBody(guest, 2), sent);
});

test('No signal sets on a request with no answer and clears on the next that gets one', () => {
  assert.equal(offlineAfter({ ok: false, error: { error: 'offline' } }), true);
  assert.equal(offlineAfter({ ok: true }), false);
  assert.equal(offlineAfter({ ok: false, error: { error: 'server' } }), false);
  assert.equal(offlineAfter({ ok: false, error: { error: 'unknown' } }), false);
});

test('the head: in of booked, and No signal while the last request failed', () => {
  assert.equal(countLine({ booked: 33, in: 20 }, false), '20 of 33 in');
  assert.equal(countLine({ booked: 33, in: 20 }, true), '20 of 33 in · No signal');
  assert.equal(countLine(null, true), 'No signal');
  assert.equal(countLine(null, false), '');
});

test('card words as the Scan board has them', () => {
  assert.deepEqual(cardText(fromScan({ result: 'in', guest: g(1, 1) }), String), { word: 'Meera is in', line: 'Meera Pillai · 1 ticket' });
  assert.deepEqual(cardText({ kind: 'in', guest: g(4, 3), before: 0 }, String), { word: 'Meera + 2 · 3 of 4 in', line: 'Meera Pillai' });
  assert.deepEqual(cardText(fresh(g(4, 0)), String), { word: 'How many are here?', line: 'Meera Pillai · 4 tickets, none in yet' });
  assert.equal(cardText(fresh(g(4, 2), true), String).line, 'Meera Pillai · 4 tickets, 2 in · changed at another door');
  assert.equal(cardText({ kind: 'already', guest: g(1, 1), by: 'Riya Shah' }, () => '8:12 PM').line, 'Meera Pillai · in at 8:12 PM, by Riya Shah');
  assert.equal(cardText({ kind: 'already', guest: g(4, 4), by: null }, () => '8:12 PM').line, 'Meera Pillai · all 4 in · first at 8:12 PM');
  assert.equal(rowLine(g(4, 2)), '4 tickets · 2 of 4 in');
  assert.equal(rowLine(g(1, 0)), '1 ticket · Not in yet');
});

test('an event with an age says to check ID where someone is let in, and nowhere else', () => {
  const cards = [fromScan({ result: 'in', guest: g(1, 1) }), fresh(g(4, 0)), fresh(g(4, 4)), refused('early', 'x')];
  assert.deepEqual(cards.map((s) => idLine(s, 21)), ['21+ · check ID', '21+ · check ID', undefined, undefined]);
  assert.equal(idLine(cards[0]!, 18), '18+ · check ID');
  for (const none of [null, undefined]) assert.equal(idLine(cards[0]!, none), undefined);
});

test('who a fest’s booker is bringing: on How many are here?, Already in and the Find row', () => {
  const named = (admitted: number) => ({ ...g(3, admitted), names: ['Asha', 'Ravi'] });
  assert.equal(withLine(fresh(named(0))), 'With Asha, Ravi');
  assert.equal(withLine(fresh(named(3))), 'With Asha, Ravi');
  assert.equal(withLine({ kind: 'in', guest: named(3), before: 0 }), undefined);
  assert.equal(withLine(fresh(g(3, 0))), undefined);
  assert.equal(rowLine(named(0)), '3 tickets · Not in yet · with Asha, Ravi');
  assert.equal(rowLine({ ...g(1, 0), names: [] }), '1 ticket · Not in yet');
});

test('a hackathon team’s guest: the team on every card and Find row, and on its lead’s the seats nobody claimed', () => {
  const of = (admitted: number, team: object) => ({ ...g(1, admitted), team: { name: 'Bit Happens', lead: false, open: 0, ...team } });
  const mate = of(1, {});
  assert.equal(withLine(fromScan({ result: 'in', guest: mate })), 'Bit Happens');
  assert.equal(withLine(fresh(mate)), 'Bit Happens');
  assert.equal(withLine(fromScan({ result: 'in', guest: of(1, { lead: true, open: 2 }) })), 'Bit Happens · 2 seats not claimed: each teammate needs their own ticket');
  assert.equal(rowLine(of(0, { lead: true, open: 1 })), '1 ticket · Not in yet · Bit Happens · 1 seat not claimed: each teammate needs their own ticket');
  assert.equal(rowLine(of(0, { lead: true })), '1 ticket · Not in yet · Bit Happens');
  assert.equal(withLine(refused('early', 'x')), undefined);
});

test('the counts keep the event’s age as people come in', () => {
  assert.deepEqual(bump({ booked: 4, in: 0, minAge: 21 }, 0, 1), { booked: 4, in: 1, minAge: 21 });
});
