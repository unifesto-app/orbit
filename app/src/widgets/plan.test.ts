import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { EventCard, SlotTicket, Ticket } from '@orbit/contract';
import { alpha, palette, role } from '@orbit/tokens';

import { font } from '../theme.ts';
import { EMPTY, heldOpen, type Input, liveAt, liveNext, liveOn, loadDue, lockAt, lockTimeline, menuFor, photosFor, startsNow, ticketAt, ticketTimeline, weekAt, weekTimeline } from './plan.ts';

const ms = (iso: string) => Date.parse(`${iso}:00+05:30`);
const NOW = ms('2027-01-09T18:48'); // the boards' Saturday
const day = 86_400_000;

// Full rows, as the API sends them, with everything that must never get out.
const SECRETS = ['orbit:qr:secret', 'K7MP2XQ9', 'link-secret', 'claim-secret', 'zoom.us', '49900', '99800', 'Meera', 'Arjun', 'Bina', 'Team Nova', 'peanuts', '98480', 'reason-secret'];
const event = (id: string, title: string, start: string, end: string, more: Partial<EventCard> = {}): EventCard => ({
  id, slug: `${id}-slug`, title, category: 'comedy', startsAt: new Date(ms(start)).toISOString(), endsAt: new Date(ms(end)).toISOString(), timezone: 'Asia/Kolkata',
  publishedAt: '2026-12-01T00:00:00Z', status: 'published', visibility: 'public',
  place: { venue: 'The Moon Room', address: 'Road 36, call 98480 22338', area: 'Jubilee Hills', city: 'Hyderabad', lat: 17.4, lng: 78.4 },
  online: false, poster: `https://api/media/${id}-poster.webp`, wide: `https://api/media/${id}-wide.webp`, wideEdge: null, tone: null, pricePaise: 49900,
  tiers: [{ id: 't', name: 'General', pricePaise: 49900, quantity: 100, left: 50, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 4 }],
  host: { id: 'h', slug: 'h', name: 'Bina Rao', kind: 'comedy', city: null, verified: true, logo: null }, distanceKm: null, inRoom: false, ...more,
});
const ticket = (e: EventCard, more: Partial<Ticket> = {}): Ticket => ({
  id: `b-${e.id}`, status: 'confirmed', quantity: 2, admitted: 0, checkedInAt: null, qr: 'orbit:qr:secret', code: 'K7MP2XQ9', link: 'link-secret', createdAt: '2026-12-02T00:00:00Z', cancelledAt: null,
  ticketType: { id: 't', name: 'General', pricePaise: 49900 }, event: e, onlineLink: 'https://zoom.us/j/1', refundAsk: { status: 'open', amountPaise: 99800, answer: 'reason-secret', createdAt: '', decidedAt: null },
  changeRefund: { until: '2027-01-09T00:00:00Z', amountPaise: 99800 }, paid: { amountPaise: 99800, feePaise: 0, backPaise: 99800 }, claims: [{ id: 'c', name: 'Meera Pillai', admitted: 0 }], claimLink: 'claim-secret',
  from: { name: 'Arjun Rao' }, passedTo: null, team: null, names: ['Arjun Rao'], answers: [{ q: 'Allergies?', a: 'peanuts' }] as unknown as Ticket['answers'], ...more,
});
const slot = (start: string, end: string, more: Partial<SlotTicket> = {}): SlotTicket => ({
  id: 's1', venue: { id: 'v', slug: 'kickoff', name: 'Kickoff Arena', kind: 'venue', city: null, verified: true, logo: null }, area: 'Kondapur', address: 'call 98480 22338', lat: 0, lng: 0,
  station: { name: '5-a-side', unit: 'pitch', whole: true }, start: new Date(ms(start)).toISOString(), end: new Date(ms(end)).toISOString(), count: 1, status: 'paid', noShow: false,
  qr: 'orbit:qr:secret', code: 'K7MP2XQ9', admitted: 0, checkedInAt: null, paid: { amountPaise: 99800, feePaise: 0 }, refundPaise: 0, cancel: null, ...more,
});
const late = event('late', 'The Late Show', '2027-01-09T20:00', '2027-01-09T22:00');
const jam = event('jam', 'Rooftop Jam', '2027-01-10T18:00', '2027-01-10T20:00');
const input = (more: Partial<Input>): Input => ({ ...EMPTY, ...more });
const is = <T extends { is: string }, K extends T['is']>(c: T, k: K) => (assert.equal(c.is, k), c as Extract<T, { is: K }>);

