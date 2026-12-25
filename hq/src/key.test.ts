import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NewBroadcast, StaffRefund } from '@orbit/contract';

import { done, keyFor, payoutTarget, refundTarget, spent, uuid } from './key.ts';

test('uuid: a v4 the contract takes as a key, version 4 and variant 10xx, a new one each time', () => {
  const keys = Array.from({ length: 2000 }, uuid);
  for (const k of keys) {
    assert.match(k, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(StaffRefund.safeParse({ amountPaise: 1, reason: 'Event moved', key: k }).success, k);
  }
  assert.ok(NewBroadcast.safeParse({ type: 'news', segment: { all: true }, channels: [], title: 'T', text: 'T', key: keys[0] }).success);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(StaffRefund.safeParse({ amountPaise: 1, reason: 'Event moved', key: 'not-a-key' }).success, false);
});

test('spent: a new key after a 2xx that read or keyUsed; the same one after a refusal, no answer, a server error or an unread 2xx', () => {
  assert.equal(spent({ ok: true }), true);
  assert.equal(spent({ ok: false, error: { error: 'keyUsed' } }), true);
  for (const error of ['tooMuch', 'offline', 'server', 'notPaid']) assert.equal(spent({ ok: false, error: { error } }), false, error);
});

test('keyFor: the same key for a target till done, one per target; a new one after done', () => {
  const a = keyFor('refund:p1');
  assert.equal(keyFor('refund:p1'), a); // a press after a lost answer, or the page left and come back to
  const b = keyFor('payout:e1:50000');
  assert.notEqual(b, a);
  assert.notEqual(keyFor('payout:e1:30000'), b); // another amount is another payout
  done('refund:p1');
  const c = keyFor('refund:p1');
  assert.notEqual(c, a);
  assert.equal(keyFor('payout:e1:50000'), b); // done is the target's alone
  done('nothing:here'); // a target with no key: nothing to do
});

test('targets carry what the page read as left (API33): the same read keeps the key, a read after one landed makes a new one', () => {
  assert.equal(refundTarget('p1', 90_000), 'refund:p1:90000');
  assert.equal(payoutTarget('e1', 50_000, 90_000), 'payout:e1:50000:90000');
  const a = keyFor(refundTarget('p9', 90_000));
  assert.equal(keyFor(refundTarget('p9', 90_000)), a); // a press after a lost answer, no read since
  assert.notEqual(keyFor(refundTarget('p9', 40_000)), a); // read again: 500 of it went back unseen
  const b = keyFor(payoutTarget('e9', 50_000, 90_000));
  assert.notEqual(keyFor(payoutTarget('e9', 50_000, 40_000)), b);
});
