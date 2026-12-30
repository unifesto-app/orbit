import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GalaxyHostFile, GalaxyHostRow } from '@orbit/contract';

import { afterAct, afterParent, dayOf, hostActs, hostFile, hostRow, hostSearch, hostWrite, NO_PARENT, parentChoices, parentReady, parentWrite } from './hosts.ts';

const host = (over: Partial<GalaxyHostFile> = {}): GalaxyHostFile => ({
  id: 'h1',
  slug: 'thedailygrind',
  name: 'The Daily Grind',
  kind: 'cafe-meetup',
  city: 'Hyderabad',
  about: null,
  website: 'thedailygrind.in',
  logo: null,
  banner: null,
  status: 'live',
  visibility: 'public',
  suspendReason: null,
  verified: { at: '2026-12-02T06:00:00.000Z', by: 's1' },
  parent: null,
  clubs: [{ id: 'c1', slug: 'poets', name: 'Thursday Poets', status: 'live' }],
  followers: 1284,
  team: [
    { userId: 'u1', name: 'Ananya Rao', role: 'admin', owner: true },
    { userId: 'u2', name: null, role: 'crew', owner: false },
  ],
  owner: { id: 'u1', name: 'Ananya Rao', phone: '+91•••••7781', email: null, suspended: false, since: '2026-01-01T00:00:00.000Z' },
  agreement: { current: true, signed: { id: 'sig/1', version: 2, at: '2026-12-03T06:00:00.000Z' } },
  ...over,
});
const row = (id: string, name: string, over: Partial<GalaxyHostRow> = {}): GalaxyHostRow => ({ id, slug: name.toLowerCase(), name, city: 'Pune', status: 'live', verified: false, ...over });

test('a list row tags a status that isn’t live, else Verified', () => {
  assert.deepEqual(hostRow(row('a', 'Smash', { status: 'suspended', verified: true })).tag, { text: 'Suspended', tone: 'bad' });
  assert.deepEqual(hostRow(row('a', 'Indie', { verified: true })).tag, { text: 'Verified', tone: 'plain' });
  assert.equal(hostRow(row('a', 'Bean')).tag, undefined);
  assert.equal(hostRow(row('a', 'Bean')).sub, '@bean · Pune');
});

test('the page: details, an agreement line and its PDF, team words', () => {
  const f = hostFile(host(), Date.parse('2026-12-23T06:00:00.000Z'));
  assert.deepEqual(f.tags.map((t) => t.text), ['Live', 'Verified', 'Café meetup']);
  assert.equal(f.details.verified, 'since Wed 2 Dec');
  assert.equal(f.details.followers, '1,284');
  assert.equal(f.details.parent, 'None');
  assert.equal(f.details.agreement, 'v2 · signed Thu 3 Dec');
  assert.equal(f.details.pdf, '/galaxy/signatures/sig%2F1/pdf');
  assert.deepEqual(f.team.map((m) => [m.name, m.role]), [['Ananya Rao', 'Owner'], ['No name yet', 'Desk']]);
  assert.equal(hostFile(host({ agreement: { current: true, signed: null } })).details.agreement, 'Not signed');
  assert.equal(hostFile(host({ agreement: { current: true, signed: null } })).details.pdf, null);
  assert.equal(hostFile(host({ agreement: null })).details.agreement, null);
  assert.match(hostFile(host({ agreement: { current: false, signed: { id: 's', version: 1, at: '2026-12-03T06:00:00.000Z' } } })).details.agreement!, /newer to sign$/);
});

test('a day shows its year only when it isn’t this one, by India’s date', () => {
  const now = Date.parse('2026-12-23T06:00:00.000Z');
  assert.equal(dayOf('2026-12-02T06:00:00.000Z', now), 'Wed 2 Dec');
  assert.equal(dayOf('2025-12-01T06:00:00.000Z', now), 'Mon 1 Dec 2025');
  assert.equal(dayOf('2025-12-31T19:00:00.000Z', Date.parse('2026-01-05T00:00:00.000Z')), 'Thu 1 Jan'); // 1 Jan in India
});

