import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BLOOM_END, bloomLayers, fit, lights, markWidth, slowRise } from './motion.ts';

test('the letters light in turn and the last is lit as the time is up', () => {
  const all = [0, 1, 2, 3, 4].map(lights);
  assert.deepEqual([all[0]![0], all[4]![1]], [0, 1]);
  all.slice(1).forEach(([from], i) => assert.ok(from > all[i]![0] && from < all[i]![1], `letter ${i + 1}`));
});

test('the first frame is the size the phone’s own picture is, and the mark goes no bigger than drawn', () => {
  assert.deepEqual(markWidth(402, 'ios'), { drawn: 240, native: 240 });
  assert.deepEqual(markWidth(669, 'ios'), { drawn: 240, native: 240 }); // an open Duo is a phone
  assert.deepEqual(markWidth(360, 'android'), { drawn: 240, native: 144 });
  assert.deepEqual(markWidth(1280, 'android'), { drawn: 320, native: 144 });
  assert.equal(slowRise(874), 157);
  for (const h of [678, 760, 800]) assert.ok(h / 2 - slowRise(h) - 215 / 2 > 24, `off the top at ${h}`);
});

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
