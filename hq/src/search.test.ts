import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FEATURE_PAGES, type StaffFeature } from '@orbit/contract';

import { countsOf, groupsOf, JUMP, jumpTo, kindsFor, readRecents, readsFor, RECENT_CAP, recentKind, shapeOf, splitHit, withRecent } from './search.ts';

// By the old features, each as the pages it opened (FEATURE_PAGES), so every case reads as it did before pages.
const staff = (features: string[], owner = false) =>
  ({ owner, confirmed: true, features, pages: features.flatMap((f) => FEATURE_PAGES[f as StaffFeature] ?? [f]) }) as never;
const paths = (s: never, q: string) => readsFor(s, q).reads.map((r) => r.path);
const why = (s: never, q: string) => readsFor(s, q).why;

test('shapeOf tells a Razorpay id, an email, a phone and a name apart', () => {
  assert.equal(shapeOf('pay_N8x2LqT4'), 'razorpay');
  assert.equal(shapeOf(' order_Abc123 '), 'razorpay');
  assert.equal(shapeOf('riya@example.com'), 'email');
  assert.equal(shapeOf('+91 98765 43210'), 'phone');
  assert.equal(shapeOf('9876543210'), 'phone');
  assert.equal(shapeOf('+1 415 555 0123'), 'name'); // abroad: no account has one
  assert.equal(shapeOf('Riya'), 'name');
  assert.equal(shapeOf('0f8fad5b-d9cb-469f-a165-70867728950e'), 'uuid');
});

test('a name: People, Hosts, Events, and Bookings by person and by event', () => {
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), 'Riya'), [
    '/galaxy/people?q=Riya',
    '/galaxy/hosts?q=Riya',
    '/galaxy/events?q=Riya',
    '/galaxy/bookings?person=Riya',
    '/galaxy/bookings?event=Riya',
  ]);
});

test('the owner holds every feature', () => {
  assert.equal(paths(staff([], true), 'Riya').length, 6);
  assert.deepEqual(kindsFor(staff([], true)), ['people', 'hosts', 'events', 'bookings', 'payments', 'support']);
});

test('bookings by person need People: Money alone searches by event only', () => {
  assert.deepEqual(paths(staff(['money']), 'Open Mic'), ['/galaxy/bookings?event=Open%20Mic']);
  assert.deepEqual(paths(staff(['money']), 'riya@example.com'), []);
});

test('a short name: Hosts and Events from 2 characters, People and Bookings from 3', () => {
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), 'ri'), ['/galaxy/hosts?q=ri', '/galaxy/events?q=ri']);
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), 'r'), []);
});

test('a phone or email: People and Bookings by person, never Hosts or by event', () => {
  const all = staff(['people', 'hosts', 'money']);
  assert.deepEqual(paths(all, '+91 98765 43210'), ['/galaxy/people?q=%2B91%2098765%2043210', '/galaxy/bookings?person=%2B91%2098765%2043210']);
  assert.deepEqual(paths(all, 'riya@example.com'), ['/galaxy/people?q=riya%40example.com', '/galaxy/bookings?person=riya%40example.com']);
});

test('Staff alone finds people by an exact contact, never by name', () => {
  assert.deepEqual(paths(staff(['staff']), '9876543210'), ['/galaxy/people?q=9876543210']);
  assert.deepEqual(paths(staff(['staff']), 'Riya'), []);
  assert.deepEqual(kindsFor(staff(['staff'])), ['people']);
});

test('a Razorpay id reads Payments only, and only with Money', () => {
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), 'pay_N8x2LqT4'), ['/galaxy/money/payments?q=pay_N8x2LqT4']);
  assert.deepEqual(paths(staff(['people', 'hosts']), 'pay_N8x2LqT4'), []);
});

const booking = (id: string, status = 'confirmed') => ({
  id, status, quantity: 2, userName: 'Riya Sharma', eventTitle: 'Open Mic Night', hostName: 'Loft', payment: { id: 'p', status: 'paid', amountPaise: 59800 },
});

test('groups: bookings from two reads merge without repeats, a kind whose reads all failed says so', () => {
  const [, hosts, , byPerson, byEvent] = readsFor(staff(['people', 'hosts', 'money']), 'Riya').reads;
  const groups = groupsOf([
    { read: readsFor(staff(['people']), 'Riya').reads[0]!, data: null },
    { read: hosts!, data: [] },
    { read: byPerson!, data: [booking('a'), booking('b')] },
    { read: byEvent!, data: [booking('b'), booking('c', 'cancelled')] },
  ], true);
  assert.deepEqual(groups.map((g) => [g.kind, g.failed ?? false, g.rows.map((r) => r.id)]), [
    ['people', true, []],
    ['hosts', false, []],
    ['bookings', false, ['a', 'b', 'c']],
  ]);
  // People failed: its chip claims no count.
  assert.deepEqual(countsOf(groups), { all: 3, hosts: 0, bookings: 3 });
  assert.deepEqual(countsOf([{ kind: 'people', rows: [], failed: true }]), {});
  const [first, , cancelled] = groups[2]!.rows;
  assert.equal(first!.value, '₹598');
  assert.equal(first!.face, 'ON');
  assert.equal(first!.href, '/money/payments/p'); // paid: its payment's page, for holders of Payments
  assert.equal(groupsOf([{ read: byPerson!, data: [booking('g')] }])[0]!.rows[0]!.href, '/money/bookings'); // without Payments
  // free: the plain list, no query (a typed phone or email stays out of the browser's history)
  assert.equal(groupsOf([{ read: byPerson!, data: [{ ...booking('f'), payment: null }] }])[0]!.rows[0]!.href, '/money/bookings');
  assert.equal(cancelled!.value, 'Cancelled');
});

