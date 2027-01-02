import assert from 'node:assert/strict';
import { test } from 'node:test';

import { slideAt } from './slide.ts';

test('each letter is where it is drawn', () => {
  const at = (i: number) => 7 + (i * (632 - 14)) / 21;
  for (let i = 0; i < 22; i++) assert.equal(slideAt(at(i), 632, 22, 14), i);
});

test('past the ends it stays on them', () => {
  assert.equal(slideAt(-40, 632, 22, 14), 0);
  assert.equal(slideAt(700, 632, 22, 14), 21);
});

test('before it has a height nothing breaks', () => {
  assert.equal(slideAt(0, 0, 22, 14), 0);
});
