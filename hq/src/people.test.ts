import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GalaxyPersonFile, Staff, StaffRole } from '@orbit/contract';

import { actionsOn, detailLines, EXACT_ONLY, endsLine, grantBody, isExact, pageOf, peopleRead, personRow, personTags, suspendUntil, usersAccess } from './people.ts';

const staff = (pages: string[], owner = false) => ({ owner, pages, features: [], confirmed: true }) as unknown as Staff;
const users = staff(['users']);
const staffOnly = staff(['staff']);
const both = staff(['users', 'staff', 'rooms']);
const owner = staff([], true);

test('suspend ends at the end of India’s day, whatever the phone’s zone, as Galaxy sends it', () => {
  // Galaxy's suspendPerson: a day "YYYY-MM-DD" → new Date(`${d}T23:59:59+05:30`).toISOString().
  const galaxy = (d: string) => new Date(`${d}T23:59:59+05:30`).toISOString();
  const was = process.env.TZ;
  try {
    for (const tz of ['America/Los_Angeles', 'Pacific/Kiritimati', 'UTC']) {
      process.env.TZ = tz;
      // 20:00 UTC on 6 Dec is 01:30 on 7 Dec in India: today is the 7th there, wherever the phone is.
      const now = Date.parse('2026-12-06T20:00:00Z');
      assert.equal(suspendUntil(3, now), galaxy('2026-12-10'));
      assert.equal(suspendUntil(3, now), '2026-12-10T18:29:59.000Z');
      assert.equal(suspendUntil(30, now), galaxy('2027-01-06'));
      // 18:00 UTC on 6 Dec is 23:30 the same day in India.
      assert.equal(suspendUntil(7, Date.parse('2026-12-06T18:00:00Z')), galaxy('2026-12-13'));
      assert.equal(suspendUntil(null, now), null);
      assert.equal(endsLine(suspendUntil(3, now)), 'Ends Thu 10 Dec, end of day');
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
  assert.equal(endsLine(null), 'Closes the account for good.');
});

test('a holder of Staff alone searches by exact phone or email only, sees no list and opens nobody', () => {
  assert.deepEqual(usersAccess(staffOnly), { list: false, open: false, give: true });
  assert.deepEqual(peopleRead(staffOnly, '', 1), { none: true });
  assert.deepEqual(peopleRead(staffOnly, 'Riya', 1), { refuse: EXACT_ONLY });
  assert.deepEqual(peopleRead(staffOnly, '+1 415 555 0123', 1), { refuse: EXACT_ONLY }); // abroad: no account has one
  assert.deepEqual(peopleRead(staffOnly, '98765 43210', 1), { path: '/galaxy/people?q=98765%2043210' });
  assert.deepEqual(peopleRead(staffOnly, 'riya@example.com', 1), { path: '/galaxy/people?q=riya%40example.com' });
  assert.ok(isExact('+91 98765 43210') && isExact('a@b.in') && !isExact('Riya Sharma'));
});

test('a holder of Users pages the list and searches by name; nobody else reads', () => {
  assert.deepEqual(usersAccess(users), { list: true, open: true, give: false });
  assert.deepEqual(peopleRead(users, '', 2), { path: '/galaxy/people?page=2' });
  assert.deepEqual(peopleRead(users, 'Riya', 1), { path: '/galaxy/people?q=Riya' });
  assert.deepEqual(peopleRead(owner, 'Riya', 1), { path: '/galaxy/people?q=Riya' });
  assert.deepEqual(peopleRead(staff(['rooms']), 'a@b.in', 1), { none: true });
  assert.deepEqual(peopleRead(null, '', 1), { none: true });
});

test('Give access only to holders of Staff, Lift bar only to holders of Rooms, nothing on one’s own account', () => {
  const p = { id: 'p', suspended: false, roomBarredAt: '2026-12-01T00:00:00Z' };
  assert.deepEqual(actionsOn(users, 'me', p), { suspend: true, lift: false, give: false, unbar: false });
  assert.deepEqual(actionsOn(staffOnly, 'me', p), { suspend: false, lift: false, give: true, unbar: false });
  assert.deepEqual(actionsOn(both, 'me', p), { suspend: true, lift: false, give: true, unbar: true });
  assert.deepEqual(actionsOn(both, 'me', { ...p, suspended: true, roomBarredAt: null }), { suspend: false, lift: true, give: true, unbar: false });
  assert.deepEqual(actionsOn(owner, 'me', p), { suspend: true, lift: false, give: true, unbar: true });
  assert.deepEqual(actionsOn(both, 'p', p), { suspend: false, lift: false, give: false, unbar: false });
  assert.deepEqual(actionsOn(null, 'me', p), { suspend: false, lift: false, give: false, unbar: false });
});

test('Give access sends only the roles the API offered', () => {
  const offered = [{ id: 'r1', name: 'Support', permissions: ['support'], holders: 1 }] as StaffRole[];
  assert.deepEqual(grantBody('u', ['r1', 'r1', 'forged'], offered, 'New hire'), { userId: 'u', roleIds: ['r1'], reason: 'New hire' });
  assert.equal(grantBody('u', ['forged'], offered, 'x'), null);
  assert.equal(grantBody('u', [], offered, 'x'), null);
});

test('rows, tags and lines', () => {
  const list = { people: [{ id: 'a', name: 'Riya Sharma', phone: '+919876543210', email: null, suspended: true, since: '2025-03-02T20:00:00Z' }], total: 1, page: 1, pageSize: 50 };
  assert.deepEqual(pageOf(list), { items: list.people, total: 1, page: 1, pageSize: 50 });
  assert.deepEqual(pageOf(list.people), { items: list.people });
  assert.deepEqual(personRow(list.people[0]!), { face: 'RS', title: 'Riya Sharma', sub: '+91 98765 43210 · since Mar 2025', tag: { text: 'Suspended', tone: 'bad' } });
  assert.equal(personRow({ ...list.people[0]!, name: null, phone: '+91 ••••••3210' }).sub, '+91 ••••••3210 · since Mar 2025');

  const file = {
    ...list.people[0]!, suspended: false, phoneVerified: true, emailVerified: false, dob: '2001-08-14', gender: 'Woman', suspendedUntil: null,
    suspensionReason: null, deletionDue: null, roomBarredAt: null, waitlistedAt: null, review: false, owner: null, staff: null,
    hosts: [{ id: 'h', slug: 'g', name: 'The Daily Grind', status: 'live', owner: false }], devices: [], history: [],
  } as GalaxyPersonFile;
  assert.deepEqual(personTags(file), [{ text: 'Active', tone: 'plain' }, { text: 'Host admin', tone: 'plain' }]);
  assert.deepEqual(personTags({ ...file, suspended: true, suspendedUntil: '2026-12-10T18:29:59.000Z', hosts: [] }), [{ text: 'Suspended until Thu 10 Dec', tone: 'bad' }]);
  assert.deepEqual(detailLines(file).map((l) => `${l.label}: ${l.value}`), [
    'Phone: +91 98765 43210 · verified',
    'Born: 14 Aug 2001',
    'Gender: Woman',
    'On Orbit: since 3 Mar 2025', // 20:00 UTC on 2 Mar is the 3rd in India
    'Rooms: Not barred',
  ]);
  // Staff access only when the API sends it (viewers with Staff).
  assert.equal(detailLines({ ...file, staff: [], owner: false }).find((l) => l.key === 'staff')?.value, 'None');
  assert.equal(detailLines({ ...file, staff: [], owner: true }).find((l) => l.key === 'staff')?.value, 'Platform owner');
});
