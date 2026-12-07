import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pushId, pushLabel, shouldAsk } from './pushState.ts';

test('asks staff once, while the prompt can still come up', () => {
  assert.equal(shouldAsk(true, false, 'ask'), true);
  assert.equal(shouldAsk(false, false, 'ask'), false); // no staff access
  assert.equal(shouldAsk(true, true, 'ask'), false); // asked before
  assert.equal(shouldAsk(true, false, 'on'), false);
  assert.equal(shouldAsk(true, false, 'off'), false);
});

test('the row says On only when push is on', () => {
  assert.equal(pushLabel('on'), 'On');
  assert.equal(pushLabel('ask'), 'Off');
  assert.equal(pushLabel('off'), 'Off');
});

test('the inbox id comes out of a push safely', () => {
  assert.equal(pushId({ id: 'n1', opens: null }), 'n1');
  assert.equal(pushId({ id: '' }), null);
  assert.equal(pushId({ id: 7 }), null);
  assert.equal(pushId({}), null);
  assert.equal(pushId(null), null);
  assert.equal(pushId(undefined), null);
  assert.equal(pushId('n1'), null);
});
