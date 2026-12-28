import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SlotClaim } from '@orbit/contract';

import { admitFailed, admitTotal, cardText, codeOf, codeReady, fromScan, left, letIn, scanFailed, type Shown, tooLong, toneOf } from './checkin.ts';

const t = (hm: string, day = '09') => new Date(`2026-12-${day}T${hm}:00+05:30`).toISOString();
const now = Date.parse(t('18:30'));
const stations = [{ id: 'pc', unit: 'PC' }, { id: 'ps5', unit: 'PS5' }, { id: 'f', unit: 'pitch' }];
const claim = (o: Partial<SlotClaim> = {}): SlotClaim => ({
  id: 'c1', stationId: 'pc', kind: 'booking', status: 'paid', count: 4, start: t('18:30'), end: t('20:30'), who: 'Ananya Rao', why: null, admitted: 0,
  checkedInAt: null, checkedInBy: null, releasedAt: null, holdEndsAt: null, ...o,
});
const says = (s: Shown) => [cardText(s, stations).word, cardText(s, stations).line, toneOf(s)];
const scan = (data: unknown) => says(fromScan(data, now));

test('in on the scan: one, or a pitch booked whole', () => {
  assert.deepEqual(scan({ result: 'in', claim: claim({ stationId: 'ps5', who: 'Zoya Khan', count: 1, admitted: 1, end: t('19:30') }) }), ['Zoya is in', '1 PS5 · till 7:30 PM', 'in']);
  assert.deepEqual(scan({ result: 'in', claim: claim({ stationId: 'f', who: null, count: 1, admitted: 1, end: t('20:00') }) }), ['Someone is in', '1 pitch · till 8 PM', 'in']);
  assert.deepEqual(scan({ result: 'in', claim: claim({ stationId: 'f', count: 2, admitted: 2 }) }), ['Ananya is in', '2 pitches · till 8:30 PM', 'in']);
});

test('several are asked how many, then the count that is in', () => {
  assert.deepEqual(scan({ result: 'ask', claim: claim({ admitted: 2 }) }), ['How many are here?', 'Ananya Rao · 4 PCs, 2 in already', 'in']);
  assert.deepEqual(scan({ result: 'ask', claim: claim() }), ['How many are here?', 'Ananya Rao · 4 PCs, none in yet', 'in']);
  const c = claim({ admitted: 1 });
  assert.equal(left(c), 3);
  assert.deepEqual([admitTotal(c, 1), admitTotal(c, 3), admitTotal(c, 9)], [2, 4, 4]); // from the claim's own count, never past it
  assert.deepEqual(says(letIn(c, 4, claim({ admitted: 4 }))), ['Ananya · 4 of 4 in', '4 PCs · till 8:30 PM', 'in']);
  assert.equal(says(letIn(c, 3, { odd: true }))[0], 'Ananya · 3 of 4 in'); // a 200 this app can't read still let them in
});

test('already in: the first arrival, and who let them in', () => {
  const c = claim({ who: 'Sana Khan', count: 2, admitted: 2, checkedInAt: t('18:12'), checkedInBy: 'Arjun Kumar' });
  assert.deepEqual(scan({ result: 'already', claim: c }), ['Already in', 'Sana Khan · 2 PCs · in at 6:12 PM, by Arjun', 'amber']);
  assert.equal(scan({ result: 'already', claim: { ...c, checkedInBy: null } })[1], 'Sana Khan · 2 PCs · in at 6:12 PM');
});

test('the count is left out until the day has loaded', () => {
  assert.equal(cardText({ kind: 'in', claim: claim() }, []).line, 'till 8:30 PM');
  assert.equal(cardText({ kind: 'ask', claim: claim() }, []).line, 'Ananya Rao · 4 booked, none in yet');
});