test('coming up, then on now, then the next one, then nothing: by itself', () => {
  const line = ticketTimeline(input({ tickets: [ticket(late), ticket(jam)] }), NOW);
  const said = line.map(({ date, card }) => [date.getTime(), card.is === 'none' ? card.line : `${card.title}, ${card.when}`]);
  assert.deepEqual(said, [
    [NOW, 'The Late Show, Tonight 8 PM'],
    [ms('2027-01-09T20:00'), 'The Late Show, On now'],
    [ms('2027-01-09T22:00'), 'Rooftop Jam, Sun 6 PM'],
    [ms('2027-01-10T00:00'), 'Rooftop Jam, Tonight 6 PM'],
    [ms('2027-01-10T18:00'), 'Rooftop Jam, On now'],
    [ms('2027-01-10T20:00'), 'See what’s near you'],
  ]);
  const first = is(line[0]!.card, 'plan');
  assert.deepEqual([first.place, first.till, first.n, first.of, first.link], ['The Moon Room, Jubilee Hills', 'till 10 PM', 2, 'tickets', 'heyorbit://ticket/b-late']);
  assert.deepEqual([first.big, first.small], ['8 PM', 'tonight']); // a tinted home screen
  assert.deepEqual(first.next, [{ title: 'Rooftop Jam', when: 'Sun 6 PM', link: 'heyorbit://ticket/b-jam' }]);
});

test('Android’s words stay true however old they get', () => {
  const card = is(ticketAt(input({ tickets: [ticket(late)] }), NOW, true), 'plan');
  assert.equal(card.when, 'Sat 9 Jan 8 PM');
  assert.equal(is(ticketAt(input({ tickets: [ticket(late)] }), ms('2027-01-09T21:00'), true), 'plan').when, 'Sat 9 Jan 8 PM');
  assert.equal(is(weekAt(input({ near: [jam] }), NOW, true), 'week').events[0]!.when, 'Sun 10 Jan 6 PM');
  const everything = JSON.stringify([ticketAt(full, NOW, true), weekAt(full, NOW, true), menuFor(full, NOW, true)]);
  assert.doesNotMatch(everything, /tonight|today|tomorrow|on now|seats are free/i);
});

test('checked in, two in one day, and a date further off', () => {
  assert.equal(is(ticketAt(input({ tickets: [ticket(late, { admitted: 2, checkedInAt: late.startsAt })] }), NOW), 'plan').when, 'All 2 in');
  const midnight = event('mid', 'Midnight Set', '2027-01-09T23:30', '2027-01-10T02:00');
  const two = is(ticketAt(input({ tickets: [ticket(late), ticket(midnight)] }), NOW), 'plan');
  assert.deepEqual(two.also, { title: 'Midnight Set', when: '11:30 PM' });
  assert.equal(two.link, 'heyorbit://ticket/b-late');
  assert.equal(is(ticketAt(input({ tickets: [ticket(event('far', 'Far', '2027-01-20T18:00', '2027-01-20T20:00'))] }), NOW), 'plan').when, 'Wed 20 Jan 6 PM');
});

