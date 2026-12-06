import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LOCK_AFTER_MS, mustUnlock } from './lock.ts';

const away = (wall: number, mono = wall) => ({ wall, mono });

test('locks at launch and after a minute away, not after a quick switch', () => {
  assert.equal(mustUnlock(null), true);
  assert.equal(mustUnlock(away(0)), false);
  assert.equal(mustUnlock(away(LOCK_AFTER_MS - 1)), false);
  assert.equal(mustUnlock(away(LOCK_AFTER_MS)), true);
  assert.equal(mustUnlock(away(10 * LOCK_AFTER_MS)), true);
});

test('a phone clock set back while away still locks', () => {
  assert.equal(mustUnlock(away(-86_400_000, 10 * LOCK_AFTER_MS)), true); // set back a day
  assert.equal(mustUnlock(away(30_000, 10 * LOCK_AFTER_MS)), true); // set back 9.5 minutes of a 10-minute absence
  assert.equal(mustUnlock(away(10 * LOCK_AFTER_MS, 0)), true); // asleep: the monotonic clock stood still
});
