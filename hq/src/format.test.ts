import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changeOf } from './format.ts';

test('no pill without a last week to compare', () => {
  assert.equal(changeOf(5, null), null);
  assert.equal(changeOf(5, undefined), null);
  assert.equal(changeOf(5, 0), null);
});

test('up, down and flat, rounded, with a real minus sign', () => {
  assert.deepEqual(changeOf(112, 100), { text: '+12%', dir: 'up' });
  assert.deepEqual(changeOf(96, 100), { text: '−4%', dir: 'down' });
  assert.equal(changeOf(96, 100)?.text.charCodeAt(0), 0x2212);
  assert.deepEqual(changeOf(1005, 1000), { text: '+1%', dir: 'up' }); // 0.5 rounds up
  assert.deepEqual(changeOf(100, 100), { text: '0%', dir: 'flat' });
  assert.deepEqual(changeOf(9999, 10000), { text: '0%', dir: 'flat' }); // -0.01% rounds to -0, shown as 0%
});

test('a huge rise is capped at +999%', () => {
  assert.deepEqual(changeOf(1000, 1), { text: '+999%', dir: 'up' });
  assert.deepEqual(changeOf(0, 100), { text: '−100%', dir: 'down' });
});
