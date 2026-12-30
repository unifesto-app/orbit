import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Every number in the apps is Inverter with tabular figures, through `figures` in theme.ts (owner, 16 Dec 2026). No
// screen sets either on its own, so a hand-written number style can't slip back in. The one exception: each app's root
// _layout.tsx names the font's key to load it.
const root = join(import.meta.dirname, '../..');
const dirs = ['app/src', 'host/src', 'hq/src', 'mobile/src'];
const own = new Set(['mobile/src/theme.ts', 'mobile/src/figures.test.ts']);
const loads = new Set(['app/src/app/_layout.tsx', 'host/src/app/_layout.tsx', 'hq/src/app/_layout.tsx']);
// A Live Activity's layout runs in the widget extension with nothing imported, so it holds the name by value; each app's
// plan test (app/src/widgets/plan.test.ts, host/src/livePlan.test.ts) keeps it the theme's.
const layouts = new Set(['app/src/widgets/live.tsx', 'host/src/launch/doorLayout.tsx', 'host/src/station/dueLayout.tsx']);

test('tabular-nums and Inverter-Bold are named only in theme.ts (and the font loads in each _layout.tsx)', () => {
  const found: string[] = [];
  for (const dir of dirs) {
    for (const f of readdirSync(join(root, dir), { recursive: true }) as string[]) {
      if (!/\.[jt]sx?$/.test(f)) continue;
      const path = `${dir}/${f}`;
      if (own.has(path)) continue;
      const src = readFileSync(join(root, path), 'utf8');
      if (src.includes('tabular-nums')) found.push(`${path}: tabular-nums`);
      if (src.includes('Inverter-Bold') && !loads.has(path) && !layouts.has(path)) found.push(`${path}: Inverter-Bold`);
    }
  }
  assert.deepEqual(found, [], 'spread `figures` from the theme instead');
  for (const path of loads) {
    const src = readFileSync(join(root, path), 'utf8');
    assert.ok(src.includes("'Inverter-Bold': require('@orbit/tokens/fonts/Inverter-Bold.otf')"), `${path} loads Inverter`);
  }
});
