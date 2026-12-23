import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Staff, StaffReportDetail, StaffRoom, StaffRoomMember } from '@orbit/contract';

import { afterBar, afterRemove, cardActs, cardSub, cardTag, dayShort, hm, reportRow, reportView, roomFacts, roomRow, sheetLine } from './reports.ts';
import { target } from './routes.ts';

process.env.TZ = 'America/Los_Angeles'; // India's time whatever the phone's zone
const staff = (pages: string[], owner = false): Staff => ({ owner, pages, features: [], confirmed: true });
const NOW = Date.parse('2026-12-23T10:00:00+05:30'); // a Wednesday

const report = (over: Partial<StaffReportDetail> = {}): StaffReportDetail => ({
  id: 'r1',
  status: 'open',
  reason: 'spam',
  note: 'Someone keeps posting a promo link.',
  createdAt: '2026-12-23T08:15:00+05:30',
  subject: { kind: 'event', id: 'e 1/x', slug: 'indie', name: 'Indie Nights Live' },
  reporter: { id: 'u9', name: 'Meera I.', phone: '+919876504410', email: null },
  openOnSubject: 2,
  staffNote: null,
  decidedBy: null,
  decidedAt: null,
  ...over,
});
const hrefs = (v: ReturnType<typeof reportView>) => Object.fromEntries([...v.report, ...v.about].filter((l) => l.href).map((l) => [l.key, l.href]));

test('a report row: the subject, kind · reason · open count, and when', () => {
  const r = reportRow(report(), NOW);
  assert.deepEqual(r, { id: 'r1', face: 'IL', shape: 'thing', title: 'Indie Nights Live', sub: 'Event · Spam · 2 open', side: '8:15' });
  const person = reportRow(report({ createdAt: '2026-12-22T20:00:00+05:30', subject: { kind: 'person', id: 'e1', slug: 's', name: 'Gig', person: { userId: 'u1', name: null, memberId: null, line: null } } }), NOW);
  assert.equal(person.title, 'No name yet');
  assert.equal(person.shape, 'person');
  assert.equal(person.side, 'Yesterday');
});

test('Event, Host and Room lines open their pages, paths built from the ids and encoded, for holders only', () => {
  const all = staff([], true);
  assert.deepEqual(hrefs(reportView(report(), all, NOW)), { by: '/users/u9', event: '/events/e%201%2Fx' });
  assert.deepEqual(hrefs(reportView(report({ subject: { kind: 'host', id: 'h1', slug: 'h', name: 'Smash Arena' } }), all, NOW)), { by: '/users/u9', host: '/hosts/h1' });
  const person = report({ subject: { kind: 'person', id: 'e1', slug: 's', name: 'Gig', person: { userId: 'u1', name: 'Vikram', memberId: 'm#1', line: 'hi' } } });
  const v = reportView(person, all, NOW);
  assert.equal(v.title, 'Vikram in Gig');
  assert.deepEqual(hrefs(v), { by: '/users/u9', person: '/users/u1', room: '/rooms/e1?member=m%231', event: '/events/e1' });
  // Built here, the room opens with its id and the member to show; on the web, Galaxy's anchor.
  assert.deepEqual(target(v.about.find((l) => l.key === 'room')!.href!, new Set(['/rooms/[id]'])), { native: { pathname: '/rooms/[id]', params: { id: 'e1', member: 'm#1' } } });
  assert.deepEqual(target('/events/e%201%2Fx', new Set()), { web: 'https://hq.heyorbit.in/events/e%201%2Fx' });
  // Reports alone: names, no links, no Room line.
  const only = reportView(person, staff(['reports']), NOW);
  assert.deepEqual(hrefs(only), {});
  assert.ok(!only.about.some((l) => l.key === 'room'));
  assert.deepEqual(hrefs(reportView(report(), staff(['reports', 'events']), NOW)), { event: '/events/e%201%2Fx' });
});

test('a report page: tags, contact, decided and staff note; actions only while open', () => {
  const v = reportView(report(), staff(['reports']), NOW);
  assert.deepEqual(v.tags, [{ text: 'Open', tone: 'act' }, { text: 'Event', tone: 'plain' }, { text: '2 open', tone: 'plain' }]);
  assert.equal(v.report.find((l) => l.key === 'by')!.value, 'Meera I. · +91 98765 04410');
  assert.equal(v.report.find((l) => l.key === 'sent')!.value, 'Today 8:15');
  assert.ok(v.open);
  const done = reportView(report({ status: 'resolved', decidedAt: '2026-12-23T09:00:00+05:30', decidedBy: { id: 's', name: 'Asha' }, staffNote: 'Talked to host' }), null, NOW);
  assert.ok(!done.open);
  assert.equal(done.report.find((l) => l.key === 'decided')!.value, 'Today 9:00 by Asha');
  assert.equal(done.report.find((l) => l.key === 'staffNote')!.value, 'Talked to host');
});

