import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutOf } from './window.ts';

test('under 700 is the phone: small Android phones, iPhones, and an iPhone Duo shut and open', () => {
  for (const width of [360, 402, 466, 599, 600, 669, 699])
    assert.deepEqual(layoutOf(width), { layout: 'phone', margin: 20, content: width, rail: false, start: 20, columns: 1 }, String(width));
});

test('from 700 the tabs are on the left and a page starts at 128; from 1000 it may have two columns', () => {
  for (const width of [700, 800, 999]) {
    const at = layoutOf(width);
    assert.deepEqual([at.layout, at.rail, at.start, at.columns, at.margin], ['portrait', true, 128, 1, 40], String(width));
  }
  for (const width of [1000, 1280]) {
    const at = layoutOf(width);
    assert.deepEqual([at.layout, at.rail, at.start, at.columns, at.margin], ['landscape', true, 128, 2, 40], String(width));
  }
});

test('the old screens have what the tabs on the left leave, so with their own 40 they start at 128 too', () => {
  for (const width of [834, 1194]) assert.equal(layoutOf(width).content, width - 88);
});
