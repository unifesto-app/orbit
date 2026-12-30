import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DoorGuests, EventStats, HostEvents, HostMoney, Me, RefundAsk, TeamEvent } from '@orbit/contract';

import { variants } from '../../variants.ts';
import type { Card } from '../widgetCard.ts';
import { doorIs, doorNow, doorScan, type DoorSeen, doorUp, eventSeen, type HostNow, hostSeen, isAnswer, type Kept, launchMenu, launchMoments, launchPlan, places, prune, type Who } from './widgetPlan.ts';

const MIN = 60_000;
const now = Date.parse('2027-01-09T18:48:00+05:30');
const ist = (s: string) => Date.parse(`${s}+05:30`);

test('the activity’s counts, title and age, and its tap opens the scanner on that door', () => {
  assert.deepEqual(doorNow('The Late Show', { in: 31, booked: 186 }, now), { title: 'The Late Show', in: 31, of: 186, old: '6:48 PM' });
  assert.equal(doorScan('h1', 'e1'), `${variants.launch.scheme}://go?to=scan&host=h1&event=e1`);
  const k: Kept = { hosts: {}, door: { host: 'h1', event: 'e1', title: 'The Late Show', in: 31, of: 186, at: now, closes: now + MIN } };
  assert.deepEqual(doorUp(k, now), { link: doorScan('h1', 'e1'), key: '', ends: now + MIN, as: { on: 'door', id: 'e1' } });
  assert.equal(doorUp(k, now + 2 * MIN), null); // closed while the app was: what's still up is ended
  assert.equal(doorUp({ hosts: {} }, now), null);
});

test('nothing about a guest gets into the activity, whatever the door’s read carries', () => {
  const guest = { id: 'b1', name: 'Meera Pillai', quantity: 2, admitted: 1, checkedInAt: null, names: ['Arjun Rao'], code: 'K7MP2XQ9', qr: 'orbit:qr:secret', pricePaise: 49900 };
  const door = { guests: [guest], booked: 186, in: 31, title: 'The Late Show', minAge: 18, ...{ phone: '+919876543210', email: 'meera@example.com' } } as DoorGuests;
  const plan = doorNow('The Late Show', door, now);
  assert.deepEqual(Object.keys(plan).sort(), ['in', 'of', 'old', 'title']);
  const json = JSON.stringify(plan);
  for (const secret of ['Meera', 'Arjun', 'K7MP2XQ9', 'secret', '49900', 'b1', '98765', '@', '₹']) assert.ok(!json.includes(secret), secret);
});

test('a door opens 24 hours before the start and closes 3 hours after the end', () => {
  const e = { startsAt: '2027-01-09T20:00:00+05:30', endsAt: '2027-01-09T22:00:00+05:30' };
  const on = (iso: string) => doorIs(e, Date.parse(`${iso}+05:30`));
  assert.equal(on('2027-01-08T19:59:00'), 'early');
  assert.equal(on('2027-01-08T20:00:00'), 'open');
  assert.equal(on('2027-01-10T01:00:00'), 'open');
  assert.equal(on('2027-01-10T01:00:01'), 'closed');
  assert.equal(doorIs(null, now), 'open');
  assert.equal(doorIs({ startsAt: null, endsAt: null }, now), 'open');
});

test('only a refusal is remembered: no signal, a server fault and a rate limit are asked again', () => {
  assert.deepEqual([403, 404].map(isAnswer), [true, true]);
  assert.deepEqual([0, 401, 429, 500, 503].map(isAnswer), [false, false, false, false, false]);
});

// ---------- the widgets ----------
type Row = HostEvents['upcoming'][number];
const row = (id: string, title: string, startsAt: string, sold: number, capacity: number | null, o: Partial<Row> = {}) =>
  ({ id, title, status: 'published', startsAt: `${startsAt}:00+05:30`, endsAt: new Date(ist(startsAt) + 2 * 3_600_000).toISOString(), sold, capacity, checkedIn: 0, soldDays: [0, 0, 0, 0, 4, 9, 14, 19, 31, 12], pricePaise: 49900, ...o }) as Row;
