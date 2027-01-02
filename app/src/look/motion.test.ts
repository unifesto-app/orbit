import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lasts, time } from './motion.ts';

test('no move runs over 400 ms, and none at all with less motion', () => {
  for (const [name, ms] of Object.entries(time)) {
    assert.ok(ms > 0 && ms <= 400, name);
    assert.equal(lasts(ms, false), ms);
    assert.equal(lasts(ms, true), 0, name);
  }
});