test('the bar: Lift only for a staff suspension; Verify or Unverify', () => {
  assert.deepEqual(hostActs(host()), ['suspend', 'unverify']);
  assert.deepEqual(hostActs(host({ status: 'suspended', suspendReason: 'Fake', verified: null })), ['lift', 'verify']);
  assert.deepEqual(hostActs(host({ status: 'suspended', suspendReason: null })), ['suspend', 'unverify']); // held for want of an Admin
});

test('writes as Galaxy sends them; Verify carries the name seen', () => {
  const h = host();
  assert.deepEqual(hostWrite(h, 'verify', 'Checked'), { method: 'POST', path: '/galaxy/hosts/h1/verify', body: { reason: 'Checked', name: 'The Daily Grind' } });
  assert.deepEqual(hostWrite(h, 'verify', 'Checked', 'ask1').body, { reason: 'Checked', name: 'The Daily Grind', askId: 'ask1' });
  assert.deepEqual(hostWrite(h, 'unverify', 'Wrong'), { method: 'DELETE', path: '/galaxy/hosts/h1/verify', body: { reason: 'Wrong' } });
  assert.deepEqual(hostWrite(h, 'suspend', 'Fraud'), { method: 'POST', path: '/galaxy/hosts/h1/suspend', body: { reason: 'Fraud' } });
  assert.deepEqual(hostWrite(h, 'lift', 'Sorted'), { method: 'POST', path: '/galaxy/hosts/h1/lift', body: { reason: 'Sorted' } });
});

test('after a write the page is patched, not read again', () => {
  const now = '2026-12-23T06:00:00.000Z';
  assert.deepEqual(afterAct(host({ verified: null }), 'verify', 'x', {}, now).verified, { at: now, by: null });
  assert.equal(afterAct(host(), 'unverify', 'x', {}, now).verified, null);
  const s = afterAct(host(), 'suspend', 'Fraud', { status: 'suspended' }, now);
  assert.equal(s.status, 'suspended');
  assert.equal(s.suspendReason, 'Fraud');
  const l = afterAct(s, 'lift', 'Sorted', { status: 'paused' }, now);
  assert.equal(l.status, 'paused');
  assert.equal(l.suspendReason, null);
});

test('the parent picker: found by ?q=, never itself, sends the chosen id; None clears', () => {
  assert.equal(hostSearch('Indie Nights'), '/galaxy/hosts?q=Indie%20Nights');
  for (const t of ['@jam-circle', 'heyorbit.in/jam-circle', 'https://heyorbit.in/jam-circle/?utm=x', ' jam-circle ']) assert.equal(hostSearch(t), '/galaxy/hosts?q=jam-circle', t);
  const found = [row('h1', 'Self'), row('p2', 'Indie')];
  const h = host({ clubs: [] });
  assert.deepEqual(parentChoices(h, found).map((c) => c.key), ['p2']); // no None without a parent
  assert.deepEqual(parentChoices(h, [...found, row('p3', 'Old', { status: 'archived' })]).map((c) => c.key), ['p2']); // archived: refused
  assert.deepEqual(parentChoices(host(), found).map((c) => c.key), []); // has clubs: one level deep
  assert.equal(parentReady(h, null), false);
  assert.equal(parentReady(h, NO_PARENT), false); // has none already
  assert.equal(parentReady(h, 'p2'), true);
  assert.deepEqual(parentWrite(h, 'p2', 'Same college'), { method: 'PUT', path: '/galaxy/hosts/h1/parent', body: { parentId: 'p2', reason: 'Same college' } });
  assert.deepEqual(afterParent(h, 'p2', found).parent, { id: 'p2', slug: 'indie', name: 'Indie' });

  const child = host({ clubs: [], parent: { id: 'p2', slug: 'indie', name: 'Indie' } });
  assert.deepEqual(parentChoices(child, found).map((c) => c.key), [NO_PARENT, 'p2']);
  assert.equal(parentReady(child, 'p2'), false); // already its parent
  assert.equal(parentReady(child, NO_PARENT), true);
  assert.deepEqual(parentWrite(child, NO_PARENT, 'Left the college').body, { parentId: null, reason: 'Left the college' });
  assert.equal(afterParent(child, NO_PARENT, []).parent, null);
});