const late = row('e1', 'The Late Show', '2027-01-09T20:00', 186, 200, { checkedIn: 31 });
const mic = row('e2', 'Open Mic Night', '2027-01-14T20:00', 86, 120);
const fresh = row('e3', 'New Material', '2027-01-23T20:00', 24, 80);
const events = (o: Partial<HostEvents> = {}): HostEvents => ({ drafts: [], upcoming: [late, mic, fresh], past: [], ...o });
const team = (hostId: string, o: object = {}) => ({ hostId, name: 'Punchline', kind: 'other', owner: false, admin: true, desk: false, events: {}, eventRoles: {}, status: 'live', ...o }) as Me['teams'][number];
const who: Who = { me: { teams: [team('h1')] }, picked: null };
const keep = (h: HostNow, door?: DoorSeen): Kept => ({ hosts: { h1: h }, ...(door && { door }) });
const host = (d = events(), o: Parameters<typeof hostSeen>[1] = { payout: false }) => hostSeen(d, o, now);
const door: DoorSeen = { host: 'h1', event: 'e1', title: 'The Late Show', in: 31, of: 186, at: now, closes: ist('2027-01-10T01:00') };
const cards = (k: Kept, t = now, android = false, w = who) => launchPlan(k, w, t, android).Events.hosts.h1!;
const doorCards = (k: Kept, t = now, android = false, w = who) => launchPlan(k, w, t, android).Door.hosts.h1!;
const words = (c: Card) => ('title' in c ? [c.title, c.line, c.act?.label] : c.is === 'big' ? [c.big, c.line, c.name, c.when] : [c.is]);

test('Events: on sale, no ticket limit, sold out with the waitlist', () => {
  const k = keep(host());
  assert.deepEqual(words(cards(k).small), ['186', 'of 200 sold', 'The Late Show', 'Tonight 8 PM']);
  assert.deepEqual(words(cards(keep(host(events({ upcoming: [{ ...mic, title: 'Open Jam', capacity: null }] })))).small), ['86', 'sold', 'Open Jam', 'Thu 14 Jan']);
  const stats = { days: Array.from({ length: 20 }, (_, i) => ({ day: `2027-01-${String(i - 10 + 1).padStart(2, '0')}`, tickets: i })), types: [{ id: 't', name: 'General', sold: 200, quantity: 200 }], paid: {}, waitlist: { people: 14, tickets: 20 } } as unknown as EventStats;
  stats.days.at(-1)!.day = '2027-01-09';
  const e = { id: 'e1', hostId: 'h1', title: 'The Late Show', status: 'published', startsAt: late.startsAt, endsAt: late.endsAt } as TeamEvent;
  const full = eventSeen(e, stats, now, k.hosts.h1)!;
  assert.deepEqual(words(cards(keep(full)).small), ['200', 'sold out', 'The Late Show', '14 on the waitlist']);
  const large = cards(keep(full)).large;
  assert.ok(large.is === 'sales' && large.bars.length === 14 && large.days === 'Last 14 days' && large.today === '19 today');
  assert.equal(full.events[0]!.in, 31); // the list's own count stays
  assert.equal(hostSeen(events(), { payout: false }, now + MIN, full).events[0]!.waiting, 14); // and the page's waitlist, that day
});

test('Events medium and large: the next three with bars, a cancelled one said, the days as many as there are', () => {
  const c = cards(keep(host(events({ upcoming: [late, { ...mic, status: 'cancelled' }, fresh] }))));
  assert.ok(c.medium.is === 'lines' && c.large.is === 'sales');
  assert.deepEqual(c.medium.lines.map((l) => [l.name, l.when, l.value + l.of, l.share]), [
    ['The Late Show', 'Tonight', '186 of 200', 0.93],
    ['Open Mic Night', 'Thu 14 Jan', 'Cancelled', undefined],
    ['New Material', 'Sat 23 Jan', '24 of 80', 0.3],
  ]);
  assert.deepEqual([c.large.days, c.large.today, c.large.bars.length, c.large.lines.length], ['Last 10 days', '12 today', 10, 2]);
  const next = cards(keep(host()), now + 24 * 60 * MIN).large;
  assert.ok(next.is === 'sales' && next.today === '');
});

test('Events: the open door once this phone has scanned, then how many came, then the next one', () => {
  const k = keep(host(), door);
  const small = cards(k).small;
  assert.deepEqual(words(small), ['31', 'in of 186', 'The Late Show', '']);
  assert.equal(small.act!.link, 'orbitlaunch://go?to=scan&host=h1&event=e1');
  const came = keep(host(events({ upcoming: [mic], past: [{ ...late, checkedIn: 171 }] })), door);
  assert.deepEqual(words(cards(came, ist('2027-01-10T09:00')).small), ['171', 'checked in of 186', 'The Late Show', 'Last night']);
  assert.deepEqual(words(cards(came, ist('2027-01-11T09:00')).small).slice(2), ['Open Mic Night', 'Thu 14 Jan']);
  assert.deepEqual(words(cards(came, ist('2027-01-14T09:00')).small).slice(3), ['Tonight 8 PM']);
});

