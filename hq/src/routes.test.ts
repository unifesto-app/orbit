import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

// Every screen but Sign in and Delete account must sit inside (in), under the root layout's lock. A new file at the root
// of src/app would land outside it, so this pins the root. Delete account is there on purpose: signed in, above the lock.
// +native-intent.ts draws nothing: it holds a widget's link until the app is unlocked.
test('the app root holds only the guards, Sign in, Delete account and the signed-in group', () => {
  const root = readdirSync(new URL('./app', import.meta.url)).sort();
  assert.deepEqual(root, ['(in)', '+native-intent.ts', '+not-found.tsx', '_layout.tsx', 'delete.tsx', 'signin.tsx'].sort());
});

import { sections, type Staff } from '@orbit/contract';

import { allowed, itemFor, linked, NATIVE, target } from './routes.ts';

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
// gate's invite), Connect Claude and Design tokens (not in the app's plan), Activity (HQ46, the owner's, no
// board) and Disputes (HQ23, web only).
const LEFT_OUT = ['/', '/[...missing]', '/onboarding', '/tickets/connect', '/tokens', '/activity', '/money/disputes'];
const HQ = paths(new URL('./app/', import.meta.url), (n) => n.endsWith('.tsx') && n !== '_layout.tsx' && !n.startsWith('+')).map(shape);

test('every Galaxy page and every hqNav href has its line, and no line is stale', () => {
  const galaxy = paths(GALAXY, (n) => n === 'page.tsx').filter((p) => !LEFT_OUT.includes(p));
  assert.deepEqual(Object.keys(NATIVE).sort(), galaxy.sort());
  for (const item of sections.flatMap((s) => s.items)) assert.ok(item.href in NATIVE || LEFT_OUT.includes(item.href), item.href);
});

test('every line has its screen and opens it natively', () => {
  for (const [web, native] of Object.entries(NATIVE)) {
    assert.ok(HQ.includes(shape(native)), `${web}: no screen at ${native}`);
    assert.equal(target(web.replace(/\[\w+\]/g, 'x'))?.native.pathname, native, web);
  }
  const natives = Object.values(NATIVE).map(shape);
  assert.equal(new Set(natives).size, natives.length);
});

test('a page opens here with its params and query; another host, an unknown path or a left-out page opens nothing', () => {
  assert.deepEqual(target('/users/a%20b?tab=log&q=x+y'), { native: { pathname: '/users/[id]', params: { id: 'a b', tab: 'log', q: 'x y' } } });
  assert.deepEqual(target('/users/7?id=other'), { native: { pathname: '/users/[id]', params: { id: '7' } } }); // the path's id wins
  assert.deepEqual(target('/careers/new'), { native: { pathname: '/careers/new', params: {} } }); // not /careers/[id]
  assert.deepEqual(target('/notifications/log?to=x'), { native: { pathname: '/notify/log', params: { to: 'x' } } });
  assert.deepEqual(target('/hosts/9?tab=team'), { native: { pathname: '/hosts/[id]', params: { id: '9', tab: 'team' } } });
  assert.deepEqual(target('/requests?kind=verify'), { native: { pathname: '/requests', params: { kind: 'verify' } } });
  for (const href of ['/', ...LEFT_OUT.filter((p) => p.startsWith('/') && !p.includes('[')), '/activity?x=1', '/nowhere/at/all', '/users/%E0%A4'])
    assert.equal(target(href), null, href);
  for (const href of ['@evil.example/x', 'https://evil.example/x', '.evil.example/x', ''])
    assert.equal(target(href), null, href); // never another host
});

test('nothing that opens nothing is shown: linked drops it', () => {
  const items = [{ href: '/users' }, { href: '/activity' }, { href: '/tokens' }, { href: 'https://x.example' }, { href: '/staff' }];
  assert.deepEqual(linked(items), [{ href: '/users' }, { href: '/staff' }]);
  const all = sections.flatMap((s) => s.items);
  const kept = new Set(linked(all));
  assert.deepEqual(all.filter((i) => !kept.has(i)).map((i) => i.href), ['/money/disputes', '/activity']); // the only nav items left out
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
  assert.ok(!allowed(staff(['staff']), '/users')); // access is given on Staff
  assert.ok(allowed(staff(['users']), '/notifications/log'));
  assert.ok(allowed(staff(['users']), '/notifications')); // the kinds, read only (GET /galaxy/notifications/kinds takes users)
  assert.ok(!allowed(staff(['users']), '/notifications/wording'));
  assert.ok(!allowed(staff(['users']), '/notifications/broadcasts/new'));
  assert.ok(allowed(staff(['notifications']), '/notifications/wording/[kind]'));
  assert.ok(!allowed(staff(['staff']), '/users/7'));
  assert.ok(allowed(staff(['users']), '/users/7'));
  assert.ok(allowed(staff(['hosts']), '/documents/[slug]'));
  assert.ok(allowed(null, '/papers'));
  assert.ok(allowed(null, '/papers/[id]'));
  assert.ok(!allowed(null, '/tickets'));
  assert.ok(!allowed(null, '/users'));
  assert.ok(!allowed(staff(['users']), '/nowhere'));
});