test('rows open their Galaxy page', () => {
  const [people] = readsFor(staff(['people']), 'Riya').reads;
  const [row] = groupsOf([{ read: people!, data: [{ id: 'u1', name: 'Riya Sharma', phone: '+919876543210', email: null, suspended: false, since: '2025-03-01T00:00:00Z' }] }])[0]!.rows;
  assert.equal(groupsOf([{ read: people!, data: [{ id: 'a/b', name: 'X', phone: null, email: null, suspended: false, since: '2025' }] }])[0]!.rows[0]!.href, '/users/a%2Fb');
  assert.deepEqual(row, { kind: 'people', id: 'u1', face: 'RS', title: 'Riya Sharma', sub: '+919876543210 · since 2025', value: '', href: '/users/u1' });
});

test('splitHit finds the match in any case', () => {
  assert.deepEqual(splitHit('Riya Sharma', 'riya'), ['', 'Riya', ' Sharma']);
  assert.deepEqual(splitHit('Riya Sharma', '987'), ['Riya Sharma', '', '']);
});

test('recents: newest first, deduped ignoring case, capped', () => {
  let list = [{ q: 'Riya', kind: 'Person' }];
  list = withRecent(list, { q: 'pay_1', kind: 'Payment' });
  list = withRecent(list, { q: 'RIYA', kind: 'Person' });
  assert.deepEqual(list.map((r) => r.q), ['RIYA', 'pay_1']);
  for (let i = 0; i < 20; i++) list = withRecent(list, { q: `q${i}`, kind: 'Name' });
  assert.equal(list.length, RECENT_CAP);
  assert.equal(list[0]!.q, 'q19');
  assert.deepEqual(readRecents('nonsense'), []);
  assert.deepEqual(readRecents(JSON.stringify([{ q: 'a', kind: 'Name' }, { q: 1 }])), [{ q: 'a', kind: 'Name' }]);
});

test('recents never keep a phone, an email or an id: only names and Razorpay ids', () => {
  const list = [{ q: 'Riya', kind: 'Person' }];
  for (const q of ['+91 98765 43210', 'riya@example.com', '0f8fad5b-d9cb-469f-a165-70867728950e']) assert.equal(withRecent(list, { q, kind: 'Person' }), list);
  assert.equal(withRecent(list, { q: 'order_Abc1', kind: 'Payment' })[0]!.q, 'order_Abc1');
  // One kept before this rule goes on reading.
  assert.deepEqual(readRecents(JSON.stringify([{ q: '9876543210', kind: 'Phone' }, { q: 'Riya', kind: 'Person' }])), list);
});

test('no read says why: too short, or their access can’t search it', () => {
  assert.equal(why(staff(['people']), 'ri'), 'short');
  assert.equal(why(staff(['staff']), 'Riya'), 'access'); // Staff alone: exact contacts only
  assert.equal(why(staff(['hosts']), 'riya@example.com'), 'access');
  assert.equal(why(staff(['money']), '9876543210'), 'access'); // by person needs People
  assert.equal(why(staff(['people']), 'pay_1'), 'access');
  assert.equal(why(staff(['people', 'hosts', 'money']), 'Riya'), undefined);
});

test('an Orbit id reads only bookings by event', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), id), [`/galaxy/bookings?event=${id}`]);
  assert.equal(why(staff(['people', 'hosts']), id), 'access');
});

test('recentKind: a payment, or a name’s first hit', () => {
  assert.equal(recentKind('pay_1', []), 'Payment');
  assert.equal(recentKind('Riya', [{ kind: 'people', rows: [] }, { kind: 'bookings', rows: [{} as never] }]), 'Booking');
  assert.equal(recentKind('Riya', []), 'Name');
});

// ---------- Events and Support ----------
test('Hosts alone reads hosts and events for a name, nothing for a phone', () => {
  assert.deepEqual(paths(staff(['hosts']), 'Riya'), ['/galaxy/hosts?q=Riya', '/galaxy/events?q=Riya']);
  assert.deepEqual(paths(staff(['hosts']), '9876543210'), []);
  assert.deepEqual(paths(staff(['hosts']), 'riya@example.com'), []);
});