const ask = (o: object = {}) => ({ id: 'r1', status: 'open', decides: 'host', eventTitle: 'The Late Show', buyerName: 'Meera Pillai', amountPaise: 49900, ...o }) as unknown as RefundAsk;
test('Events: refund requests first, then cancelled, a payout, a draft, nothing on sale', () => {
  const none = events({ upcoming: [], past: [] });
  assert.deepEqual(words(cards(keep(host(events(), { payout: true, asks: [ask(), ask(), ask({ decides: 'orbit' })] }))).small), ['2 refund requests', 'The Late Show', 'Answer']);
  assert.deepEqual(words(cards(keep(host(events({ upcoming: [{ ...mic, status: 'cancelled' }] })))).small), ['Open Mic Night', 'Cancelled', 'Open']);
  const money = { readyPaise: 4990000, events: [{ eventId: 'e0', eventTitle: 'Roast Battle', availablePaise: 4990000, requestedPaise: 0, opensAt: '2027-01-02T00:00:00Z' }] } as unknown as HostMoney;
  assert.deepEqual(words(cards(keep(host(none, { payout: true, money }))).small), ['A payout is ready', 'Roast Battle', 'Open']);
  assert.deepEqual(words(cards(keep(host({ ...none, drafts: [{ ...fresh, startsAt: null }] }))).small), ['New Material', 'No date yet', 'Continue']);
  assert.deepEqual(words(cards(keep(host({ ...none, past: [fresh] })), ist('2027-02-20T09:00')).small), ['Nothing on sale', 'Last show Sat 23 Jan', 'New event']);
});

test('Door: small and medium, the host’s own open one before a scan, and none', () => {
  const medium = doorCards(keep(host(), door)).medium;
  assert.ok(medium.is === 'door' && medium.find.link.includes('to=find') && medium.act!.label === 'Scan');
  assert.deepEqual(words(doorCards(keep(host())).small).slice(0, 2), ['31', 'in of 186']);
  assert.deepEqual(words(doorCards(keep(host(events({ upcoming: [mic] })))).small), ['No door open', 'Open Mic Night, Thu 14 Jan', undefined]);
  const crew: Who = { me: { teams: [team('h1', { admin: false, eventRoles: { e1: 'crew' } })] }, picked: null };
  assert.equal(words(doorCards({ hosts: {} }, now, false, crew).small)[0], 'Open a door in Event Partner');
  assert.deepEqual(words(launchPlan({ hosts: {}, door }, crew, now, false).Events.hosts.h1!.small).slice(0, 2), ['31', 'in of 186']);
});

test('signed out, which host, first load', () => {
  assert.deepEqual(words(launchPlan({ hosts: {} }, null, now, false).Events.none.small), ['Your events here', 'Sales and the door', 'Sign in']);
  const three: Who = { me: { teams: ['h1', 'h2', 'h3'].map((h) => team(h)) }, picked: null };
  const ask3 = launchPlan({ hosts: {} }, three, now, false).Events;
  assert.deepEqual([ask3.picked, ...words(ask3.none.small)], ['', 'Which host?', 'You’re on three teams', 'Choose']);
  assert.equal(launchPlan({ hosts: {} }, { ...three, picked: 'h2' }, now, false).Events.picked, 'h2');
  assert.equal(cards({ hosts: {} }).small.is, 'load');
  const picked = launchPlan({ hosts: {} }, { ...three, picked: 'h2' }, now, false);
  assert.equal(picked.Events.hosts.h2!.small.is, 'load');
  for (const w of [picked.Events, picked.Door]) assert.deepEqual(words(w.hosts.h1!.small), ['Punchline', 'Open the app to load it', undefined]); // Edit Widget's, never opened
});

test('a number says how old it is: 15 minutes on for iPhone, by the timeline; always, with the day, on Android', () => {
  const k = keep(host(), { ...door, at: now - 8 * MIN });
  const times = launchMoments(k, now);
  assert.equal(times[0], now);
  assert.ok(times.includes(now + 15 * MIN) && times.includes(now + 7 * MIN));
  assert.equal(cards(k).small.old, undefined);
  assert.equal(cards(k, now + 7 * MIN).small.old, 'as of 6:40 PM');
  assert.equal(cards(k, now + 7 * MIN).medium.old, undefined); // the sales were read later
  assert.equal(cards(k, ist('2027-01-10T00:30')).medium.old, 'as of 9 Jan');
  assert.equal(cards(k, now, true).small.old, 'as of 6:40 PM, 9 Jan');
  assert.deepEqual(words(cards(keep(host()), now, true).small).slice(3), ['Sat 9 Jan, 8 PM']); // no "Tonight" that could still be up tomorrow
});

