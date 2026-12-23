import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

// Every screen but Sign in and Delete account must sit inside (in), under the root layout's lock. A new file at the root
// of src/app would land outside it, so this pins the root. Delete account is there on purpose: signed in, above the lock.
test('the app root holds only the guards, Sign in, Delete account and the signed-in group', () => {
  const root = readdirSync(new URL('./app', import.meta.url)).sort();
  assert.deepEqual(root, ['(in)', '+not-found.tsx', '_layout.tsx', 'delete.tsx', 'signin.tsx'].sort());
});

import { sections, type Staff } from '@orbit/contract';

import { allowed, BUILT, itemFor, NATIVE, target } from './routes.ts';

// A route's path from its file under a root: groups and index go, [x] stays a [param] of any name.
const paths = (root: URL, file: (name: string) => boolean) =>
  (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => file(f.split('/').pop()!))
    .map((f) => {
      const segs = f.split('/').slice(0, -1).concat(f.endsWith('page.tsx') ? [] : [f.split('/').pop()!.replace(/\.tsx$/, '')]);
      return `/${segs.filter((s) => !/^\(.*\)$/.test(s) && s !== 'index').join('/')}`;
    });
const shape = (path: string) => path.replace(/\[[^\]]+\]/g, '[]');

const GALAXY = new URL('../../galaxy/src/app/(console)/', import.meta.url);
// Galaxy pages with no line, on purpose: the console's Home (the app's own tab), its catch-all, onboarding (the staff
// gate's invite), and Connect Claude and Design tokens, which stay on the web.
const LEFT_OUT = ['/', '/[...missing]', '/onboarding', '/tickets/connect', '/tokens'];
const HQ = paths(new URL('./app/', import.meta.url), (n) => n.endsWith('.tsx') && n !== '_layout.tsx' && !n.startsWith('+')).map(shape);

test('every Galaxy page and every hqNav href has its line, and no line is stale', () => {
  const galaxy = paths(GALAXY, (n) => n === 'page.tsx').filter((p) => !LEFT_OUT.includes(p));
  assert.deepEqual(Object.keys(NATIVE).sort(), galaxy.sort());
  for (const item of sections.flatMap((s) => s.items)) assert.ok(item.href in NATIVE, item.href);
});

test('a built page has its screen; one not built yet takes no route the app already has', () => {
  for (const web of BUILT) assert.ok(HQ.includes(shape(NATIVE[web]!)), `${web}: no screen at ${NATIVE[web]}`);
  for (const [web, native] of Object.entries(NATIVE)) {
    if (!BUILT.has(web)) assert.ok(!HQ.includes(shape(native)), `${web} → ${native} is taken`);
  }
  const natives = Object.values(NATIVE).map(shape);
  assert.equal(new Set(natives).size, natives.length);
});

test('a built page opens here with its params and query; the rest go to the web', () => {
  const built = new Set(['/users/[id]', '/careers/new']);
  assert.deepEqual(target('/users/a%20b?tab=log&q=x+y', built), { native: { pathname: '/users/[id]', params: { id: 'a b', tab: 'log', q: 'x y' } } });
  assert.deepEqual(target('/users/7?id=other', built), { native: { pathname: '/users/[id]', params: { id: '7' } } }); // the path's id wins
  assert.deepEqual(target('/careers/new', built), { native: { pathname: '/careers/new', params: {} } }); // not /careers/[id]
  assert.deepEqual(target('/notifications/log?to=x', new Set(['/notifications/log'])), { native: { pathname: '/notify/log', params: { to: 'x' } } });
  assert.deepEqual(target('/hosts/9?tab=team', built), { web: 'https://hq.heyorbit.in/hosts/9?tab=team' });
  assert.deepEqual(target('/nowhere/at/all', built), { web: 'https://hq.heyorbit.in/nowhere/at/all' });
  assert.deepEqual(target('/tokens'), { web: 'https://hq.heyorbit.in/tokens' });
  assert.deepEqual(target('/users/7', new Set()), { web: 'https://hq.heyorbit.in/users/7' }); // openPage(href, true): the web
  for (const href of ['@evil.example/x', 'https://evil.example/x', '.evil.example/x', ''])
    assert.deepEqual(target(href, built), { web: 'https://hq.heyorbit.in' }, href); // never another host
});

const staff = (pages: string[], owner = false): Staff => ({ owner, pages, features: [], confirmed: true });

test('who opens a page: the owner all, a holder its page and details, openedBy, no staff only pages with no page', () => {
  for (const web of Object.keys(NATIVE)) {
    assert.ok(itemFor(web), `${web} is in no section`);
    assert.ok(allowed(staff([], true), web), web);
  }
  assert.ok(allowed(staff(['hosts']), '/hosts'));
  assert.ok(allowed(staff(['hosts']), '/hosts/[id]'));
  assert.ok(!allowed(staff(['hosts']), '/users/[id]'));
  assert.ok(allowed(staff(['payments']), '/money/payments/[id]'));
  assert.ok(!allowed(staff(['bookings']), '/money/payments/[id]')); // a detail page goes by its list
  assert.ok(allowed(staff(['staff']), '/users')); // openedBy
  assert.ok(allowed(staff(['users']), '/notifications/log'));
  assert.ok(allowed(staff(['users']), '/notifications')); // the kinds, read only (GET /galaxy/notifications/kinds takes users)
  assert.ok(!allowed(staff(['users']), '/notifications/wording'));
  assert.ok(!allowed(staff(['users']), '/notifications/broadcasts/new'));
  assert.ok(allowed(staff(['notifications']), '/notifications/wording/[kind]'));
  assert.ok(!allowed(staff(['staff']), '/users/[id]')); // Staff alone searches, can't open a person
  assert.ok(!allowed(staff(['staff']), '/users/7'));
  assert.ok(allowed(staff(['users']), '/users/7'));
  assert.ok(allowed(staff(['hosts']), '/documents/[slug]'));
  assert.ok(allowed(null, '/papers'));
  assert.ok(allowed(null, '/papers/[id]'));
  assert.ok(!allowed(null, '/tickets'));
  assert.ok(!allowed(null, '/users'));
  assert.ok(!allowed(staff(['users']), '/nowhere'));
});