test('news: a date the host moved, and a cancellation, for 3 days or till its day', () => {
  const was = startsNow({}, [ticket(late)], NOW - day);
  const later = { ...late, startsAt: new Date(ms('2027-01-17T19:00')).toISOString(), endsAt: new Date(ms('2027-01-17T21:00')).toISOString() };
  const starts = startsNow(was, [ticket(later)], NOW);
  assert.deepEqual(startsNow(starts, [ticket(later)], NOW + 5), starts); // since when it's known, not each time it's read
  const i = input({ tickets: [ticket(later)], starts });
  const moved = is(ticketAt(i, NOW), 'note');
  assert.deepEqual([moved.line, moved.when, moved.button, moved.paper], ['The date moved', 'Now Sun 17 Jan 7 PM', 'View ticket', true]);
  assert.equal(ticketAt(i, NOW + 3 * day).is, 'plan');
  const off = input({ tickets: [ticket(jam, { status: 'cancelledByHost', cancelledAt: new Date(NOW - 60_000).toISOString(), qr: null })] });
  assert.equal(is(ticketAt(off, NOW), 'note').line, 'Cancelled by the host');
  assert.equal(ticketAt(off, ms('2027-01-10T18:00')).is, 'none');
  for (const status of ['cancelled'] as const) assert.equal(ticketAt(input({ tickets: [ticket(jam, { status, passedTo: { name: 'Bina' } })] }), NOW).is, 'none');
});

test('a slot, a slot released, an online event', () => {
  const s = is(ticketAt(input({ slots: [slot('2027-01-12T19:00', '2027-01-12T20:00')] }), NOW), 'note');
  assert.deepEqual([s.title, s.line, s.when, s.link, s.paper], ['Kickoff Arena', '5-a-side, 1 pitch', 'Tue 7 to 8 PM', 'heyorbit://slot-ticket/s1', undefined]);
  const gone = is(ticketAt(input({ gone: [slot('2027-01-09T18:30', '2027-01-09T19:30', { status: 'released', noShow: true })] }), NOW), 'note');
  assert.deepEqual([gone.line, gone.when, gone.button], ['Released, you didn’t check in', undefined, undefined]);
  const online = is(ticketAt(input({ tickets: [ticket(event('w', 'Writing Room', '2027-01-09T21:00', '2027-01-09T22:00', { place: null, online: true }))] }), NOW), 'note');
  assert.deepEqual([online.line, online.when, online.button], ['Online', 'Tonight 9 PM', 'Join online']);
});

const sale = (e: EventCard, opens: string): EventCard => ({ ...e, tiers: e.tiers.map((t) => ({ ...t, salesStartAt: new Date(ms(opens)).toISOString() })) });
test('booking that opens today on a saved event, and freed seats: after today’s plan, before a later one', () => {
  const run = sale(event('run', 'City 10K', '2027-01-17T06:00', '2027-01-17T09:00'), '2027-01-09T19:00');
  const i = input({ saved: [run], tickets: [ticket(jam)] });
  assert.deepEqual(ticketTimeline(i, NOW).slice(0, 3).map((e) => e.card.is !== 'none' && [e.card.title, e.card.when, e.card.link]), [
    ['City 10K', 'Booking opens 7 PM', 'heyorbit://event/run-slug'],
    ['City 10K', 'Booking open', 'heyorbit://book/run-slug'],
    ['Rooftop Jam', 'Sun 6 PM', 'heyorbit://ticket/b-jam'],
  ]);
  assert.equal(is(ticketAt(input({ saved: [run], tickets: [ticket(late)] }), NOW), 'plan').title, 'The Late Show');
  assert.equal(ticketAt(input({ saved: [run] }), NOW - day).is, 'none');
  const free = input({ free: [{ event: jam, at: NOW - 60_000 }] });
  assert.deepEqual(is(ticketAt(free, NOW), 'note').when, 'Seats are free');
  assert.equal(ticketAt(free, NOW + 2 * 3_600_000).is, 'none');
  assert.equal(is(ticketAt({ ...free, tickets: [ticket(jam)] }, NOW), 'plan').title, 'Rooftop Jam');
});

