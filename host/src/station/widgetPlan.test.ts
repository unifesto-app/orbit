import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Me, VenueDay } from '@orbit/contract';

import type { Card } from '../widgetCard.ts';
import { fromApi } from './live.ts';
import { heldSeat, seats } from './seats.ts';
import { dueAt, dueNow, dueUp, type Kept, opensNext, prune, stationMenu, stationMoments, stationPlan, venueSeen, type Who } from './widgetPlan.ts';

const MIN = 60_000;
const ist = (s: string) => Date.parse(`2027-01-09T${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const now = ist('18:48');
const midnight = iso('00:00');
type Claim = VenueDay['claims'][number];
const claim = (stationId: string, start: string, end: string, o: Partial<Claim> = {}) =>
  ({ id: `${stationId}${start}`, stationId, kind: 'booking', status: 'paid', count: 1, start: iso(start), end: iso(end), who: 'Meera Pillai', why: null, admitted: 0, checkedInAt: null, checkedInBy: null, releasedAt: null, holdEndsAt: null, ...o }) as Claim;
const station = (id: string, name: string, count: number, unit = 'pitch', step: 30 | 60 = 60) => ({ id, name, unit, tile: 'sports', count, whole: true, step, archived: false, charges: true }) as VenueDay['stations'][number];
const five = station('five', '5-a-side', 2);
const box = station('box', 'Box cricket', 1);
const api = (claims: Claim[], o: { stations?: VenueDay['stations']; opens?: string; closes?: string } = {}): VenueDay => ({
  opening: { day: midnight, opens: iso(o.opens ?? '06:00'), closes: iso(o.closes ?? '23:00'), state: 'open' },
  logsWalkIns: false,
  stations: o.stations ?? [five, box],
  claims,
  free: {},
});
const inside = { status: 'checked_in' as const, admitted: 1, checkedInAt: iso('17:55'), checkedInBy: 'Ravi' };
// The board's evening: 5-a-side 1 of 2 free till 7 PM's booking, box cricket booked till 7 PM then blocked from 8.
const evening = [
  claim('five', '17:00', '19:00', inside),
  claim('five', '17:00', '18:00', { kind: 'walkin', who: null }),
  claim('five', '19:00', '20:00'),
  claim('five', '20:00', '21:00', { count: 2 }),
  claim('box', '17:00', '19:00', inside),
  claim('box', '20:00', '23:00', { kind: 'block', who: null, why: 'Private party' }),
];
const who: Who = { me: { teams: [{ hostId: 'v', name: 'Kickoff Arena', kind: 'venue', owner: false, admin: false, desk: true, events: {}, eventRoles: {}, status: 'live' }] as unknown as Me['teams'] }, picked: null };
const keep = (d: VenueDay | null, at = now, o: Parameters<typeof venueSeen>[2] = {}): Kept => ({ hosts: { v: venueSeen(d && fromApi(d, { hostId: 'v', name: 'Kickoff Arena' }, at), at, o) } });
const cards = (k: Kept, t = now, android = false) => stationPlan(k, who, t, android).Today.hosts.v!;
const words = (c: Card) => ('title' in c ? [c.title, c.line, c.act?.label] : c.is === 'big' ? [c.big, c.line, c.name, c.when] : [c.is]);

test('open: what’s free now and who’s next, small, on the lock screen and Android’s short one', () => {
  const c = cards(keep(api(evening)));
  assert.deepEqual(words(c.small), ['1 of 2', '5-a-side free now', 'Next, 7 PM', '5-a-side, 1 pitch']); // two kinds of pitch, so it's named
  assert.deepEqual([c.inline, c.rect.title, c.rect.line, c.round.big, c.round.share], ['5-a-side at 7 PM', '5-a-side next', '7 PM, 1 pitch', '1', 0.5]);
  assert.deepEqual(c.short, { title: '1 of 2 free', line: '5-a-side next, 7 PM' });
  assert.equal(words(cards(keep(api(evening.slice(0, 3), { stations: [five] }))).small)[1], 'pitches free now');
});

test('medium: a bar a step, a cell a unit, booked, walk-in, blocked and free from the bottom, six hours round now', () => {
  const c = cards(keep(api(evening))).medium;
  assert.ok(c.is === 'day');
  assert.deepEqual(c.kinds.map((k) => [k.name, k.line, k.ticks, k.steps.map((s) => s.map((p) => p.k.repeat(p.n)).join('')).join(' ')]), [
    ['5-a-side', '1 of 2 free', ['5 PM', '8 PM'], 'bw bf bf bb ff ff'],
    ['Box cricket', 'till 7 PM', ['5 PM', '8 PM'], 'b b f x x x'],
  ]);
  assert.equal(c.kinds[0]!.now, 1.8 / 6);
  const pcs = cards(keep(api([claim('pc', '18:00', '20:00', { count: 3 })], { stations: [station('pc', 'Gaming PC', 12, 'PC', 30)] }))).medium;
  assert.ok(pcs.is === 'day' && pcs.kinds[0]!.steps.length === 12);
  assert.deepEqual(pcs.kinds[0]!.steps[3], [{ k: 'b', n: 3 }, { k: 'f', n: 9 }]); // past 8, a share each
  const many = cards(keep(api([claim('a', '18:00', '20:00', { count: 3 })], { stations: [station('a', 'Gaming PC', 12, 'PC'), station('b', 'PS5', 4, 'console'), station('c', 'VR bay', 2, 'bay')] }))).medium;
  assert.ok(many.is === 'day' && !many.kinds.length);
  assert.deepEqual(many.lines.map((l) => `${l.name} ${l.value}${l.of}`), ['Gaming PC 9 of 12 free', 'PS5 4 of 4 free', 'VR bay 2 of 2 free']);
});

test('large: who’s next with where each stands, and Scan a ticket only opens the scanner', () => {
  const c = cards(keep(api([...evening, claim('five', '21:00', '22:00', { status: 'held', holdEndsAt: iso('18:55') })]))).large;
  assert.ok(c.is === 'day');
  assert.deepEqual(c.due!.map((d) => [d.at, d.what, d.line]), [['7 PM', '5-a-side', 'Check-in open'], ['8 PM', '5-a-side', 'Opens 7:45 PM'], ['9 PM', '5-a-side', 'Paying']]);
  assert.deepEqual(c.act, { label: 'Scan a ticket', link: 'orbitstation://go?to=checkin&host=v' });
});

test('late, paying, full, quiet, before opening, closed, no signal, not set up, first load', () => {
  const late = keep(api([claim('five', '18:30', '19:30')]));
  assert.deepEqual(words(cards(late).small), ['Nobody’s here yet', '5-a-side, 18 min late', 'Open']);
  assert.deepEqual(words(cards(late, now, true).small), ['Nobody’s here yet', '5-a-side, due 6:30 PM', 'Open']);
  const early = keep(api([claim('five', '18:30', '19:30')], {}), ist('18:40'));
  assert.notEqual(words(cards(early, ist('18:50')).small)[0], 'Nobody’s here yet'); // not said before Today saw it
  const held = keep(api([claim('five', '21:00', '22:00', { status: 'held', holdEndsAt: iso('18:55') })]));
  assert.deepEqual(words(cards(held).small), ['7 min', 'left to pay', '5-a-side', '9 PM']);
  assert.deepEqual(words(cards(held, now, true).small), ['Someone’s paying', '5-a-side, held till 6:55 PM', undefined]);
  assert.equal(words(cards(held, ist('18:56')).small)[0], 'Nothing booked yet'); // the hold ran out
  const full = keep(api([claim('five', '18:00', '21:00', { count: 2, ...inside }), claim('box', '18:00', '23:00', inside)]));
  assert.deepEqual(words(cards(full).small), ['Full', 'right now', '5-a-side frees up', '9 PM']);
  assert.deepEqual(words(cards(keep(api([]))).small), ['Nothing booked yet', 'Open till 11 PM', 'Open']);
  const before = keep(api([claim('five', '07:00', '08:00')]), ist('05:00'));
  assert.deepEqual(words(cards(before, ist('05:00')).small), ['Opens 6 AM', 'First booking 7 AM', undefined]);
  const week = [null, [6, 23], [6, 23], [6, 23], [6, 23], [6, 23], [6, 23]] as ([number, number] | null)[]; // shut on Sundays
  assert.deepEqual(words(cards(keep(api([], { opens: '00:00', closes: '00:00' }), now, { week })).small), ['Closed today', 'Opens Mon 6 AM', undefined]);
  assert.deepEqual(words(cards(keep(api(evening), now, { week }), ist('23:10')).small), ['Closed for the day', 'Opens Mon 6 AM', undefined]);
  assert.equal(cards(keep(api(evening)), ist('23:10') + 5 * 60 * MIN).small.is, 'say');
  assert.deepEqual(words(cards(keep(api(evening)), ist('23:10') + 5 * 60 * MIN).small)[0], 'Your day here'); // another day: nothing known
  const lost = cards(keep(api(evening), ist('18:40'), { offline: true }));
  assert.deepEqual([...words(lost.small), lost.small.old], ['No signal', '5-a-side, 1 of 2 free', undefined, 'as of 6:40 PM']);
  assert.equal(lost.medium.old, 'No signal, as of 6:40 PM');
  assert.deepEqual(words(cards(keep(null)).small), ['Nothing set up yet', 'An Admin adds it in Venue', 'Open']);
  assert.deepEqual(words(cards(keep(api([], { stations: [] }))).small)[0], 'Nothing set up yet');
  assert.equal(cards({ hosts: {} }).small.is, 'load');
  assert.equal(opensNext(undefined, ist('00:00')), undefined);
});

test('signed out, and which venue', () => {
  assert.deepEqual(words(stationPlan({ hosts: {} }, null, now, false).Today.none.small), ['Your day here', 'Bookings and what’s free', 'Sign in']);
  const two: Who = { me: { teams: [...who.me.teams, { ...who.me.teams[0]!, hostId: 'w', name: 'Smash Court' }] }, picked: null };
  const asked = stationPlan({ hosts: {} }, two, now, false).Today;
  assert.deepEqual([asked.picked, ...words(asked.none.small)], ['', 'Which venue?', 'You’re on two teams', 'Choose']);
  assert.deepEqual(prune({ hosts: { ...keep(null).hosts, w: { at: now } } }, who), keep(null));
});

test('the app, the widget and the menu are on the venue last chosen, while it’s still theirs', () => {
  const teams = [...who.me.teams, { ...who.me.teams[0]!, hostId: 'w', name: 'Smash Court' }];
  const k: Kept = { hosts: { v: keep(api(evening)).hosts.v!, w: keep(api(evening)).hosts.v! } };
  const on = (w: Who) => [heldSeat(seats(w.me), w.picked), stationPlan(k, w, now, false).Today.picked, new Set(stationMenu(k, w, now).map((i) => i.link.split('host=')[1]))];
  assert.deepEqual(on({ me: { teams }, picked: 'w' }), ['w', 'w', new Set(['w'])]);
  assert.deepEqual(on({ me: { teams }, picked: 'gone' }), ['v', '', new Set(['v'])]); // the first, and the widget asks which
  assert.deepEqual(on({ me: who.me, picked: 'w' }), ['v', 'v', new Set(['v'])]);
});

test('a venue Edit Widget picked that the app never opened is named, not a skeleton for good', () => {
  const two: Who = { me: { teams: [...who.me.teams, { ...who.me.teams[0]!, hostId: 'w', name: 'Smash Court' }] }, picked: 'v' };
  const { hosts } = stationPlan({ hosts: {} }, two, now, false).Today;
  assert.equal(hosts.v!.small.is, 'load'); // the app is on it: loading now
  assert.deepEqual(words(hosts.w!.small), ['Smash Court', 'Open the app to load it', undefined]);
});

test('a hold nobody paid for is free once it lapses, and the widget steps then', () => {
  const k = keep(api([claim('five', '19:00', '20:00', { count: 2, status: 'held', holdEndsAt: iso('18:55') })], { stations: [five] }));
  assert.ok(stationMoments(k, now).includes(ist('18:55')));
  const at = (t: string) => cards(k, ist(t)).round.big;
  assert.deepEqual([at('18:54'), at('18:55'), at('19:30')], ['2', '2', '2']);
  const busy = keep(api([claim('five', '18:00', '20:00', { count: 2, status: 'held', holdEndsAt: iso('18:55') })], { stations: [five] }));
  assert.deepEqual([cards(busy).round.big, cards(busy, ist('18:55')).round.big, cards(busy, ist('19:30')).round.big], ['0', '2', '2']);
  const chart = cards(busy, ist('19:30')).medium;
  assert.ok(chart.is === 'day' && chart.kinds[0]!.steps.every((s) => s.every((p) => p.k === 'f')));
});

test('drawn again when a slot, a hold or the day turns, and once the number is 15 minutes old', () => {
  const k = keep(api([...evening, claim('five', '21:00', '22:00', { status: 'held', holdEndsAt: iso('18:55') })]));
  const times = stationMoments(k, now);
  for (const t of [now, now + 15 * MIN, ist('18:49'), ist('18:55'), ist('19:00'), ist('23:00')]) assert.ok(times.includes(t), new Date(t).toISOString());
  assert.ok(times.length <= 40 && times.every((t, i) => !i || t > times[i - 1]!));
  assert.equal(cards(k).small.old, undefined);
  assert.equal(cards(k, now + 15 * MIN).small.old, 'as of 6:48 PM');
  assert.equal(cards(k, now, true).small.old, 'as of 6:48 PM, 9 Jan');
});

test('the menu: the counter’s while it can run, else the Week', () => {
  const titles = (k: Kept, t = now, w: Who | null = who) => stationMenu(k, w, t).map((i) => i.title);
  const all = ['Scan a ticket', 'Add a walk-in', 'Block time', 'Week'];
  assert.deepEqual(titles(keep(api(evening))), all);
  assert.deepEqual(titles(keep(api(evening)), ist('05:00')), all);
  assert.deepEqual(titles(keep(api(evening)), ist('23:30')), ['Week']);
  assert.deepEqual(titles(keep(null)), ['Week']);
  assert.deepEqual(titles({ hosts: {} }, now, null), []);
});

test('no customer, reason, price or code in what’s kept, any widget at any time, or the menu', () => {
  const secret = { who: 'Meera Pillai', why: 'Private party', checkedInBy: 'Ravi', phone: '+919876543210', email: 'meera@example.com', code: 'K7MP2XQ9', qr: 'orbit:qr:secret', pricePaise: 49911 };
  const loud = [...evening, claim('five', '18:30', '19:30'), claim('five', '21:00', '22:00', { status: 'held', holdEndsAt: iso('18:55') })].map((c) => ({ ...c, ...secret }));
  const d = { ...api(loud), stations: [{ ...five, ...secret, name: '5-a-side' }, { ...box, pricePaise: 88422 }] } as unknown as VenueDay;
  for (const offline of [false, true]) {
    const k = keep(d, now, { offline });
    const plans = JSON.stringify(stationMoments(k, now).flatMap((t) => [stationPlan(k, who, t, false), stationPlan(k, who, t, true)]));
    const json = JSON.stringify([k, stationMenu(k, who, now)]) + plans;
    for (const s of [...Object.values(secret).map(String), '88422', '₹', 'aise', 'Meera']) assert.ok(!json.includes(s), s);
    assert.ok(!plans.includes('null')); // iOS can't store one
  }
});

// ---------- the Live Activity ----------
const dueOn = (claims: Claim[], t: string, was?: string) => dueNow(keep(api(claims), ist(t)).hosts.v!.day, ist(t), was && ist(was) || undefined);
const face = (d: ReturnType<typeof dueNow>) => d && [d.now.title, d.now.line, d.now.big || 'timer', d.now.small, d.now.foot || (d.now.aged && `${d.now.aged} ${d.now.old}`)];

test('the activity: from check-in opening to the end, by the counter’s own rules', () => {
  const one = [claim('five', '19:00', '20:00')];
  assert.equal(dueOn(one, '18:44'), null); // check-in opens at 6:45
  const soon = dueOn(one, '18:48')!;
  assert.deepEqual(face(soon), ['5-a-side, 7 PM', '1 pitch, till 8 PM', 'timer', 'to start', 'Check-in open']);
  // Drawn again by iPhone at the start, the app closed: nothing it can't know, and how old that is.
  assert.deepEqual([soon.stale, soon.now.laterTitle, soon.now.laterSmall, `${soon.now.aged} ${soon.now.old}`], [ist('19:00'), '5-a-side, 7 PM', 'since start', 'Not in as of 6:48 PM']);
  assert.deepEqual([soon.now.start, soon.now.end, soon.now.opens, soon.now.hours, soon.now.head], [ist('19:00'), ist('20:00'), ist('18:45'), '7 to 8 PM', '7 to 8 PM']);
  assert.deepEqual(face(dueOn(one, '19:14')), ['5-a-side, 7 PM', '1 pitch, till 8 PM', 'timer', 'late', 'Not in as of 7:14 PM']);
  const late = dueOn(one, '19:15')!;
  assert.deepEqual(face(late), ['Nobody’s here yet', '5-a-side, 7 to 8 PM', 'timer', 'late', 'Not in as of 7:15 PM']);
  assert.deepEqual([late.stale, late.now.laterTitle, late.now.laterSmall], [ist('19:30'), '5-a-side, 7 PM', 'since start']); // 15 minutes old: late no more, nor nobody here
  const last = dueOn(one, '19:50')!;
  assert.deepEqual([last.stale, last.now.laterTitle, last.now.laterSmall], [ist('20:00'), 'Ended 8 PM', '']);
  assert.equal(dueOn(one, '20:00'), null);
  assert.equal(dueOn([claim('five', '11:00', '13:00')], '10:50')!.now.hours, '11 AM to 1 PM');
});

test('the activity: several at once, the soonest first, and part of a group after those nobody came for', () => {
  const two = [claim('five', '19:00', '20:00'), claim('box', '19:00', '21:00'), claim('five', '19:10', '20:00')];
  const both = dueOn(two, '18:56')!;
  assert.deepEqual([...face(both)!, both.now.name, both.end], ['2 due at 7 PM', '5-a-side, Box cricket', 'timer', 'to start', 'Check-in open', '2 due', ist('21:00')]);
  // 7 PM's are 15 minutes late by then, so 7:10's goes ahead; and with an open one too, till only no-shows are left.
  assert.equal(face(dueOn(two, '19:20'))![0], '5-a-side, 7:10 PM');
  assert.equal(face(dueOn(two.slice(0, 2), '19:20'))![0], '2 due at 7 PM');
  const next = [claim('five', '19:00', '21:00'), claim('box', '20:00', '21:00')];
  assert.deepEqual([dueOn(next, '19:44'), dueOn(next, '19:45'), dueOn(next, '20:15')].map((d) => face(d)![0]), ['Nobody’s here yet', 'Box cricket, 8 PM', 'Nobody’s here yet']);
  const four = { count: 4, status: 'checked_in' as const, admitted: 2, checkedInAt: iso('18:58') };
  const part = dueOn([claim('five', '19:00', '20:00', four)], '19:05')!;
  assert.deepEqual([...face(part)!, part.now.share, part.stale], ['4 pitches', '7 to 8 PM', '2 of 4', 'in', '2 still to come', 0.5, ist('19:20')]);
  assert.equal(face(dueOn([claim('five', '19:00', '20:00', four), claim('box', '19:15', '20:00')], '19:05'))![0], 'Box cricket, 7:15 PM');
});

test('the activity: checked in is only said of the one it was on, till the next is due', () => {
  const came = claim('five', '19:00', '20:00', { status: 'checked_in', admitted: 1, checkedInAt: iso('18:55') });
  assert.equal(dueOn([came], '18:56'), null); // never started for one already in
  const now = dueOn([came], '18:56', '19:00')!;
  assert.deepEqual([face(now), now.now.laterTitle], [['Checked in 6:55 PM', '5-a-side, 1 pitch', '8 PM', 'ends', ''], 'Ended 8 PM']);
  assert.equal(face(dueOn([came, claim('box', '20:00', '21:00')], '19:45', '19:00'))![0], 'Box cricket, 8 PM');
  assert.equal(dueOn([came], '20:00', '19:00'), null);
});

test('the activity: never a hold, a walk-in, a block, or one refunded or let go', () => {
  const at = (o: Partial<Claim>) => dueOn([claim('five', '19:00', '20:00', o)], '18:50', '19:00');
  assert.deepEqual([at({ status: 'held', holdEndsAt: iso('18:55') }), at({ kind: 'walkin' }), at({ kind: 'block' }), at({ status: 'refunded' }), at({ status: 'released', releasedAt: iso('18:49') })], [null, null, null, null, null]);
  assert.equal(dueNow(undefined, now), null);
});

test('the activity: its tap only opens Today there, and it’s kept by venue and time till it ends or the seat does', () => {
  const due = { host: 'v', start: ist('19:00'), end: ist('20:00') };
  assert.deepEqual(dueAt(due), { link: 'orbitstation://go?to=today&host=v', key: String(ist('19:00')), ends: ist('20:00'), as: { on: 'due', id: 'v', at: '2027-01-09T13:30:00.000Z' } });
  assert.deepEqual([dueUp({ hosts: {}, due }, ist('19:59'))?.link, dueUp({ hosts: {}, due }, ist('20:00')), dueUp({ hosts: {} }, now)], [dueAt(due).link, null, null]);
  assert.deepEqual(prune({ hosts: {}, due }, who), { hosts: {}, due });
  assert.deepEqual(prune({ hosts: {}, due: { ...due, host: 'w' } }, who), { hosts: {} });
});

test('the activity: no customer, reason, price, code, phone or email in any state, and a flat, closed list of facts', () => {
  const secret = { who: 'Meera Pillai', why: 'Private party', checkedInBy: 'Ravi', phone: '+919876543210', email: 'meera@example.com', code: 'K7MP2XQ9', qr: 'orbit:qr:secret', pricePaise: 49911, id: 'b1d9' };
  const keys = ['aged', 'big', 'end', 'foot', 'head', 'hours', 'laterSmall', 'laterTitle', 'line', 'name', 'old', 'opens', 'past', 'share', 'small', 'start', 'title'];
  const went = { status: 'checked_in' as const, checkedInAt: iso('18:55') };
  for (const claims of [[claim('five', '19:00', '20:00')], [claim('five', '19:00', '20:00'), claim('box', '19:00', '20:00')], [claim('five', '19:00', '20:00', { ...went, admitted: 1 })], [claim('five', '19:00', '20:00', { ...went, count: 4, admitted: 2 })]]) {
    for (const t of ['18:56', '19:05', '19:20']) {
      const d = dueOn(claims.map((c) => ({ ...c, ...secret })) as Claim[], t, '19:00')!;
      assert.deepEqual(Object.keys(d.now).sort(), keys);
      assert.ok(Object.values(d.now).every((v) => ['string', 'number', 'boolean'].includes(typeof v)));
      const json = JSON.stringify(d);
      for (const s of [...Object.values(secret).map(String), '₹', 'aise', 'Meera']) assert.ok(!json.includes(s), s);
    }
  }
});
