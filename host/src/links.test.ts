import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Me } from '@orbit/contract';

import { ask, type Go, linkTo, onLink, readLink, staysPut, tabMove, tapHref, where } from './links.ts';

type Team = Me['teams'][number];
const team = (hostId: string, o: Partial<Team> = {}): Team => ({ hostId, name: hostId, kind: 'other', owner: false, admin: false, desk: false, events: {}, eventRoles: {}, status: 'live', ...o }) as Team;
const admin = { teams: [team('a', { admin: true }), team('b', { admin: true })] };
const lead = { teams: [team('a', { eventRoles: { e1: 'lead' } })] };
const crew = { teams: [team('a', { eventRoles: { e1: 'crew' } })] };
const paths = (me: Pick<Me, 'teams'>, gos: Go[], picked: string | null = null) => gos.map((g) => where('launch', me, g, picked)?.href.pathname ?? null);

test('a link reads back as it was written, and only in its own app', () => {
  const go: Go = { to: 'scan', host: 'a b', event: 'e&1' };
  assert.deepEqual(readLink('launch', linkTo('launch', go)), go);
  assert.deepEqual(readLink('launch', 'orbitlaunch:///go?to=inbox'), { to: 'inbox' });
  assert.equal(readLink('station', linkTo('launch', go)), null);
  for (const url of ['orbitlaunch://', 'orbitlaunch://scan?hostId=a&eventId=e', 'orbitlaunch://go?to=release&host=a', 'orbitlaunch://go?to=%', 'https://heyorbit.in/go?to=scan']) assert.equal(readLink('launch', url), null, url);
});

test('an Admin reaches every screen, on the link’s host', () => {
  const at = (to: Go['to'], event?: string) => where('launch', admin, { to, host: 'b', event }, 'a');
  assert.deepEqual(at('scan', 'e1'), { href: { pathname: '/scan', params: { hostId: 'b', eventId: 'e1' } }, host: 'b' });
  assert.deepEqual(at('find', 'e1')!.href.params, { hostId: 'b', eventId: 'e1', find: '1' });
  assert.deepEqual(at('refund'), { href: { pathname: '/refund', params: { host: 'b' } }, host: 'b' });
  assert.deepEqual(at('money'), { href: { pathname: '/earnings' }, host: 'b', tab: true });
  assert.deepEqual(at('new'), { href: { pathname: '/new' }, host: 'b' });
  assert.deepEqual(paths(admin, [{ to: 'event', host: 'a', event: 'e' }, { to: 'edit', host: 'a', event: 'e' }, { to: 'events', host: 'a' }, { to: 'pick' }, { to: 'inbox' }]), ['/event/[id]', '/edit', '/events', '/pick', '/inbox']);
  assert.deepEqual(paths(admin, [{ to: 'new' }, { to: 'money' }]), [null, null]); // several hosts, none picked: the app asks which
  assert.deepEqual(paths(admin, [{ to: 'new', host: 'gone' }, { to: 'scan', host: 'gone', event: 'e1' }], 'a'), [null, null]); // no longer theirs
});

test('a lead reaches their event and its door, Crew the door alone', () => {
  const all: Go[] = (['scan', 'find', 'event', 'edit', 'messages', 'refund', 'money', 'new', 'events'] as const).map((to) => ({ to, host: 'a', event: 'e1' }));
  assert.deepEqual(paths(lead, all), ['/scan', '/scan', '/event/[id]', '/edit', '/messages', null, null, null, null]);
  assert.deepEqual(paths(crew, all), ['/scan', '/scan', null, null, null, null, null, null, null]);
  assert.deepEqual(paths(crew, [{ to: 'scan', host: 'a', event: 'other' }]), [null]);
  assert.deepEqual(paths({ teams: [] }, all), all.map(() => null));
});

test('Play Partner: any seat runs the counter, on the link’s venue; nobody else', () => {
  const me = { teams: [team('v', { kind: 'venue', desk: true })] };
  const at = (to: Go['to'], host = 'v') => where('station', me, { to, host }, null);
  assert.deepEqual(at('today'), { href: { pathname: '/today' }, host: 'v', tab: true });
  assert.deepEqual(at('checkin'), { href: { pathname: '/checkin' }, host: 'v' });
  assert.deepEqual(at('walkin'), { href: { pathname: '/walkin' }, host: 'v' });
  assert.deepEqual(at('block'), { href: { pathname: '/walkin', params: { mode: 'block' } }, host: 'v' });
  assert.deepEqual(at('week'), { href: { pathname: '/week' }, host: 'v' });
  assert.equal(at('checkin', 'x'), null);
  assert.equal(where('station', { teams: [] }, { to: 'venues' }, null), null);
});

test('a link before the app is ready waits, the last one only, and opens once', () => {
  const got: Go[] = [];
  ask({ to: 'inbox' });
  ask({ to: 'pick' });
  const off = onLink((g) => got.push(g));
  ask({ to: 'new' });
  off();
  onLink((g) => got.push(g))();
  assert.deepEqual(got.map((g) => g.to), ['pick', 'new']);
});

test('to a tab: navigate between tabs, else what’s over them closes', () => {
  assert.deepEqual([tabMove('/today', '/money'), tabMove('/earnings', '/events'), tabMove('/today', '/today')], ['navigate', 'navigate', 'navigate']);
  assert.deepEqual([tabMove('/today', '/walkin'), tabMove('/today', '/inbox'), tabMove('/events', '/event/e1'), tabMove('/welcome', '/events')], ['dismissTo', 'dismissTo', 'dismissTo', 'dismissTo']);
});

test('a tap for the first tab, on the one they’re on, leaves the open page as it is', () => {
  const today = (host?: string) => ({ href: { pathname: '/today' }, host });
  assert.deepEqual([staysPut(today('v'), 'v', '/walkin'), staysPut(today(), 'v', '/walkin')], [true, true]);
  assert.deepEqual([staysPut(today('w'), 'v', '/walkin'), staysPut(today('v'), 'v', '/money'), staysPut({ href: { pathname: '/earnings' }, host: 'v' }, 'v', '/new')], [false, false, false]);
});

test('a booking’s push or inbox row goes to Today on its venue, asked anew each time', () => {
  assert.deepEqual(tapHref('/today?host=a%20b', 5), { pathname: '/today', params: { host: 'a b', ask: '5' } });
  assert.deepEqual([tapHref('/today', 5), tapHref('/welcome', 5)], ['/today', '/welcome']);
});