test('Android: a saved event’s booking only with no ticket or slot to come, in words that stay true', () => {
  const run = sale(event('run', 'City 10K', '2027-01-17T06:00', '2027-01-17T09:00'), '2027-01-09T19:00');
  const card = is(ticketAt(input({ saved: [run] }), NOW, true), 'plan');
  assert.deepEqual([card.title, card.when, card.link], ['City 10K', 'Booking from Sat 9 Jan 7 PM', 'heyorbit://event/run-slug']);
  assert.equal(is(ticketAt(input({ saved: [run], tickets: [ticket(jam)] }), NOW, true), 'plan').title, 'Rooftop Jam');
  assert.equal(is(ticketAt(input({ saved: [run], slots: [slot('2027-01-12T19:00', '2027-01-12T20:00')] }), NOW, true), 'note').title, 'Kickoff Arena');
});

test('tonight’s show goes ahead of a fest that started yesterday, from 3 hours before till it ends', () => {
  const fest = event('fest', 'Two Day Fest', '2027-01-08T10:00', '2027-01-10T23:00');
  const i = input({ tickets: [ticket(fest), ticket(late)] });
  const said = (line: { date: Date; card: { title?: string } }[]) => line.map((e) => [e.date.getTime(), e.card.title]).filter(([, title], k, all) => title !== all[k - 1]?.[1]);
  const turns = [[ms('2027-01-09T12:00'), 'Two Day Fest'], [ms('2027-01-09T17:00'), 'The Late Show'], [ms('2027-01-09T22:00'), 'Two Day Fest']];
  assert.deepEqual(said(ticketTimeline(i, ms('2027-01-09T12:00')) as Parameters<typeof said>[0]).slice(0, 3), turns);
  assert.deepEqual(said(lockTimeline(i, ms('2027-01-09T12:00'))).slice(0, 3), turns);
  for (const android of [true, false]) {
    assert.equal(menuFor(i, NOW, android)[0]!.href, '/ticket/b-late');
    assert.equal(menuFor(i, ms('2027-01-09T16:59'), android)[0]!.href, '/ticket/b-fest');
  }
  // A show past midnight keeps its place till it ends; one the host cancelled takes nobody's.
  const past = input({ tickets: [ticket(fest), ticket({ ...late, endsAt: new Date(ms('2027-01-10T01:00')).toISOString() })] });
  assert.equal(is(ticketAt(past, ms('2027-01-10T00:30')), 'plan').title, 'The Late Show');
  const off = input({ tickets: [ticket(fest), ticket(late, { status: 'cancelledByHost', cancelledAt: new Date(NOW).toISOString() })] });
  assert.equal(is(ticketAt(off, NOW), 'plan').title, 'Two Day Fest');
});

test('back at the front, the tickets are asked for again unless they were within a minute', () => {
  assert.deepEqual([loadDue(null, NOW), loadDue(NOW - 59_999, NOW), loadDue(NOW - 60_000, NOW), loadDue(NOW + 5, NOW)], [true, false, true, true]);
});

test('nothing booked: how many are near you this week, or no number', () => {
  const none = is(ticketAt(input({ near: [late, jam, event('x', 'X', '2027-02-10T18:00', '2027-02-10T20:00')] }), NOW), 'none');
  assert.deepEqual([none.n, none.line], ['2', 'near you this week']);
  const many = Array.from({ length: 100 }, (_, k) => ({ ...jam, id: `j${k}` }));
  assert.equal(is(ticketAt(input({ near: many }), NOW), 'none').n, '100+');
  assert.equal(is(ticketAt(EMPTY, NOW), 'none').n, undefined);
  assert.equal(is(weekAt(EMPTY, NOW), 'none').line, 'See what’s near you');
});

test('near you this week: three, each its own link, never one they hold', () => {
  const week = is(weekAt(input({ near: [late, jam, { ...jam, id: 'a', slug: 'a', minAge: 21 }, { ...jam, id: 'b', slug: 'b' }, { ...jam, id: 'c', slug: 'c' }], tickets: [ticket(late)] }), NOW), 'week');
  assert.deepEqual(week.events.map((e) => [e.title, e.link]), [['Rooftop Jam', 'heyorbit://event/jam-slug'], ['Rooftop Jam (21+)', 'heyorbit://event/a'], ['Rooftop Jam', 'heyorbit://event/b']]);
  assert.equal(weekTimeline(input({ near: [late] }), NOW).at(-1)!.card.is, 'none');
});