const member = (over: Partial<StaffRoomMember> = {}): StaffRoomMember => ({
  id: 'm1',
  userId: 'u1',
  name: 'Rahul Verma',
  line: 'DM for passes',
  reach: [{ label: 'Phone', value: '+91' }],
  joinedAt: '2026-12-22T20:12:00+05:30',
  leftAt: null,
  removedAt: null,
  removedBy: null,
  barred: false,
  letIn: true,
  ...over,
});
const roomRowOf = { eventId: 'e1', slug: 's', title: 'Indie Nights Live', hostName: 'Indie Nights', status: 'published', startsAt: '2026-12-22T18:00:00+05:30', closesAt: '2026-12-24T01:00:00+05:30', members: 2, removed: 0 };

test('India clock and days, whatever the zone', () => {
  assert.equal(hm('2026-12-22T18:00:00+05:30'), '6 pm');
  assert.equal(hm('2026-12-22T00:05:00+05:30'), '12:05 am');
  assert.equal(dayShort('2026-12-18T18:00:00+05:30', NOW), 'Fri');
  assert.equal(dayShort('2026-12-01T18:00:00+05:30', NOW), '1 Dec');
});

test('a room row and its facts', () => {
  assert.equal(roomRow(roomRowOf, NOW).sub, 'Indie Nights · closes 1 am'); // tonight, past midnight
  assert.equal(roomRow({ ...roomRowOf, closesAt: '2026-12-24T23:00:00+05:30' }, NOW).sub, 'Indie Nights · closes Thu 11 pm'); // more than a day off
  assert.equal(roomRow({ ...roomRowOf, status: 'cancelled' }, NOW).sub, 'Indie Nights · Cancelled');
  assert.equal(roomRow({ ...roomRowOf, startsAt: '2026-12-26T17:00:00+05:30' }, NOW).sub, 'Indie Nights · opens Sat 5 pm');
  assert.equal(roomRow({ ...roomRowOf, closesAt: '2026-12-21T01:00:00+05:30' }, NOW).sub, 'Indie Nights · closed Mon');
  assert.deepEqual(roomFacts(roomRowOf, NOW).map((f) => [f.value, f.label, f.day]), [
    ['2', 'In the room', undefined],
    ['0', 'Removed', undefined],
    ['6 pm', 'Opened', 'Tue'],
    ['1 am', 'Closes', 'Thu'],
  ]);
});

test('a card: its tag, line and sheet line', () => {
  assert.deepEqual(cardTag(member()), { text: 'In', tone: 'plain' });
  assert.deepEqual(cardTag(member({ letIn: false })), { text: 'Not in yet', tone: 'plain' });
  assert.deepEqual(cardTag(member({ leftAt: 'x' })), { text: 'Left', tone: 'plain' });
  assert.deepEqual(cardTag(member({ leftAt: 'x', removedAt: 'y' })), { text: 'Removed', tone: 'bad' });
  assert.equal(cardSub(member()), '“DM for passes” · shares phone');
  assert.equal(cardSub(member({ barred: true })), 'Barred from rooms · “DM for passes” · shares phone');
  assert.equal(sheetLine(member({ removedAt: 'x', removedBy: 'Asha', barred: true }), NOW), '“DM for passes” · joined Tue 8:12 pm · removed by Asha · barred from rooms');
});

test('Bar from rooms shows only to holders of Rooms, and only while they aren’t barred', () => {
  assert.deepEqual(cardActs(staff(['rooms']), member()), { remove: true, bar: true });
  assert.deepEqual(cardActs(staff([], true), member()), { remove: true, bar: true });
  assert.deepEqual(cardActs(staff(['reports', 'users']), member()), { remove: false, bar: false });
  assert.deepEqual(cardActs(null, member()), { remove: false, bar: false });
  assert.deepEqual(cardActs(staff(['rooms']), member({ barred: true })), { remove: true, bar: false });
  assert.deepEqual(cardActs(staff(['rooms']), member({ removedAt: 'x' })), { remove: false, bar: true });
});

test('after a write the room changes in place, as the API made it', () => {
  const room: StaffRoom = { room: roomRowOf, members: [member(), member({ id: 'm2', userId: 'u2' }), member({ id: 'm3', leftAt: 'x' })] };
  const gone = afterRemove(room, 'm1', 'Asha', NOW);
  assert.equal(gone.room.members, 1);
  assert.equal(gone.room.removed, 1);
  assert.equal(gone.members[0]!.removedBy, 'Asha');
  assert.equal(afterRemove(gone, 'm1', 'Asha', NOW), gone); // already down: nothing moves
  assert.equal(afterRemove(room, 'm3', null, NOW).room.members, 2); // a card that left wasn't counted in
  assert.deepEqual(afterBar(room, 'm1').members.map((m) => m.barred), [true, false, true]); // every card of u1
});
