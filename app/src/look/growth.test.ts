import assert from 'node:assert/strict';
import { test } from 'node:test';

import { overSpot, partWay } from './growth.ts';

const phone = { width: 402, height: 874, top: 58, bottom: 12, side: 12 };
const button = { left: 20, top: 66, width: 134, height: 44 };

test('it opens over the button, 12 from the sides, as location-open has it', () => {
  assert.deepEqual(overSpot(button, { width: 378, height: 491 }, 8, 12, phone), { left: 12, top: 58, width: 378, height: 491 });
});

test('on a tablet it starts 12 out from the button, beside the tabs', () => {
  const tablet = { width: 800, height: 1280, top: 24, bottom: 12, side: 12 };
  assert.deepEqual(overSpot({ left: 128, top: 36, width: 134, height: 44 }, { width: 480, height: 447 }, 12, 12, tablet), { left: 116, top: 24, width: 480, height: 447 });
});

test('from a row it stands 20 over it, and goes up where the foot is near', () => {
  const row = { left: 20, top: 270, width: 362, height: 60 };
  assert.equal(overSpot(row, { width: 378, height: 491 }, 20, 12, phone).top, 250);
  assert.equal(overSpot({ ...row, top: 700 }, { width: 378, height: 491 }, 20, 12, phone).top, 874 - 12 - 491);
});

test('too tall for the screen, it fills it and no more', () => {
  assert.deepEqual(overSpot(button, { width: 378, height: 4000 }, 8, 12, phone), { left: 12, top: 58, width: 378, height: 804 });
  assert.deepEqual(overSpot({ ...button, top: 500 }, { width: 378, height: 4000 }, 8, 12, phone), { left: 12, top: 58, width: 378, height: 804 });
});

test('a button near the right edge, as a star is, never takes it off the screen', () => {
  assert.equal(overSpot({ left: 340, top: 300, width: 44, height: 44 }, { width: 378, height: 300 }, 8, 12, phone).left, 12);
  assert.equal(overSpot({ left: 700, top: 300, width: 44, height: 44 }, { width: 480, height: 300 }, 8, 12, { ...phone, width: 800 }).left, 800 - 12 - 480);
});

test('with nothing to grow from it stands at the top', () => {
  assert.deepEqual(overSpot(null, { width: 378, height: 491 }, 8, 12, phone), { left: 12, top: 58, width: 378, height: 491 });
});

test('a screen narrower than the panel still has its edges', () => {
  assert.equal(overSpot(button, { width: 378, height: 491 }, 8, 12, { ...phone, width: 320 }).width, 296);
});

test('part of the way', () => {
  const a = { left: 0, top: 10, width: 100, height: 40 };
  const b = { left: 10, top: 0, width: 200, height: 440 };
  assert.deepEqual(partWay(a, b, 0), a);
  assert.deepEqual(partWay(a, b, 0.5), { left: 5, top: 5, width: 150, height: 240 });
  assert.deepEqual(partWay(a, b, 1), b);
});
