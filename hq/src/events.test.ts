import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type ContentAdmin, type Staff, type StaffEvent, type StaffEventRow, type TeamEvent } from '@orbit/contract';

import { actSheet, promotedOf, readsPromoted, rereadAfter, afterAct, eventActs, eventFile, eventRow, eventsPath, eventWrite, hostSearch, isId, isPromoted, PROMOTE_PATH, promoteBody, ticketsSold } from './events.ts';

const ID = '0a1b2c3d-0000-4000-8000-00000000000e';
const HOST = '0a1b2c3d-0000-4000-8000-00000000000h'.replace('h', '1');

const event = (over: Partial<StaffEvent['event']> = {}): StaffEvent['event'] => ({
  id: ID,
  hostId: HOST,
  slug: 'open-mic-night',
  status: 'published',
  visibility: 'public',
  title: 'Open Mic Night',
  category: 'comedy',
  startsAt: '2026-12-13T13:30:00.000Z', // 7 PM in India
  endsAt: '2026-12-13T16:30:00.000Z', // 10 PM in India
  timezone: 'Asia/Kolkata',
  place: { venue: 'The Daily Grind', address: '12 Road No. 36', area: 'Jubilee Hills', city: 'Hyderabad', lat: null, lng: null, placeId: null },
  online: false,
  about: null,
  agenda: [],
  faq: [],
  terms: [],
  vibes: [],
  details: {},
  inRoom: false,
  minAge: 18,
  poster: null,
  wide: null,
  wideEdge: null,
  tone: null,
  publishedAt: '2026-12-04T06:00:00.000Z',
  cancelledAt: null,
  cancelReason: null,
  saved: null,
  createdAt: '2026-12-01T06:00:00.000Z',
  updatedAt: '2026-12-04T06:00:00.000Z',
  ...over,
});
const tier = (id: string, name: string, pricePaise: number, sold: number, quantity: number | null) => ({
  id, name, pricePaise, sold, quantity, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, sortOrder: 0,
});
const page = (over: Partial<StaffEvent['event']> = {}, bookings = 90): StaffEvent => ({
  event: event(over),
  host: { id: HOST, name: 'The Daily Grind', slug: 'thedailygrind' },
  tickets: [tier('t1', 'General', 29900, 86, 100), tier('t2', 'Front row', 49900, 0, 20)],
  bookings,
});
const content = (promoted: string[], at: string | null = '2026-12-20T10:00:00.000Z'): ContentAdmin =>
  ({ content: { promoted: promoted.map((href) => ({ href })) }, saved: { promoted: at ? { at, by: 's1' } : null } }) as unknown as ContentAdmin;

test('the list reads as Galaxy: status unless All, the host when chosen, the page', () => {
  assert.equal(eventsPath('all', null, 1), '/galaxy/events?page=1');
  assert.equal(eventsPath('draft', HOST, 2), `/galaxy/events?status=draft&host=${HOST}&page=2`);
  assert.equal(eventsPath('nonsense', 'not-an-id', 1), '/galaxy/events?page=1');
  assert.equal(hostSearch('daily grind'), '/galaxy/hosts?q=daily%20grind');
});

test('a row: host, India day and city; sold when published, else the status', () => {
  const row: StaffEventRow = { id: ID, slug: 's', title: 'Open Mic Night', status: 'published', startsAt: '2026-12-13T13:30:00.000Z', city: 'Hyderabad', createdAt: '', host: { id: HOST, name: 'The Daily Grind' }, sold: 86 };
  assert.deepEqual(eventRow(row), { face: 'ON', title: 'Open Mic Night', sub: 'The Daily Grind · Sun 13 Dec · Hyderabad', figure: { value: '86', label: 'sold' } });
  const r = eventRow({ ...row, status: 'cancelled', city: null, startsAt: null });
  assert.equal(r.sub, 'The Daily Grind');
  assert.deepEqual(r.tag, { text: 'Cancelled', tone: 'bad' });
  const zone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.match(eventRow({ ...row, startsAt: '2026-12-13T20:00:00.000Z' }).sub, /Mon 14 Dec/); // 1:30 AM in India
  } finally {
    process.env.TZ = zone;
  }
});