test('the lock screen: the time today, a countdown from 3 hours before, then how many tickets', () => {
  const i = input({ tickets: [ticket(late)] });
  assert.deepEqual(lockAt(i, NOW), { link: 'heyorbit://ticket/b-late', title: 'The Late Show', line: '8 PM, The Moon Room', brief: 'The Late Show 8 PM', big: '1h 15', small: 'to go', share: 1 - 75 / 180 });
  assert.equal(lockAt(i, ms('2027-01-09T19:05')).big, '55 min');
  const now = lockAt(i, ms('2027-01-09T20:30'));
  assert.deepEqual([now.big, now.small, now.line, now.brief], ['2', 'tickets', 'On now', 'The Late Show, on now']);
  assert.deepEqual([lockAt(input({ near: [jam] }), NOW).brief, lockAt(EMPTY, NOW).brief], ['1 near you this week', 'See what’s near you']);
  const line = lockTimeline(i, NOW);
  assert.ok(line.length > 12 && line.length < 20, String(line.length));
});

test('a long list still ends in words that stay true', () => {
  const many = Array.from({ length: 30 }, (_, k) => ticket(event(`e${k}`, `Show ${k}`, `2027-01-${String(10 + (k % 20)).padStart(2, '0')}T18:00`, `2027-01-${String(10 + (k % 20)).padStart(2, '0')}T20:00`)));
  const line = ticketTimeline(input({ tickets: many }), NOW);
  assert.equal(line.length, 13);
  assert.match(is(line.at(-1)!.card, 'plan').when, /^\w{3} \d+ Jan 6 PM$/);
});

test('the menu: a ticket line only with one to come, Android’s 10 characters, and signed out only what works', () => {
  const i = input({ tickets: [ticket(jam, { status: 'cancelledByHost', cancelledAt: new Date(NOW).toISOString() }), ticket(event('z', 'Later', '2027-01-20T18:00', '2027-01-20T20:00'))] });
  assert.deepEqual(menuFor(i, NOW, false).map((x) => [x.title, x.subtitle, x.href]), [
    ['View ticket', 'Later, Wed 20 Jan 6 PM', '/ticket/b-z'], ['Search', undefined, '/search'], ['Saved', undefined, '/account/saved'], ['Ask Orbit', undefined, '/chat'],
  ]);
  for (const x of [...menuFor(i, NOW, true), ...menuFor(null, NOW, true)]) assert.ok(x.title.length <= 10, x.title);
  assert.deepEqual(menuFor(EMPTY, NOW, false).map((x) => x.title), ['Search', 'Saved', 'Ask Orbit']);
  assert.deepEqual(menuFor(null, NOW, false).map((x) => x.title), ['Search', 'Sign in']);
});

test('pictures: the next plan’s and the week’s three, four at most, and only ones on the phone are drawn', () => {
  const near = ['a', 'b', 'c', 'd'].map((id) => event(id, id, '2027-01-11T18:00', '2027-01-11T20:00', id === 'b' ? { wide: null } : {}));
  const i = input({ tickets: [ticket(late), ticket(jam)], near });
  assert.deepEqual(photosFor(i, NOW).map((p) => p.url.split('/').pop()), ['late-wide.webp', 'a-wide.webp', 'b-poster.webp', 'c-wide.webp']);
  assert.deepEqual(photosFor(i, NOW).map((p) => p.wide), [true, true, false, true]);
  assert.ok(!('photo' in ticketAt(i, NOW)));
  assert.equal(is(ticketAt({ ...i, photos: { [late.wide!]: 'file:///w/p.png' } }, NOW), 'plan').photo, 'file:///w/p.png');
});

