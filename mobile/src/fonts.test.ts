import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Four fonts on every surface, Plus Jakarta Sans out (plan F55; J5, 17 Dec 2026): nothing may name it again.
const root = join(import.meta.dirname, '../..');
const dirs = ['app/src', 'host/src', 'hq/src', 'mobile/src'];

test('nothing in the phone apps names Jakarta (plan F55)', () => {
  const found: string[] = [];
  for (const dir of dirs) {
    for (const f of readdirSync(join(root, dir), { recursive: true }) as string[]) {
      if (!/\.([jt]sx?|json)$/.test(f)) continue;
      const path = `${dir}/${f}`;
      if (path === 'mobile/src/fonts.test.ts') continue;
      if (/jakarta/i.test(readFileSync(join(root, path), 'utf8'))) found.push(path);
    }
  }
  assert.deepEqual(found, []);
  for (const app of ['app', 'host', 'hq']) {
    const { dependencies = {} } = JSON.parse(readFileSync(join(root, app, 'package.json'), 'utf8'));
    assert.ok(!('@expo-google-fonts/plus-jakarta-sans' in dependencies), `${app}/package.json`);
  }
});
