import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { StaffEventRequest } from '@orbit/contract';

import { decisions, decisionWrite, isId, own, requestFile, requestRow, sentLabel } from './requests.ts';

const ME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const req = (over: Partial<StaffEventRequest> = {}): StaffEventRequest => ({
  id: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  status: 'open',
  note: null,
  host: { name: 'The Daily Grind', kind: 'cafe-meetup', city: 'Hyderabad', about: 'Coffee bar with a small stage.' },
  event: { title: 'Open Mic Night', category: 'comedy', startsAt: '2026-12-13T13:30:00.000Z', venue: 'The Daily Grind', paid: true, expectedSize: 1200 },
  hostId: null,
  eventId: null,
  createdAt: '2026-12-09T05:12:00.000Z',
  updatedAt: '2026-12-09T05:12:00.000Z',
  decidedAt: null,
  user: { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', name: 'Ananya Rao', phone: '+91•••••7781', email: null },
  decidedBy: null,
  ...over,
});
const staff = (owner = false) => ({ owner, pages: ['requests'], features: [], confirmed: true });

test('no answers on your own request; the platform owner may', () => {
  const mine = req({ user: { ...req().user, id: ME } });
  assert.equal(own({ id: ME, staff: staff() }, mine), true);
  assert.deepEqual(decisions({ id: ME, staff: staff() }, mine), []);
  assert.equal(own({ id: ME, staff: staff(true) }, mine), false);
  assert.deepEqual(decisions({ id: ME, staff: staff(true) }, mine), ['decline', 'changes', 'approve']);
  assert.equal(own({ id: ME, staff: staff() }, req()), false); // someone else's
  assert.equal(own(null, mine), false);
});

test('answers by status, as Galaxy: open gets all three, changes only Decline, the rest none', () => {
  const me = { id: ME, staff: staff() };
  assert.deepEqual(decisions(me, req()), ['decline', 'changes', 'approve']);
  assert.deepEqual(decisions(me, req({ status: 'changes' })), ['decline']);
  for (const status of ['approved', 'declined', 'withdrawn'] as const) assert.deepEqual(decisions(me, req({ status })), []);
});

test('each answer posts { reason } to its own path', () => {
  assert.deepEqual(decisionWrite('abc', 'changes', 'Add a venue'), { method: 'POST', path: '/galaxy/event-requests/abc/changes', body: { reason: 'Add a venue' } });
});

test('a row: kind, city and first event, or Host only', () => {
  const r = requestRow(req(), Date.parse('2026-12-23T06:00:00.000Z'));
  assert.equal(r.sub, 'Café meetup · Hyderabad · Open Mic Night');
  assert.equal(r.face, 'TG');
  assert.equal(requestRow(req({ event: null })).sub, 'Café meetup · Hyderabad · Host only');
  assert.equal(r.side, 'Wed 9 Dec');
});

test('a row’s time: the clock today, Yesterday, else the day, in India’s time', () => {
  const now = Date.parse('2026-12-23T06:00:00.000Z'); // 11:30 in India
  assert.equal(sentLabel('2026-12-23T05:12:00.000Z', now), '10:42');
  assert.equal(sentLabel('2026-12-22T19:00:00.000Z', now), '0:30'); // the 23rd in India, the 22nd in UTC
  assert.equal(sentLabel('2026-12-22T05:12:00.000Z', now), 'Yesterday');
  assert.equal(sentLabel('2026-12-17T05:12:00.000Z', now), 'Thu 17 Dec');
  assert.equal(sentLabel('2025-12-17T05:12:00.000Z', now), 'Wed 17 Dec 2025');
});

test('the page: sender opens only for Users, the new host only for Hosts', () => {
  const f = requestFile(req({ status: 'approved', hostId: 'h1', decidedAt: '2026-12-10T05:00:00.000Z' }), { people: false, hosts: true });
  assert.equal(f.tags[0]!.text, 'Approved');
  assert.equal(f.request[0]!.value, 'Ananya Rao · +91•••••7781');
  assert.equal(f.request[0]!.open, undefined);
  assert.ok(f.request.some((l) => l.open === '/hosts/h1'));
  assert.equal(requestFile(req({ hostId: 'h1' }), { people: true, hosts: false }).request.some((l) => l.open === '/hosts/h1'), false);
  assert.equal(requestFile(req(), { people: true, hosts: false }).request[0]!.open, `/users/${req().user.id}`);
  assert.deepEqual(f.event.at(-1), { label: 'Expected', value: '1,200 people' });
  assert.equal(requestFile(req({ event: null, host: { ...req().host, kind: 'venue' } }), { people: false, hosts: false }).event[0]!.label, 'A venue, no event');
  assert.deepEqual(requestFile(req({ status: 'changes', note: 'Add the venue' }), { people: false, hosts: false }).request.at(-1), { label: 'Reason given', sub: 'Add the venue' });
  assert.equal(requestFile(req({ user: { ...req().user, email: 'a•••@x.in' } }), { people: false, hosts: false }).request[0]!.value, 'Ananya Rao · +91•••••7781 · a•••@x.in');
});

test('isId takes only an id', () => {
  assert.ok(isId(ME));
  for (const x of ['', '../x', `${ME}/approve`, undefined, ['a']]) assert.equal(isId(x), false);
});
