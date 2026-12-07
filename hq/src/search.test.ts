import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countsOf, groupsOf, kindsFor, readRecents, readsFor, RECENT_CAP, recentKind, shapeOf, splitHit, withRecent } from './search.ts';

const staff = (features: string[], owner = false) => ({ owner, confirmed: true, features }) as never;
const paths = (s: never, q: string) => readsFor(s, q).map((r) => r.path);

test('shapeOf tells a Razorpay id, an email, a phone and a name apart', () => {
  assert.equal(shapeOf('pay_N8x2LqT4'), 'razorpay');
  assert.equal(shapeOf(' order_Abc123 '), 'razorpay');
  assert.equal(shapeOf('riya@example.com'), 'email');
  assert.equal(shapeOf('+91 98765 43210'), 'phone');
  assert.equal(shapeOf('9876543210'), 'phone');
  assert.equal(shapeOf('+1 415 555 0123'), 'name'); // abroad: no account has one
  assert.equal(shapeOf('Riya'), 'name');
});

test('a name: People, Hosts, and Bookings by person and by event', () => {
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), 'Riya'), [
    '/galaxy/people?q=Riya',
    '/galaxy/hosts?q=Riya',
    '/galaxy/bookings?person=Riya',
    '/galaxy/bookings?event=Riya',
  ]);
});

test('the owner holds every feature', () => {
  assert.equal(paths(staff([], true), 'Riya').length, 4);
  assert.deepEqual(kindsFor(staff([], true)), ['people', 'hosts', 'bookings', 'payments']);
});

test('bookings by person need People: Money alone searches by event only', () => {
  assert.deepEqual(paths(staff(['money']), 'Open Mic'), ['/galaxy/bookings?event=Open%20Mic']);
  assert.deepEqual(paths(staff(['money']), 'riya@example.com'), []);
});

test('a short name: Hosts from 2 characters, People and Bookings from 3', () => {
  assert.deepEqual(paths(staff(['people', 'hosts', 'money']), 'ri'), ['/galaxy/hosts?q=ri']);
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

test('groups: bookings from two reads merge without repeats, a failed read leaves its kind out', () => {
  const [, hosts, byPerson, byEvent] = readsFor(staff(['people', 'hosts', 'money']), 'Riya');
  const groups = groupsOf([
    { read: readsFor(staff(['people']), 'Riya')[0]!, data: null },
    { read: hosts!, data: [] },
    { read: byPerson!, data: [booking('a'), booking('b')] },
    { read: byEvent!, data: [booking('b'), booking('c', 'cancelled')] },
  ]);
  assert.deepEqual(groups.map((g) => [g.kind, g.rows.map((r) => r.id)]), [
    ['hosts', []],
    ['bookings', ['a', 'b', 'c']],
  ]);
  assert.deepEqual(countsOf(groups), { all: 3, people: 0, hosts: 0, bookings: 3, payments: 0 });
  const [first, , cancelled] = groups[1]!.rows;
  assert.equal(first!.value, '₹598');
  assert.equal(first!.face, 'ON');
  assert.equal(first!.href, '/money/payments/p'); // paid: its payment's page
  assert.equal(groupsOf([{ read: byEvent!, data: [{ ...booking('f'), payment: null }] }])[0]!.rows[0]!.href, '/money/bookings?event=Riya');
  assert.equal(cancelled!.value, 'Cancelled');
});

test('rows open their Galaxy page', () => {
  const [people] = readsFor(staff(['people']), 'Riya');
  const [row] = groupsOf([{ read: people!, data: [{ id: 'u1', name: 'Riya Sharma', phone: '+919876543210', email: null, suspended: false, since: '2025-03-01T00:00:00Z' }] }])[0]!.rows;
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

test('recentKind: the shape, or a name’s first hit', () => {
  assert.equal(recentKind('9876543210', []), 'Phone');
  assert.equal(recentKind('Riya', [{ kind: 'people', rows: [] }, { kind: 'bookings', rows: [{} as never] }]), 'Booking');
  assert.equal(recentKind('Riya', []), 'Name');
});