test('refusals: their word, and the API message where there is nothing better', () => {
  const no = (result: string, at?: string) => scan({ result, message: 'M.', ...(at && { at }) });
  assert.deepEqual(no('early', t('20:00')), ['Too early', 'Starts 8:00 PM · check-in from 7:45', 'amber']);
  assert.deepEqual(no('early', t('20:00', '10')), ['Too early', 'Starts Thu 10 Dec, 8:00 PM · check-in from 7:45', 'amber']);
  assert.deepEqual(no('early'), ['Too early', 'M.', 'amber']);
  assert.deepEqual(no('wrongVenue'), ['Not for this venue', 'M.', 'red']);
  assert.deepEqual(no('refunded'), ['Refunded', 'This booking isn’t valid.', 'red']);
  assert.deepEqual(no('released', t('18:45')), ['Released', 'Let go as a no-show at 6:45 PM.', 'red']);
  assert.deepEqual(no('released'), ['Cancelled', 'This booking isn’t valid.', 'red']);
  assert.deepEqual(no('ended', t('18:00')), ['This booking has ended', 'It ran till 6:00 PM.', 'red']);
  assert.deepEqual(no('ended', t('18:00', '08')), ['This booking has ended', 'It ran till Tue 8 Dec, 6:00 PM.', 'red']);
  assert.deepEqual(no('ended'), ['This booking has ended', undefined, 'red']); // never said twice
  assert.deepEqual(no('unknown'), ['Not an Orbit ticket', 'M.', 'red']);
});

test('an answer this app can’t read is a safe card', () => {
  assert.deepEqual(scan({ result: 'banned', message: 'Not today.' }), ['Couldn’t check this ticket', 'Not today.', 'amber']);
  for (const odd of [null, 'x', { result: 'in' }]) assert.deepEqual(scan(odd), ['Couldn’t check this ticket', undefined, 'amber']);
});

test('a scan that failed: 400 is no ticket, the rest can be scanned again', () => {
  const f = (status: number, error: string) => scanFailed({ status, error: { error, message: 'M.' } });
  assert.equal(says(f(400, 'invalid'))[0], 'Not an Orbit ticket');
  assert.deepEqual(f(0, 'offline'), { kind: 'no', word: 'Couldn’t check this ticket', line: 'Scan again once the signal’s back.', amber: true, retry: true });
  assert.equal(says(scanFailed({ status: 0, error: { error: 'offline', message: 'M.' } }, true))[1], 'Try again once the signal’s back.'); // typed: nothing to scan
  for (const x of [f(500, 'server'), f(409, 'hostClosed'), f(404, 'notFound')]) assert.deepEqual(x, { kind: 'no', word: 'Couldn’t check this ticket', line: 'M.', amber: true, retry: true });
  assert.equal(tooLong('x'.repeat(64)), null);
  assert.equal(says(tooLong('x'.repeat(65))!)[0], 'Not an Orbit ticket');
});

test('a Let in that failed keeps its card, unless it was refused', () => {
  const f = (status: number, error: string, message = 'M.') => admitFailed({ status, error: { error, message } }, now);
  for (const x of [f(0, 'offline'), f(500, 'server'), f(404, 'notFound')]) assert.deepEqual(x, { retry: 'Couldn’t let them in. Try again.' });
  const word = (x: ReturnType<typeof f>) => 'show' in x && says(x.show);
  assert.deepEqual(word(f(409, 'ended')), ['This booking has ended', undefined, 'red']);
  assert.deepEqual(word(f(409, 'released', 'Released as a no-show.')), ['Released', 'Let go as a no-show.', 'red']);
  assert.deepEqual(word(f(409, 'released', 'Cancelled: not valid.')), ['Cancelled', 'This booking isn’t valid.', 'red']);
  assert.deepEqual(word(f(409, 'hostClosed')), ['Couldn’t check this ticket', 'M.', 'amber']);
});

test('a typed code: spaces, dashes and lower case are fine, 8 characters turn Check in on', () => {
  assert.equal(codeOf(' k7mp-2xq9 '), 'K7MP2XQ9');
  assert.deepEqual(['K7MP2XQ9', 'k7mp 2xq9', 'K7MP2XQ', 'K7MP2XQ99', 'K7MP2XQ!', ''].map(codeReady), [true, true, false, false, false, false]);
});
