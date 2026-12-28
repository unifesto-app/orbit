import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gateOf, told } from './gate.ts';

const fine = { path: '/', version: '1.0.0', min: null, suspended: null, me: { deletionDue: null, termsDue: null } };
const due = '2027-01-15T00:00:00.000Z';

test('nothing in the way: signed in, signed out, or an API that doesn’t say', () => {
  assert.equal(gateOf(fine), null);
  assert.equal(gateOf({ ...fine, me: undefined }), null);
  assert.equal(gateOf({ ...fine, min: undefined, me: { deletionDue: null } }), null);
});

test('only an app older than the oldest that works must update', () => {
  assert.equal(gateOf({ ...fine, min: '1.0.0' }), null);
  assert.deepEqual(gateOf({ ...fine, min: '1.0.1' }), { is: 'update' });
  assert.equal(gateOf({ ...fine, version: '1.10.0', min: '1.9.0' }), null); // numbers, not letters
  assert.equal(gateOf({ ...fine, version: '', min: '1.9.0' }), null); // unknown never blocks
});

test('one at a time, in order', () => {
  const all = { ...fine, min: '2.0.0', suspended: 'Your account is closed.', me: { deletionDue: due, termsDue: 2 } };
  assert.equal(gateOf(all)?.is, 'update');
  assert.equal(gateOf({ ...all, min: null })?.is, 'suspended');
  assert.equal(gateOf({ ...all, min: null, suspended: null })?.is, 'deletion');
  assert.deepEqual(gateOf({ ...fine, me: { deletionDue: null, termsDue: 2 } }), { is: 'terms', version: 2 });
});

test('tickets stay in reach behind every gate, and only they do', () => {
  const all = { ...fine, min: '2.0.0', suspended: 'x', me: { deletionDue: due, termsDue: 2 } };
  for (const path of ['/ticket/abc', '/slot-ticket/abc', '/account/tickets']) assert.equal(gateOf({ ...all, path }), null, path);
  for (const path of ['/', '/event/x', '/account', '/refund/abc', '/ticket/a/b', '/slot-cancel/abc', '/slot-ticket/a/b', '/slot/abc']) assert.equal(gateOf({ ...all, path })?.is, 'update', path);
});

test('sign-in finishes first, but not on an app too old for it; Delete account works past new terms', () => {
  const asked = { ...fine, me: { deletionDue: due, termsDue: 2 } };
  assert.equal(gateOf({ ...asked, path: '/login' }), null);
  assert.equal(gateOf({ ...asked, path: '/login', min: '2.0.0' })?.is, 'update');
  const terms = { ...fine, me: { deletionDue: null, termsDue: 2 } };
  assert.equal(gateOf({ ...terms, path: '/account/delete' }), null);
  assert.equal(gateOf({ ...asked, path: '/account/delete' })?.is, 'deletion');
});

test('a suspension reads as a title and its reason', () => {
  assert.deepEqual(told('Your account is suspended until 5 Jan: Fake bookings: 12 of them'), { title: 'Your account is suspended until 5 Jan', line: 'Fake bookings: 12 of them' });
  assert.deepEqual(told('Your account is closed.'), { title: 'Your account is closed' });
});