const HELD = { title: 'Kickoff Arena', what: '5-a-side', start: ms('2027-01-12T19:00'), end: ms('2027-01-12T20:00'), until: NOW + 372_000 };
test('the Live Activity: a ticket from an hour before to 30 minutes in, both halves in one card', () => {
  const i = input({ tickets: [ticket(late)] });
  assert.deepEqual(liveAt(i, null, NOW), { card: null, again: ms('2027-01-09T19:00') });
  const { card, again } = liveAt(i, null, ms('2027-01-09T19:00'));
  assert.equal(again, ms('2027-01-09T20:00'));
  assert.deepEqual(card, {
    link: 'heyorbit://ticket/b-late', title: 'The Late Show', line: 'The Moon Room', under: 'The Moon Room, 8 PM', since: ms('2027-01-09T19:00'), at: ms('2027-01-09T20:00'), small: 'to start',
    n: 2, foot: 'tickets', button: 'View ticket', thenLine: 'The Moon Room', then: 'Started', thenSmall: '8 PM', // all the closed app can say
  });
  const on = liveAt(i, null, ms('2027-01-09T20:29')).card!; // the app is open: the board's words, till the end
  assert.deepEqual([on.big, on.small, on.at, on.then, on.thenSmall], ['On now', 'till 10 PM', ms('2027-01-09T22:00'), 'Started', '8 PM']);
  assert.equal(liveAt(i, null, ms('2027-01-09T20:30')).card, null);
  for (const status of ['cancelled', 'cancelledByHost'] as const) assert.equal(liveAt(input({ tickets: [ticket(late, { status })] }), null, ms('2027-01-09T19:30')).card, null);
});

test('the Live Activity: a slot to its end, all in, and a start moved tonight', () => {
  const s = input({ slots: [slot('2027-01-09T19:00', '2027-01-09T20:00')] });
  const c = liveAt(s, null, NOW).card!;
  assert.deepEqual([c.line, c.foot, c.thenLine, c.thenSmall, c.end], ['5-a-side, 7 to 8 PM', '1 pitch', '5-a-side, 1 pitch', 'left, till 8 PM', ms('2027-01-09T20:00')]);
  assert.ok(liveAt(s, null, ms('2027-01-09T19:59')).card);
  assert.deepEqual(liveAt(s, null, ms('2027-01-09T20:00')), { card: null, again: null });
  assert.equal(liveAt(input({ slots: [slot('2027-01-09T19:00', '2027-01-09T20:00', { status: 'released' })] }), null, NOW).card, null);
  const all = liveAt(input({ tickets: [ticket(late, { admitted: 2 })] }), null, ms('2027-01-09T19:30')).card!;
  assert.deepEqual([all.line, all.big, all.small, all.foot], ['Starts 8 PM', 'All 2 in', '', undefined]);
  assert.equal(liveAt(input({ tickets: [ticket(late, { admitted: 2 })] }), null, ms('2027-01-09T20:00')).card, null);
  const later = { ...late, startsAt: new Date(ms('2027-01-09T20:30')).toISOString() };
  const starts = startsNow(startsNow({}, [ticket(late)], NOW), [ticket(later)], ms('2027-01-09T19:10'));
  const moved = liveAt(input({ tickets: [ticket(later)], starts }), null, ms('2027-01-09T19:10')).card!;
  assert.deepEqual([moved.line, moved.big, moved.small, moved.at], ['was 8 PM', '8:30 PM', 'new start', ms('2027-01-09T20:30')]);
});

