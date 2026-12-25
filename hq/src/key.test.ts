import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NewBroadcast, StaffRefund } from '@orbit/contract';

import { spent, uuid } from './key.ts';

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
