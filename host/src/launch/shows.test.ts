import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HostShow } from '@orbit/contract';

import { pastLine } from './day.ts';
import { leavePath, noEvents, showLine, showSheet, toldLine } from './shows.ts';

const now = Date.parse('2026-12-30T20:00:00+05:30');
const show = (o: Partial<HostShow> = {}): HostShow => ({
  eventId: 'e1', slug: 'late-show', title: 'The Late Show', startsAt: '2027-01-09T21:00:00+05:30', endsAt: '2027-01-09T23:00:00+05:30', timezone: 'Asia/Kolkata',
  venue: 'The Moonshine Room', area: 'Jubilee Hills', city: 'Hyderabad', online: false, host: { name: 'Punchline', slug: 'punchline' }, status: 'published', canLeave: true, later: 0, ...o,
});
const running = { startsAt: '2026-12-30T19:30:00+05:30', endsAt: '2026-12-30T22:00:00+05:30', canLeave: false };

test('a row says when and whose, On now once started, Cancelled when it is', () => {
  assert.equal(showLine(show(), now), 'Sat 9 Jan · 9:00 PM · Punchline');
  assert.equal(showLine(show(running), now), 'On now · Punchline');
  assert.equal(showLine(show({ startsAt: '2026-12-30T21:00:00+05:30' }), now), 'Today · 9:00 PM · Punchline');
  assert.equal(showLine(show({ status: 'cancelled', canLeave: false }), now), 'Sat 9 Jan · Cancelled · Punchline');
  assert.equal(showLine(show({ ...running, status: 'cancelled' }), now), 'Today · Cancelled · Punchline'); // never On now
  assert.equal(showLine(show({ startsAt: '2026-12-20T20:00:00+05:30', endsAt: '2026-12-20T22:00:00+05:30' }), now), 'Sun 20 Dec · 8:00 PM · Punchline');
});

test('past shows fold as past events do', () => {
  const past = Array.from({ length: 14 }, () => show({ startsAt: '2026-12-20T20:00:00+05:30' }));
  assert.equal(pastLine(past, 'show'), '14 shows · last on Sun 20 Dec');
  assert.equal(pastLine(past.slice(0, 1), 'show'), '1 show · last on Sun 20 Dec');
});

test('the sheet: its rows, its page, and what it offers', () => {
  const s = showSheet(show(), now);
  assert.deepEqual(s.rows.map((r) => `${r.label}: ${r.value}`), ['When: Sat 9 Jan, 9:00 PM', 'Where: The Moonshine Room, Jubilee Hills', 'Host: Punchline']);
  assert.equal(s.page, 'https://heyorbit.in/event/late-show');
  assert.equal(s.offer, 'leave');
  assert.equal(showSheet(show({ slug: null }), now).page, null);
  assert.equal(showSheet(show(running), now).offer, 'started');
  assert.equal(showSheet(show(), Date.parse('2027-01-09T21:00:00+05:30')).offer, 'started'); // since the list was read
  assert.equal(showSheet(show({ canLeave: false }), now).offer, null); // its own host is suspended
  const off = showSheet(show({ ...running, status: 'cancelled' }), now);
  assert.equal(off.offer, null);
  assert.deepEqual(off.rows.at(-1), { label: 'Status', value: 'Cancelled' });
});

test('where: the place, Online, else the area or city; no row with none', () => {
  const where = (o: Partial<HostShow>) => showSheet(show(o), now).rows.find((r) => r.label === 'Where')?.value;
  assert.equal(where({ area: null }), 'The Moonshine Room');
  assert.equal(where({ venue: null, area: null, city: null, online: true }), 'Online');
  assert.equal(where({ venue: null, area: null }), 'Hyderabad');
  assert.equal(where({ venue: null, area: null, city: null }), undefined);
});

test('leaving: what its host hears, and the later dates only when there are some', () => {
  assert.equal(toldLine(show()), 'Punchline is told, and can’t add you again.');
  assert.equal(leavePath('h', show({ later: 4 }), false), '/hosts/h/shows/e1');
  assert.equal(leavePath('h', show({ later: 4 }), true), '/hosts/h/shows/e1?rest=1');
  assert.equal(leavePath('h', show(), true), '/hosts/h/shows/e1');
});

test('a host with a draft alone has events of its own', () => {
  const none = { upcoming: [], drafts: [], past: [] };
  assert.equal(noEvents(none), true);
  assert.equal(noEvents({ ...none, drafts: [{} as never] }), false);
});
