import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutOf } from './window.ts';

test('the layout follows the window: a phone under 600, a portrait tablet to 999, landscape from 1000', () => {
  assert.deepEqual(layoutOf(390), { layout: 'phone', margin: 20, content: 390 });
  assert.equal(layoutOf(599).layout, 'phone');
  assert.deepEqual(layoutOf(600), { layout: 'portrait', margin: 40, content: 600 });
  assert.equal(layoutOf(999).layout, 'portrait');
  assert.equal(layoutOf(1000).layout, 'landscape');
  // The board's 1194: past the rail's 72 and the margin's 40, content runs from 112 to 1154.
  assert.deepEqual(layoutOf(1194), { layout: 'landscape', margin: 40, content: 1122 });
});
