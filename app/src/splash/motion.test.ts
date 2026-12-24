import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BLOOM_END, bloomLayers, fit } from './motion.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≉ ${b}`);

test('the logo keeps the board’s share of a phone and stops growing on a tablet', () => {
  near(fit(390, 844).logo, 240);
  near(fit(390, 844).scale, 1);
  assert.ok(fit(320, 568).logo < 320 - 40);
  for (const [w, h] of [[834, 1194], [1194, 834]] as const) assert.equal(fit(w, h).logo, 320);
});

test('the light starts small, never goes out on the way, and ends as the lit room alone', () => {
  assert.deepEqual(bloomLayers(0), [1, 0, 0]);
  assert.deepEqual(bloomLayers(BLOOM_END), [0, 1, 1]);
  let last = 0;
  for (let r = 0; r <= BLOOM_END; r += 10) {
    const [close, far, room] = bloomLayers(r);
    assert.ok(close === 1 || far === 1, `both lights part faded at ${r}`);
    assert.ok(room >= last, `the room dimmed at ${r}`);
    last = room;
  }
});
