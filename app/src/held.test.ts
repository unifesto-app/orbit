import assert from 'node:assert/strict';
import { test } from 'node:test';

import { holdable } from './held.ts';

test('a new value is everyone’s at once, unless it’s held', () => {
  const place = holdable('Pune');
  place.set('Hyderabad');
  assert.deepEqual([place.now(), place.settled()], ['Hyderabad', 'Hyderabad']);
});

test('held, only what says it goes on; the rest follow once it’s let go, to the last one set', () => {
  const place = holdable('Pune');
  let told = 0;
  place.listen(() => told++);
  place.hold();
  place.set('Hyderabad');
  place.set('Vijayawada');
  assert.deepEqual([place.now(), place.settled(), told], ['Vijayawada', 'Pune', 2]);
  place.letGo();
  assert.deepEqual([place.now(), place.settled(), told], ['Vijayawada', 'Vijayawada', 3]);
  place.set('Delhi');
  assert.equal(place.settled(), 'Delhi');
});

test('let go with nothing new, no one’s told', () => {
  const place = holdable('Pune');
  let told = 0;
  const stop = place.listen(() => told++);
  place.hold();
  place.letGo();
  assert.equal(told, 0);
  stop();
  place.set('Delhi');
  assert.equal(told, 0);
});