test('menus by role', () => {
  const titles = (k: Kept, w: Who | null, t = now) => launchMenu(k, w, t).map((i) => [i.title, i.subtitle].filter(Boolean).join(' / '));
  assert.deepEqual(titles(keep(host()), who), ['Scan / The Late Show, 8 PM', 'New event', 'Inbox', 'Money']);
  assert.deepEqual(titles(keep(host(events({ upcoming: [mic] }))), who), ['New event', 'Inbox', 'Money']);
  const seat = (role: string): Who => ({ me: { teams: [team('h1', { admin: false, eventRoles: { e1: role } })] }, picked: null });
  const led = eventSeen({ id: 'e1', title: 'The Late Show', status: 'published', startsAt: late.startsAt, endsAt: late.endsAt } as TeamEvent, { days: [], types: [] } as unknown as EventStats, now, undefined, true)!;
  assert.deepEqual(titles(keep(led), seat('lead')), ['Scan / The Late Show, 8 PM', 'The Late Show', 'Messages']);
  assert.deepEqual(titles({ hosts: {}, door }, seat('crew')), ['Scan / The Late Show', 'Find someone']);
  assert.deepEqual(titles({ hosts: {} }, { me: { teams: [team('h1'), team('h2')] }, picked: null }), ['Inbox']);
  assert.deepEqual(titles({ hosts: {} }, null), []);
});

test('a host or seat that ended takes its numbers along', () => {
  const k = keep(host(), door);
  assert.deepEqual(prune(k, who), k);
  assert.deepEqual(prune(k, { me: { teams: [team('h2')] }, picked: null }), { hosts: {} });
  const crew: Who = { me: { teams: [team('h1', { admin: false, eventRoles: { e1: 'crew' } })] }, picked: null };
  assert.deepEqual(prune(k, crew), { hosts: {}, door }); // an Admin made Crew keeps the door, not the sales
  assert.deepEqual(places(crew).map((p) => p.role), ['crew']);
  const two: Who = { me: { teams: [team('h1', { admin: false, eventRoles: { e1: 'lead', e2: 'lead' } })] }, picked: null };
  const second = keep(eventSeen({ id: 'e2', title: 'Open Mic Night', status: 'published', startsAt: mic.startsAt, endsAt: mic.endsAt } as TeamEvent, { days: [], types: [] } as unknown as EventStats, now, undefined, true)!);
  assert.deepEqual(prune(second, two), second); // a lead of two on one host keeps the one last opened
  assert.deepEqual(launchMenu(second, two, now).map((i) => i.title), ['Open Mic Night', 'Messages']);
  assert.deepEqual(prune(second, { me: { teams: [team('h1', { admin: false, eventRoles: { e1: 'lead' } })] }, picked: null }), { hosts: {} });
});

test('no amount, name, code, QR, phone or email in what’s kept, any widget at any time, or the menu', () => {
  const secret = { buyerName: 'Meera Pillai', name: 'Arjun Rao', phone: '+919876543210', email: 'meera@example.com', code: 'K7MP2XQ9', qr: 'orbit:qr:secret', pricePaise: 49911, amountPaise: 52422, earningsPaise: 7755331, salesPaise: 8844221 };
  const loud = <T extends object>(x: T) => ({ ...secret, ...x });
  const d = { drafts: [loud(fresh)], upcoming: [loud(late), loud(mic)], past: [loud({ ...late, id: 'e0', startsAt: '2027-01-08T20:00:00+05:30', endsAt: '2027-01-08T22:00:00+05:30' })] } as unknown as HostEvents;
  const money = { ...secret, readyPaise: 4433221, events: [{ ...secret, eventId: 'e0', eventTitle: 'Roast Battle', availablePaise: 4433221, requestedPaise: 0, opensAt: '2027-01-02T00:00:00Z' }] } as unknown as HostMoney;
  const stats = { days: [{ day: '2027-01-09', tickets: 12, ...secret }], types: [loud({ id: 't', name: 'General', sold: 200, quantity: 200 })], paid: { ...secret }, waitlist: { people: 14, tickets: 20 } } as unknown as EventStats;
  for (const asks of [[], [loud(ask())]]) {
    const first = hostSeen(d, { payout: true, money, asks }, now);
    for (const h of [first, eventSeen(loud({ id: 'e1', title: 'The Late Show', status: 'published', startsAt: late.startsAt, endsAt: late.endsAt, onlineLink: 'orbit:qr:secret' }) as unknown as TeamEvent, stats, now, first)!]) {
      const k = keep(h, door);
      const plans = JSON.stringify(launchMoments(k, now).flatMap((t) => [launchPlan(k, who, t, false), launchPlan(k, who, t, true)]));
      const json = JSON.stringify([k, launchMenu(k, who, now)]) + plans;
      for (const s of [...Object.values(secret).map(String), '₹', 'aise', '4433221', 'Meera', 'Arjun']) assert.ok(!json.includes(s), s);
      assert.ok(!plans.includes('null')); // iOS can't store one
    }
  }
});