test('one Live Activity: the hold being paid for, then the widgets’ own order', () => {
  const fest = event('fest', 'Two Day Fest', '2027-01-08T19:40', '2027-01-10T23:00');
  const i = input({ tickets: [ticket(fest), ticket(late)], slots: [slot('2027-01-09T19:00', '2027-01-09T20:00')] });
  const t = ms('2027-01-09T19:05');
  assert.equal(liveAt(i, { ...HELD, until: t + 1 }, t).card!.link, `heyorbit://held/${t + 1}`);
  assert.equal(liveAt(i, { ...HELD, until: t }, t).card!.title, 'Kickoff Arena'); // lapsed: the slot at 7
  assert.equal(liveAt(i, null, ms('2027-01-09T20:10')).card!.title, 'The Late Show');
  const tonight = input({ tickets: [ticket({ ...fest, startsAt: new Date(ms('2027-01-08T23:55')).toISOString() }), ticket(event('mid', 'Midnight Set', '2027-01-09T00:15', '2027-01-09T02:00'))] });
  assert.equal(liveAt(tonight, null, ms('2027-01-09T00:05')).card!.title, 'Midnight Set');
  const c = liveAt(EMPTY, HELD, NOW).card!;
  assert.deepEqual([c.title, c.line, c.at - c.since, c.foot, c.button], ['Kickoff Arena', '5-a-side, Tue 7 to 8 PM', 600_000, 'Held while you pay', 'Back to Orbit']);
  assert.deepEqual([c.then, c.thenSmall], ['Open Orbit', 'to see your booking']); // true whether they paid or not
  assert.doesNotMatch(JSON.stringify(c), /ended|failed|expired/i);
});

test('the Live Activity that’s up: taken over, swiped away, ended, or its start refused', () => {
  const [a, h] = [{ link: 'a', since: 1 }, { link: 'h', since: 2 }];
  const up = { id: 'A', ...a };
  assert.deepEqual(liveNext(null, [], a, NOW), { end: [], start: true, keep: { gone: {} } }); // kept with none up, should the start throw
  assert.deepEqual(liveNext({ up, gone: {} }, ['A', 'Z'], a, NOW), { end: ['Z'], update: 'A', keep: { up, gone: {} } }); // a later launch, and a stray
  assert.deepEqual(liveNext({ up, gone: {} }, ['A'], null, NOW), { end: ['A'], keep: { gone: {} } });
  // Ended for a hold, whether or not the hold's started: back after it.
  const held = liveNext({ up, gone: {} }, ['A'], h, NOW);
  assert.deepEqual(held, { end: ['A'], start: true, keep: { gone: {} } });
  assert.equal(liveNext(held.keep, [], a, NOW).start, true);
  // Swiped away: not back, even after a hold's has run.
  const swiped = liveNext({ up, gone: {} }, [], a, NOW);
  assert.deepEqual(swiped, { end: [], keep: { gone: { 'a|1': NOW } } });
  const after = liveNext({ up, gone: {} }, [], h, NOW);
  assert.equal(after.start, true);
  assert.equal(liveNext({ ...after.keep, up: { id: 'H', ...h } }, ['H'], a, NOW + 5).start, undefined);
  assert.deepEqual(liveNext(swiped.keep, [], null, NOW + day).keep, { gone: {} });
  // Its start moved: the one that's up moves on. Ended by the API for it, it's back for the new time.
  const moved = { ...a, since: 9 };
  assert.deepEqual(liveNext({ up, gone: {} }, ['A'], moved, NOW), { end: [], update: 'A', keep: { up: { id: 'A', ...moved }, gone: {} } });
  assert.equal(liveNext({ up, gone: {} }, [], moved, NOW).start, true);
});

test('a hold’s link: the app as it was, or Tickets when it was closed; any other link isn’t its', () => {
  assert.deepEqual(['heyorbit://ticket/b-1', 'heyorbit://slot-ticket/s-1', 'heyorbit://held/1'].map(liveOn), [{ on: 'ticket', id: 'b-1' }, { on: 'slot', id: 's-1' }, undefined]);
  const to = liveAt(EMPTY, HELD, NOW).card!.link;
  assert.deepEqual([heldOpen(to, false), heldOpen(to, true)], [null, '/account/tickets']);
  for (const url of ['heyorbit://ticket/b-late', 'heyorbit:///', '/', 'https://heyorbit.in/held/1']) assert.equal(heldOpen(url, true), undefined, url);
});