test('Event3: tags, sold of seats with their worth, lines in India time', () => {
  const f = eventFile(page({ details: {} }), true);
  assert.deepEqual(f.tags.map((t) => t.text), ['Published', 'Promoted']);
  assert.deepEqual(f.big, { value: '86', label: 'of 120 sold · ₹25,714' });
  assert.equal(f.details.place, 'The Daily Grind, Jubilee Hills');
  const zone = process.env.TZ;
  try {
    for (const tz of ['America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kolkata']) {
      process.env.TZ = tz;
      const z = eventFile(page({ endsAt: '2026-12-13T19:00:00.000Z' }), true).details; // ends 12:30 AM the next India day
      assert.equal(z.starts, 'Sun 13 Dec · 7:00 PM', tz);
      assert.equal(z.ends, 'Mon 14 Dec · 12:30 AM', tz);
      assert.equal(z.published, 'Fri 4 Dec', tz);
    }
  } finally {
    process.env.TZ = zone;
  }
  assert.deepEqual(f.tickets.map((t) => t.value), ['₹299 · 86 of 100', '₹499 · 0 of 20']);
  assert.equal(f.onPage, '18+');
  const free = page();
  free.tickets = [tier('t1', 'Free', 0, 12, null)];
  assert.deepEqual(eventFile(free, null).big, { value: '12', label: 'sold' });
  assert.equal(eventFile(free, null).tickets[0]!.value, 'Free · 12 sold');
  assert.deepEqual(eventFile(page({ status: 'cancelled' }), false).tags, [{ text: 'Cancelled', tone: 'bad' }]);
});

test('Unpublish only with no bookings ever; Cancel only before the end, whatever the phone’s zone', () => {
  const zone = process.env.TZ;
  try {
    for (const tz of ['America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kolkata']) {
      process.env.TZ = tz;
      const end = Date.parse('2026-12-13T16:30:00.000Z'); // 10 PM in India
      assert.equal(eventActs(page(), null, end - 1).cancel, true, tz);
      assert.equal(eventActs(page(), null, end).cancel, false, tz); // at the end, as the API's `<=`
      // No end: the start decides, as Galaxy's.
      assert.equal(eventActs(page({ endsAt: null }), null, Date.parse('2026-12-13T13:30:00.000Z')).cancel, false, tz);
      // Neither: never ended.
      assert.equal(eventActs(page({ endsAt: null, startsAt: null }), null, end).cancel, true, tz);
    }
  } finally {
    process.env.TZ = zone;
  }
  const before = Date.parse('2026-12-10T00:00:00.000Z');
  assert.equal(eventActs(page({}, 0), null, before).unpublish, true);
  assert.equal(eventActs(page({}, 1), null, before).unpublish, false); // a cancelled booking counts too: `bookings` is ever
  for (const status of ['draft', 'cancelled'] as const) {
    const a = eventActs(page({ status }, 0), false, before);
    assert.deepEqual([a.unpublish, a.cancel, a.promote], [false, false, null], status);
  }
});

test('Promote shows only to holders of App content, Unpromote whenever it is promoted', () => {
  const staff = (pages: string[]): Staff => ({ owner: false, pages, features: [], confirmed: true });
  // The screen's gate: it reads App content only when readsPromoted, and promotedOf is null (no button) otherwise.
  const c = content(['/event/x']);
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  assert.equal(readsPromoted(staff(['events'])), false);
  assert.equal(readsPromoted(staff(['events', 'app-content'])), true);
  assert.equal(readsPromoted({ ...staff([]), owner: true }), true);
  assert.equal(readsPromoted(null), false);
  assert.equal(promotedOf(staff(['events']), c, 'open-mic-night'), null); // even with a list in hand
  assert.equal(promotedOf(staff(['events', 'app-content']), null, 'open-mic-night'), null); // its read not back, or failed
  assert.equal(promotedOf(staff(['events', 'app-content']), c, 'open-mic-night'), false);
  assert.equal(promotedOf(staff(['app-content']), content(['/event/open-mic-night']), 'open-mic-night'), true);
  assert.equal(eventActs(page(), promotedOf(staff(['events']), c, 'open-mic-night'), now).promote, null);
  assert.equal(eventActs(page(), promotedOf(staff(['events', 'app-content']), c, 'open-mic-night'), now).promote, 'promote');
  assert.equal(eventActs(page({ status: 'cancelled' }), true, now).promote, 'unpromote');
  assert.equal(eventActs(page({ status: 'draft' }), false, now).promote, null);
  assert.equal(isPromoted(content(['/event/open-mic-night']), 'open-mic-night'), true);
});

