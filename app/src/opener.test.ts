// Run with `pnpm --filter @orbit/app test`. Pins that a refused link falls back and never rejects (Sentry ORBIT-APP-2).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openFirst } from './opener.ts';

const refuse = (url: string) => Promise.reject(new Error(`Unable to open URL: ${url}`));

test('a refused link opens the next way and never rejects', async () => {
  const opened: string[] = [];
  let failed = false;
  await openFirst('https://heyorbit.in/terms', [refuse, async (u) => opened.push(u)], () => (failed = true));
  assert.deepEqual(opened, ['https://heyorbit.in/terms']);
  assert.equal(failed, false);
});

test('when every way is refused, it says so instead of rejecting', async () => {
  let failed = false;
  await openFirst('https://heyorbit.in/terms', [refuse, refuse], () => (failed = true));
  assert.equal(failed, true);
});