test('the Live Activity’s own colours and font are the tokens’ and the theme’s', () => {
  const body = /const look = \{([^}]*)\}/.exec(readFileSync(new URL('./live.tsx', import.meta.url), 'utf8'))![1]!;
  const look = Object.fromEntries([...body.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(look, { ground: alpha(palette.charcoal, 0.94), text: palette.stone, dim: role.text2, fill: role.line, accent: role.accent, face: font.num });
});

test('the Live Activity has its own small picture, only while it’s up', () => {
  const i = input({ tickets: [ticket(late)] });
  assert.ok(!photosFor(i, NOW).some((p) => p.mini));
  assert.deepEqual(photosFor(i, ms('2027-01-09T19:30')).filter((p) => p.mini), [{ url: late.wide, wide: true, mini: true }]);
});

// Every state at once, for the promise below.
const full: Input = {
  tickets: [
    ticket(late, { admitted: 1 }), ticket(jam), ticket(event('on', 'Writing Room', '2027-01-11T21:00', '2027-01-11T22:00', { place: null, online: true })),
    ticket(event('can', 'Indie Fest', '2027-01-12T18:00', '2027-01-12T20:00'), { status: 'cancelledByHost', cancelledAt: new Date(NOW).toISOString() }),
    ticket(event('team', 'Hack Day', '2027-01-13T18:00', '2027-01-13T20:00'), { team: { name: 'Team Nova', lead: true, open: 1, short: 0, members: [{ name: 'Meera', lead: true, you: true }] } }),
    ticket(event('gone', 'Passed', '2027-01-14T18:00', '2027-01-14T20:00'), { status: 'cancelled', passedTo: { name: 'Bina Rao' } }),
  ],
  slots: [slot('2027-01-12T19:00', '2027-01-12T20:00')],
  gone: [slot('2027-01-13T19:00', '2027-01-13T20:00', { id: 's2', status: 'refunded' })],
  starts: { 'b-jam': { at: jam.startsAt, moved: NOW } },
  saved: [sale(event('run', 'City 10K', '2027-01-17T06:00', '2027-01-17T09:00'), '2027-01-10T21:00')],
  free: [{ event: event('wait', 'Sold Out Show', '2027-01-15T18:00', '2027-01-15T20:00'), at: NOW }],
  near: [event('n1', 'Open Mic', '2027-01-14T20:00', '2027-01-14T22:00')],
  photos: {},
};
test('nothing private gets out, in any state at any time, on either phone', () => {
  const everything = [
    // Each ticket and slot on its own leads too, not only the first.
    ...[full, ...full.tickets.map((t) => ({ ...full, tickets: [t], slots: [], gone: [] })), { ...full, tickets: [] }, { ...full, tickets: [], slots: [] }, { ...full, tickets: [], slots: [], gone: [] }].flatMap((i) => [
      ticketTimeline(i, NOW), lockTimeline(i, NOW), weekTimeline(i, NOW), ticketAt(i, NOW, true), weekAt(i, NOW, true), menuFor(i, NOW, false), menuFor(i, NOW, true),
      ...[...i.tickets.map((t) => t.event.startsAt), ...i.slots.map((x) => x.start)].flatMap((s) => [-30, 10].map((m) => liveAt(i, null, Date.parse(s) + m * 60_000).card ?? [])),
      liveAt(i, HELD, NOW).card,
    ]),
  ];
  const json = JSON.stringify(everything);
  for (const said of ['The date moved', 'Cancelled by the host', 'Join online', 'Kickoff Arena', 'Seats are free', 'Booking open', '1 of 2 in', 'Held while you pay', 'left, till 8 PM', 'till 10 PM']) assert.ok(json.includes(said), said);
  for (const secret of SECRETS) assert.ok(JSON.stringify(full).includes(secret), `the test feeds ${secret}`);
  for (const secret of SECRETS) assert.ok(!json.includes(secret), secret);
  assert.doesNotMatch(json, /₹|null|https?:/);
});