test('Promote saves the whole list it just read, with that read’s at', () => {
  const c = content(['/event/a', '/event/open-mic-night', '/event/b']);
  assert.deepEqual(promoteBody(c, 'open-mic-night', false), { value: [{ href: '/event/a' }, { href: '/event/b' }], at: '2026-12-20T10:00:00.000Z' });
  assert.deepEqual(promoteBody(c, 'open-mic-night', true), {
    value: [{ href: '/event/a' }, { href: '/event/b' }, { href: '/event/open-mic-night' }],
    at: '2026-12-20T10:00:00.000Z',
  });
  assert.deepEqual(promoteBody(content([], null), 'x', true), { value: [{ href: '/event/x' }], at: null }); // never saved
  const full = content(Array.from({ length: 10 }, (_, i) => `/event/e${i}`));
  assert.ok('error' in promoteBody(full, 'x', true));
  assert.equal((promoteBody(full, 'e3', false) as { value: unknown[] }).value.length, 9); // taking one out always works
  // Other fields of an item (its start and end) go back as they were.
  const timed = { content: { promoted: [{ href: '/event/a', starts: '2026-12-01T00:00:00.000Z' }] }, saved: { promoted: null } } as unknown as ContentAdmin;
  assert.deepEqual(promoteBody(timed, 'b', true), { value: [{ href: '/event/a', starts: '2026-12-01T00:00:00.000Z' }, { href: '/event/b' }], at: null });
  assert.equal(PROMOTE_PATH, '/galaxy/app-content/promoted');
});

test('Unpublish and Cancel send { reason }, as Galaxy', () => {
  assert.deepEqual(eventWrite(ID, 'cancel', 'Venue flooded'), { method: 'POST', path: `/galaxy/events/${ID}/cancel`, body: { reason: 'Venue flooded' }, ms: 60_000 });
  assert.equal(eventWrite(ID, 'unpublish', 'x').ms, undefined);
  // A refusal or a lost answer reads the event again; a 400 (the reason) doesn't.
  assert.deepEqual([409, 0, 500, 503, 400, 403].map(rereadAfter), [true, true, true, true, false, false]);
  assert.equal(eventWrite('a/b', 'unpublish', 'x').path, '/galaxy/events/a%2Fb/unpublish');
  assert.ok(isId(ID));
  assert.ok(!isId('../x'));
});

test('Cancel’s sheet says every booking is refunded, with the count and worth', () => {
  const sheet = actSheet(page(), 'cancel');
  assert.equal(sheet.line, 'Cancels 86 tickets worth ₹25,714 at ticket price. Every paid booking is refunded in full, fees included. It can’t be undone.');
  assert.ok(sheet.bad);
  const one = page();
  one.tickets = [tier('t1', 'General', 29900, 1, null)];
  assert.equal(actSheet(one, 'cancel').line, 'Cancels 1 ticket worth ₹299 at ticket price. Every paid booking is refunded in full, fees included. It can’t be undone.');
  one.tickets = [tier('t1', 'Free', 0, 1, null)];
  assert.equal(actSheet(one, 'cancel').line, 'Cancels 1 free ticket. It can’t be undone.');
  one.tickets = [tier('t1', 'Free', 0, 12, null)];
  assert.equal(actSheet(one, 'cancel').line, 'Cancels 12 free tickets. It can’t be undone.');
  const none = page();
  none.tickets = [];
  assert.equal(actSheet(none, 'cancel').line, 'No tickets are sold. It can’t be undone.');
  assert.deepEqual(ticketsSold(none), { sold: 0, of: null, paise: 0 });
});

test('after a write the page is the API’s answer; a cancel leaves no seat sold', () => {
  const s = page();
  const answer = { ...event({ status: 'cancelled', cancelledAt: '2026-12-10T00:00:00.000Z', cancelReason: 'Flooded' }), onlineLink: 'secret' } as TeamEvent;
  const after = afterAct(s, 'cancel', answer);
  assert.equal(after.event.status, 'cancelled');
  assert.ok(!('onlineLink' in after.event));
  assert.deepEqual(after.tickets.map((t) => t.sold), [0, 0]);
  assert.deepEqual(afterAct(s, 'unpublish', { ...event({ status: 'draft' }), onlineLink: null } as TeamEvent).tickets, s.tickets);
});
