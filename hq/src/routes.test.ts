import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

// Every screen but Sign in must sit inside (in), behind the root layout's signed-in guard. A new file at the root of
// src/app would land outside it, so this pins the root.
test('the app root holds only the guards, Sign in and the signed-in group', () => {
  const root = readdirSync(new URL('./app', import.meta.url)).sort();
  assert.deepEqual(root, ['(in)', '+not-found.tsx', '_layout.tsx', 'signin.tsx'].sort());
});
