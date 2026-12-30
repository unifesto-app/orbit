import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const app = new URL('../', import.meta.url);
const plugins: unknown[] = JSON.parse(readFileSync(new URL('app.json', app), 'utf8')).expo.plugins;
const entry = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-alternate-app-icons') as [string, { name: string; ios: string; android: Record<string, string> }[]];
const icons = entry[1];
const names = icons.map((i) => i.name);

test('every icon name that has shipped stays: Android loses the launcher icon when a picked one goes', () => {
  // Add a name here once a build with it is on Play.
  for (const name of ['InOrbit', 'Heart', 'Glass', 'Ticket', 'Hologram']) assert.ok(names.includes(name), name);
});

test('Account > Appearance offers exactly the icons in app.json, and every file exists', () => {
  const screen = readFileSync(new URL('src/app/account/appearance.tsx', app), 'utf8');
  assert.deepEqual([...screen.matchAll(/\{ name: '(\w+)', label/g)].map((m) => m[1]).sort(), [...names].sort());
  const files = icons.flatMap((i) => [i.ios, i.android.foregroundImage, i.android.backgroundImage ?? i.ios]);
  const thumbs = [...screen.matchAll(/require\('(?:\.\.\/)+(assets\/icons\/[\w-]+\.png)'\)/g)].map((m) => m[1]!);
  assert.equal(thumbs.length, names.length + 1);
  for (const f of [...files, ...thumbs]) assert.ok(existsSync(new URL(f, app)), f);
});
