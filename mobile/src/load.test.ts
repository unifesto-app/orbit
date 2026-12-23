// Pins when a screen's last good answer came (load.ts's asOf), for "No signal · As of 6:40 PM".
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { asOf, forget, type Got, nothing, settle } from './load.ts';

const ok = <T>(data: T) => ({ ok: true as const, data });
const offline = { ok: false as const, status: 0, error: { error: 'offline', message: 'm' } };
const six40 = new Date('2026-12-23T13:10:00Z');

test('nothing loaded has no time', () => {
  assert.equal(asOf(nothing, 'a'), null);
});

test('the time survives a failed reload', () => {
  const g = settle(nothing as Got<number>, 'a', ok(1), six40);
  assert.equal(asOf(g, 'a'), six40);
  assert.equal(asOf(settle(g, 'a', offline, new Date()), 'a'), six40);
});

test('a good reload moves the time on', () => {
  const later = new Date('2026-12-23T13:20:00Z');
  assert.equal(asOf(settle(settle(nothing as Got<number>, 'a', ok(1), six40), 'a', ok(2), later), 'a'), later);
});

test('a new key forgets it, even while the old data is kept', () => {
  const g = forget(settle(nothing as Got<number>, 'a', ok(1), six40));
  assert.equal(asOf(g, 'b'), null);
  assert.equal(asOf(settle(g, 'b', offline), 'b'), null); // the new key failed: no time of its own
  assert.equal(asOf(g, null), null);
});

test('each failure is its own error, so a screen sees a second identical one', () => {
  const g = settle(nothing as Got<number>, 'a', ok(1), six40);
  const one = settle(g, 'a', offline);
  const two = settle(one, 'a', offline);
  assert.notEqual(one.last?.error, two.last?.error);
  assert.deepEqual(one.last?.error, two.last?.error);
  assert.equal(asOf(two, 'a'), six40);
});
