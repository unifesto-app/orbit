import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HostOwnership } from '@orbit/contract';

import { codeSent, OWNER_DOES, ownerCall, ownerClosed, ownerEnd, ownerPill, ownerRows, ownerTitle, ownerWord } from './owner.ts';

const isha = { id: 'u-isha', name: 'Isha Menon' };
const kabir = { id: 'u-kabir', name: 'Kabir Nair' };
const LATER = '2027-01-06T10:50:00Z';
const none: HostOwnership = {
  state: 'none', from: null, to: null, why: null, at: null, until: null, decideFrom: null, mine: false, forMe: false, canStop: false,
  canAsk: false, askBlock: null, askFrom: null, admins: [], lockedUntil: null, handOverFrom: null,
};
const offered: HostOwnership = { ...none, state: 'offered', from: kabir, to: isha, at: '2026-12-30T10:50:00Z', until: '2027-01-13T10:50:00Z' };
const asked: HostOwnership = { ...none, state: 'asked', from: kabir, to: isha, why: 'unreachable', at: '2026-12-30T10:50:00Z', decideFrom: LATER };

test('each step goes to its own route; closing is a DELETE with no body', () => {
  assert.deepEqual(ownerCall('h', { does: 'offer', to: 'u' }), { method: 'POST', path: '/hosts/h/owner', body: { to: 'u' } });
  assert.deepEqual(ownerCall('h', { does: 'ask', why: 'left' }), { method: 'POST', path: '/hosts/h/owner/ask', body: { why: 'left' } });
  assert.deepEqual(ownerCall('h', { does: 'accept' }), { method: 'POST', path: '/hosts/h/owner/accept' });
  assert.deepEqual(ownerCall('h', { does: 'stop' }), { method: 'DELETE', path: '/hosts/h/owner' });
});

test('the owner row and the pill say when it waits on them, by first name', () => {
  assert.equal(ownerWord('hand', none), null);
  assert.equal(ownerWord('ask', none), null);
  assert.equal(ownerWord('offered', offered), 'Waiting for Isha');
  assert.equal(ownerWord('asked', asked), 'Asked Orbit');
  assert.equal(ownerWord('offer', offered), 'Waiting on you');
  assert.equal(ownerWord('stop', asked), 'Waiting on you');
  assert.equal(ownerPill('offer', offered), 'Become the owner?');
  assert.equal(ownerPill('stop', asked), 'Isha asked to be the owner');
});

test('the board’s titles and rows', () => {
  assert.equal(ownerTitle('hand', none, 'Footlights'), 'Hand over Footlights');
  assert.equal(ownerTitle('offered', offered, 'Footlights'), 'Waiting for Isha');
  assert.equal(ownerTitle('stop', asked, 'Footlights'), 'Isha Menon asked to be the owner');
  assert.deepEqual(ownerRows('offered', offered, true).map((r) => r.value), ['Wed 30 Dec, 4:20 PM', 'Wed 13 Jan']);
  assert.deepEqual(ownerRows('offer', offered, false).map((r) => `${r.label}: ${r.value}`), ['From: Kabir Nair', 'Open until: Wed 13 Jan']);
  assert.deepEqual(ownerRows('asked', asked, false).map((r) => r.label), ['Asked', 'Orbit decides', 'Payouts and bank account']);
  assert.deepEqual(ownerRows('stop', asked, true).map((r) => r.value), ['Wed 30 Dec, 4:20 PM', 'Can’t reach you', 'After Wed 6 Jan', 'On hold']);
  assert.equal(ownerRows('stop', asked, false)[1]!.value, 'Can’t reach the owner');
});

test('what it ends on: yours, or stopped, the bank with its day while it is locked', () => {
  const mine = ownerEnd({ did: 'accepted', was: offered, now: { ...none, lockedUntil: LATER }, owner: true }, 'Footlights');
  assert.equal(mine.title, 'Footlights is yours');
  assert.equal(mine.rows[1]!.value, 'From Wed 6 Jan');
  assert.equal(mine.done, 'Sign the agreement');
  const kept = ownerEnd({ did: 'stopped', was: asked, now: none, owner: true }, 'Footlights');
  assert.equal(kept.title, 'You’re still the owner');
  assert.deepEqual(kept.rows, [{ label: 'Isha’s request', value: 'Stopped' }, { label: 'Payouts and bank account', value: 'Open again' }]);
  const locked = ownerEnd({ did: 'stopped', was: asked, now: { ...none, lockedUntil: LATER }, owner: false }, 'Footlights');
  assert.equal(locked.title, 'Kabir is still the owner');
  assert.deepEqual(locked.rows.map((r) => r.value), ['Stopped', 'Open again', 'From Wed 6 Jan']);
});

test('a button says what it does, and no thanks isn’t a withdrawal', () => {
  assert.deepEqual([OWNER_DOES.offer, OWNER_DOES.ask, OWNER_DOES.accept], ['Hand over', 'Ask Orbit', 'Accept']);
  assert.equal(ownerClosed('offer'), 'You said no.');
  assert.equal(ownerClosed('offered'), 'Withdrawn.');
  assert.equal(ownerClosed('asked'), 'Withdrawn.');
});

test('where the code went', () => {
  assert.equal(codeSent('phone', '+919876541204'), 'Code sent to +91 ••••••1204');
  assert.equal(codeSent('email', 'k@example.com'), 'Code sent to k@example.com');
});
