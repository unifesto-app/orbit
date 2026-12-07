import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

// Every screen but Sign in and Delete account must sit inside (in), under the root layout's lock. A new file at the root
// of src/app would land outside it, so this pins the root. Delete account is there on purpose: signed in, above the lock.
test('the app root holds only the guards, Sign in, Delete account and the signed-in group', () => {
  const root = readdirSync(new URL('./app', import.meta.url)).sort();
  assert.deepEqual(root, ['(in)', '+not-found.tsx', '_layout.tsx', 'delete.tsx', 'signin.tsx'].sort());
});
