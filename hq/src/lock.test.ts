import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LOCK_AFTER_MS, mustUnlock } from './lock.ts';

test('locks at launch and after a minute away, not after a quick switch', () => {
  assert.equal(mustUnlock(null), true);
  assert.equal(mustUnlock(0), false);
  assert.equal(mustUnlock(LOCK_AFTER_MS - 1), false);
  assert.equal(mustUnlock(LOCK_AFTER_MS), true);
  assert.equal(mustUnlock(10 * LOCK_AFTER_MS), true);
});