test('Queues alone reads support only: a name of 3+, an exact phone or email; not 2 characters or a Razorpay id', () => {
  const q = staff(['queues']);
  assert.deepEqual(paths(q, 'Riya'), ['/galaxy/support?q=Riya']);
  assert.deepEqual(paths(q, '+91 98765 43210'), ['/galaxy/support?q=%2B91%2098765%2043210']);
  assert.deepEqual(paths(q, 'riya@example.com'), ['/galaxy/support?q=riya%40example.com']);
  assert.deepEqual(paths(q, 'ri'), []);
  assert.equal(why(q, 'ri'), 'short');
  assert.deepEqual(paths(q, 'pay_N8x2LqT4'), []);
  assert.equal(why(q, 'pay_N8x2LqT4'), 'access');
  assert.deepEqual(kindsFor(q), ['support']);
});

test('with every feature, the reads go in order', () => {
  const all = staff(['people', 'hosts', 'money', 'queues']);
  assert.deepEqual(readsFor(all, 'Riya').reads.map((r) => r.kind), ['people', 'hosts', 'events', 'bookings', 'bookings', 'support']);
  assert.deepEqual(readsFor(all, '9876543210').reads.map((r) => r.kind), ['people', 'bookings', 'support']);
});

const ev = (over = {}) => ({ id: 'e1', title: 'Open Mic Night', status: 'published', startsAt: '2026-12-13T20:00:00Z', host: { id: 'h', name: 'Loft' }, sold: 2, ...over });
const th = (over = {}) => ({
  id: 't/1', app: 'orbit', status: 'open', updatedAt: '2026-12-13T20:00:00Z', preview: 'Where is my ticket?',
  person: { id: 'u', name: 'Riya Sharma', phone: '+91 ••••••3210', email: 'r•••@example.com' }, ...over,
});
const rows = (kind: 'events' | 'support', data: unknown) => groupsOf([{ read: { kind, path: '' }, data }])[0]!.rows;

test('event rows: host and India’s day, value by status, href encoded', () => {
  const [row] = rows('events', { events: [ev()] });
  assert.deepEqual(row, { kind: 'events', id: 'e1', face: 'ON', title: 'Open Mic Night', sub: 'Loft · 14 Dec', value: '2 tickets', href: '/events/e1' });
  assert.equal(rows('events', { events: [ev({ startsAt: null })] })[0]!.sub, 'Loft');
  assert.equal(rows('events', { events: [ev({ status: 'draft' })] })[0]!.value, 'Draft');
  assert.equal(rows('events', { events: [ev({ status: 'cancelled' })] })[0]!.value, 'Cancelled');
  assert.equal(rows('events', { events: [ev({ sold: 1 })] })[0]!.value, '1 ticket');
  assert.equal(rows('events', { events: [ev({ id: 'a/b' })] })[0]!.href, '/events/a%2Fb');
});

test('support rows: name and preview, the app and day, status word, no contact', () => {
  const [row] = rows('support', { threads: [th()] });
  assert.equal(row!.title, 'Riya Sharma · Where is my ticket?');
  assert.equal(row!.sub, 'Orbit · 14 Dec');
  assert.equal(row!.value, 'Open');
  assert.equal(row!.href, '/support/t%2F1');
  assert.equal(row!.kind, 'support');
  assert.ok(!/3210|example/.test(JSON.stringify(row)));
  assert.equal(rows('support', { threads: [th({ preview: '' })] })[0]!.title, 'Riya Sharma');
  assert.equal(rows('support', { threads: [th({ person: { id: 'u', name: null, phone: null, email: null } })] })[0]!.title, 'No name · Where is my ticket?');
  assert.equal(rows('support', { threads: [th({ app: 'launch', status: 'answered' })] })[0]!.sub, 'Event Partner · 14 Dec');
  assert.equal(rows('support', { threads: [th({ app: 'station', status: 'closed' })] })[0]!.value, 'Closed');
});

test('events and support in groups: KINDS order; an odd shape is no rows; recentKind', () => {
  const r = (kind: 'events' | 'support' | 'people' | 'hosts', data: unknown) => ({ read: { kind, path: '' }, data });
  const groups = groupsOf([r('support', { threads: [th()] }), r('events', { events: [ev()] }), r('hosts', [])]);
  assert.deepEqual(groups.map((g) => g.kind), ['hosts', 'events', 'support']);
  for (const bad of [[], null]) {
    assert.deepEqual(rows('events', bad), []);
    assert.deepEqual(rows('support', bad), []);
  }
  assert.equal(recentKind('Riya', [{ kind: 'events', rows: [{} as never] }]), 'Event');
  assert.equal(recentKind('Riya', [{ kind: 'support', rows: [{} as never] }]), 'Support');
});

test('Jump to: the daily pages they open, in order, each opening here', () => {
  assert.deepEqual(jumpTo(staff([], true)).map((i) => i.href), JUMP);
  assert.deepEqual(jumpTo(staff(['support'])).map((i) => i.href), ['/support', '/tickets']); // Tickets is every staff member's
});
