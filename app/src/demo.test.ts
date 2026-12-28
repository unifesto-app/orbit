import assert from 'node:assert/strict';
import { test } from 'node:test';

import { asDemo } from './demo.ts';

test('only the review account’s public reads go out signed in', () => {
  assert.equal(asDemo(true, 'GET', '/public/discover?lat=1'), true);
  for (const demo of [undefined, false]) assert.equal(asDemo(demo, 'GET', '/public/discover'), false);
  assert.equal(asDemo(true, 'POST', '/public/claim'), false);
  assert.equal(asDemo(true, 'GET', '/me/tickets'), false);
  assert.equal(asDemo(true, 'GET', '/public/discover', 'token'), false); // already sent with one
});
