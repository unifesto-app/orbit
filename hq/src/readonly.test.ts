import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.TZ = 'America/Los_Angeles'; // India's time whatever the phone's zone

import type { AnalyticsStats, GalaxySeat, SiteStats, Staff, StaffVenue } from '@orbit/contract';

import { analyticsPage, cameBack, meters, minSec, pct, shortWhen, teamOpens, teamRow, venueChips, venueOpens, venueRow, venuesIn, venueState, websitePage, weekChange } from './readonly.ts';

const NOW = Date.parse('2026-12-24T06:30:00Z'); // noon in India, Thu 24 Dec

test('pct: whole percent, <1% for a sliver, – with no total', () => {
  assert.equal(pct(15, 100), '15%');
  assert.equal(pct(1, 1000), '<1%');
  assert.equal(pct(0, 1000), '0%');
  assert.equal(pct(5, 0), '–');
});

const seat = (over: Partial<GalaxySeat> = {}): GalaxySeat => ({
  id: 's1', userId: 'u1', name: 'Ananya Rao', role: 'admin', since: '2026-11-03T10:00:00Z', hostId: 'h1', host: 'The Daily Grind', status: 'live', owner: false, event: null, ...over,
});

test('team rows: Owner over the role, the event, the host’s state, since when', () => {
  assert.deepEqual(teamRow(seat({ owner: true }), NOW), { face: 'AR', title: 'Ananya Rao', sub: 'The Daily Grind · since Nov', tag: { text: 'Owner' } });
  assert.equal(teamRow(seat({ role: 'crew' }), NOW).tag.text, 'Desk');
  const crew = teamRow(seat({ role: 'crew', event: { id: 'e1', title: 'Open Mic Night' } }), NOW);
  assert.equal(crew.tag.text, 'Crew');
  assert.equal(crew.sub, 'The Daily Grind · Open Mic Night');
  assert.equal(teamRow(seat({ role: 'lead', event: { id: 'e1', title: 'X' } }), NOW).tag.text, 'Event lead');
  assert.equal(teamRow(seat({ status: 'suspended' }), NOW).sub, 'The Daily Grind · host suspended');
  assert.equal(teamRow(seat({ since: '2025-10-01T10:00:00Z' }), NOW).sub, 'The Daily Grind · since Oct 2025');
  assert.equal(teamRow(seat({ name: null }), NOW).title, 'No name yet');
  // 00:30 on 1 Jan 2027 in India, still 31 Dec in UTC and on a phone in California.
  assert.equal(teamRow(seat({ since: '2026-12-31T19:00:00Z' }), NOW).sub, 'The Daily Grind · since Jan 2027');
});

test('a team row opens the person for Users, else the host for Hosts, else nothing', () => {
  const staff = (pages: string[]) => ({ owner: false, pages }) as unknown as Staff;
  assert.equal(teamOpens(seat(), staff(['teams', 'users'])), '/users/u1');
  assert.equal(teamOpens(seat(), staff(['teams', 'hosts'])), '/hosts/h1');
  assert.equal(teamOpens(seat(), staff(['teams'])), null);
});


const venue = (over: Partial<StaffVenue> = {}): StaffVenue => ({
  host: { id: 'h1', name: 'Smash Arena', city: 'Hyderabad', status: 'live', createdAt: '2026-11-01T00:00:00Z' },
  venue: { area: 'Gachibowli', address: '1 Road', deskPhone: '+919876543210' },
  stations: [{ id: 's1', name: 'Courts', unit: 'courts', tile: 'court' as StaffVenue['stations'][number]['tile'], count: 4, pricePaise: 8000, archived: false }],
  ...over,
});

test('venue badge: the host’s state first, then setup, then stations', () => {
  assert.equal(venueState(venue()), 'live');
  assert.equal(venueState(venue({ venue: null })), 'setup');
  assert.equal(venueState(venue({ stations: [{ ...venue().stations[0]!, archived: true }] })), 'none');
  assert.equal(venueState(venue({ venue: null, host: { ...venue().host, status: 'paused' } })), 'paused');
  assert.deepEqual(venueRow(venue()), { face: 'SA', title: 'Smash Arena', sub: 'Gachibowli · 1 station', tag: { text: 'Live', tone: 'plain' } });
  assert.deepEqual(venueRow(venue({ venue: null, stations: [] })), { face: 'SA', title: 'Smash Arena', sub: 'Hyderabad · no stations yet', tag: { text: 'Setup pending', tone: 'act' } });
  assert.equal(venueRow(venue({ host: { ...venue().host, status: 'suspended' } })).tag.tone, 'bad');
});

test('venue chips: All, then each state but Live that is there, with counts; a chip filters', () => {
  const vs = [venue(), venue({ venue: null }), venue({ host: { ...venue().host, status: 'paused' } }), venue()];
  assert.deepEqual(venueChips(vs), [
    { key: 'all', label: 'All', count: 4 },
    { key: 'setup', label: 'Setup pending', count: 1 },
    { key: 'paused', label: 'Paused', count: 1 },
  ]);
  assert.equal(venuesIn(vs, 'all').length, 4);
  assert.equal(venuesIn(vs, 'paused').length, 1);
});

test('a webhook’s time: the clock today, Yesterday, a weekday this week, else the date (India)', () => {
  assert.equal(shortWhen('2026-12-24T03:42:00Z', NOW), '9:12');
  assert.equal(shortWhen('2026-12-23T03:42:00Z', NOW), 'Yesterday');
  assert.equal(shortWhen('2026-12-21T03:42:00Z', NOW), 'Mon');
  assert.equal(shortWhen('2026-12-04T03:42:00Z', NOW), '4 Dec');
  assert.equal(shortWhen('2026-12-23T18:40:00Z', NOW), '0:10'); // 00:10 on the 24th in India
});

test('meters fill by the share of the total; counts or shares', () => {
  assert.deepEqual(meters([{ name: 'iOS', count: 60 }], 100, true), [{ name: 'iOS', value: '60', fill: 0.6 }]);
  assert.deepEqual(meters([{ name: '1.0.3', count: 71 }], 100, false), [{ name: '1.0.3', value: '71%', fill: 0.71 }]);
  assert.deepEqual(meters([{ name: 'x', count: 3 }], 0, true), [{ name: 'x', value: '3', fill: 0 }]);
});

test('week change: the last 7 days against the 7 before, none with under 14', () => {
  assert.equal(weekChange([1, 2, 3]), null);
  assert.deepEqual(weekChange([...Array(7).fill(1), ...Array(7).fill(2)]), { now: 14, last: 7 });
});

test('came back: each week after, pooled over cohorts whose week has ended', () => {
  const rows = cameBack([
    { week: '2026-11-02', size: 100, weeks: [0.5, 0.4, 0.3, 0.2] },
    { week: '2026-11-09', size: 300, weeks: [0.3, 0.2, null, null] },
    { week: '2026-11-16', size: 0, weeks: [null, null, null, null] },
  ]);
  assert.deepEqual(rows.map((r) => [r.name, r.value]), [
    ['1 week', '35%'],
    ['2 weeks', '25%'],
    ['3 weeks', '30%'],
    ['4 weeks', '20%'],
  ]);
  assert.deepEqual(cameBack([]), []);
});

const day = (i: number) => `2026-11-${String(i + 1).padStart(2, '0')}`;
const stats = (over: Partial<AnalyticsStats> = {}): AnalyticsStats => ({
  since: '2026-11-01',
  active: { day: 612, week: 2140, month: 4018 },
  days: Array.from({ length: 30 }, (_, i) => ({ day: day(i), active: 100 + i, new: i, returning: 100 })),
  platforms: [{ name: 'iOS', count: 2410 }],
  versions: [{ name: 'iOS 1.0.3', count: 1519 }],
  retention: [{ week: '2026-11-02', size: 10, weeks: [0.5, null, null, null] }],
  signIns: [
    { name: 'Phone code', count: 58 },
    { name: 'Google', count: 42 },
  ],
  ways: [],
  ages: [{ name: '18–24', count: 52 }],
  genders: [{ name: 'Women', count: 1 }],
  cities: [{ name: 'Hyderabad', count: 1880 }],
  follows: { people: 4000, following: 1520, p50: 2, p90: 6 },
  deletions: { pending: 0, month: 0 },
  bookings: { total: 1284, confirmed: 1200, cancelled: 84, tickets: 1500, days: [], sources: [], paid: 800, free: 400, perBooking: { p50: 1, p90: 3 } },
  checkIn: { events: 3, tickets: 100, admitted: 83, rate: 0.83, p50: 0.8, p10: 0.5 },
  revenue: null,
  ...over,
});
const revenue = { gross: 0, orbit: 0, refunded: 0, payments: 0, days: [], kinds: [], order: { p50: null, p90: null } };
const factsOf = (p: ReturnType<typeof analyticsPage>, heading: string) => {
  const b = p.blocks.find((x) => x.heading === heading);
  return b && 'facts' in b ? b.facts : [];
};

test('analytics: Revenue shows only when the API sends it, even at ₹0', () => {
  assert.deepEqual(factsOf(analyticsPage(stats()), 'Bookings and money').map((f) => f.key), ['Bookings', 'Checked in', 'Follow a host']);
  const { revenue: _, ...without } = stats();
  assert.deepEqual(factsOf(analyticsPage(without as AnalyticsStats), 'Bookings and money').map((f) => f.key), ['Bookings', 'Checked in', 'Follow a host']);
  const zero = factsOf(analyticsPage(stats({ revenue })), 'Bookings and money');
  assert.deepEqual(zero.find((f) => f.key === 'Revenue'), { value: '₹0', key: 'Revenue', words: '30 days' });
  const paid = factsOf(analyticsPage(stats({ revenue: { ...revenue, gross: 41_200_000 } })), 'Bookings and money');
  assert.equal(paid.find((f) => f.key === 'Revenue')!.value, '₹4,12,000');
});

test('analytics: the board’s numbers, graphs and blocks, top to bottom', () => {
  const p = analyticsPage(stats());
  assert.deepEqual(p.top.map((f) => f.value), ['612', '2,140', '4,018', '15%']);
  assert.deepEqual(p.graphs.map((g) => [g.title, g.days.length, g.value]), [
    ['Active a day', 30, '612'],
    ['New a day', 14, '29'],
  ]);
  assert.deepEqual(p.graphs[0]!.change, { now: 7 * 100 + (23 + 24 + 25 + 26 + 27 + 28 + 29), last: 7 * 100 + (16 + 17 + 18 + 19 + 20 + 21 + 22) });
  assert.deepEqual(p.blocks.map((b) => b.heading), ['Came back after', 'Phones', 'App versions', 'Cities', 'Age', 'Sign-ins', 'Bookings and money']);
  assert.deepEqual(factsOf(p, 'Sign-ins').map((f) => f.value), ['58%', '42%']);
  assert.deepEqual(factsOf(p, 'Bookings and money').map((f) => f.value), ['1,284', '83%', '38%']);
  // Before anyone is counted: no graphs, and empty blocks drop out.
  const none = analyticsPage(stats({ since: null, days: [], platforms: [], versions: [], retention: [], signIns: [], ages: [], cities: [] }));
  assert.deepEqual(none.graphs, []);
  assert.deepEqual(none.blocks.map((b) => b.heading), ['Bookings and money']);
});

const site = (over: Partial<SiteStats> = {}): SiteStats => ({
  since: '2026-11-19',
  visitors: 18240,
  views: 41870,
  today: { visitors: 642, views: 1500 },
  days: Array.from({ length: 30 }, (_, i) => ({ day: day(i), visitors: 600, views: 1400 })),
  sources: [{ name: 'Google', visitors: 8120 }],
  pages: [{ name: '/', views: 9840, visitors: 5000, seconds: 30 }],
  seconds: 48,
  os: [
    { name: 'iPhone', count: 9000 },
    { name: 'Android', count: 5227 },
    { name: 'Mac', count: 4013 },
  ],
  apps: [],
  countries: [],
  cities: [],
  vitals: { lcp: 1900, inp: 600, cls: 0.2, ttfb: 300, samples: 50 },
  ...over,
});

test('website: median time, p75 vitals rated as Galaxy does, the share on phones', () => {
  assert.equal(minSec(48), '0:48');
  assert.equal(minSec(185.4), '3:05');
  assert.equal(minSec(null), '–');
  const p = websitePage(site())!;
  assert.deepEqual(p.top.map((f) => f.value), ['18,240', '41,870', '642', '0:48']);
  assert.deepEqual(p.graphs.map((g) => [g.days.length, g.value]), [[14, '642']]);
  assert.deepEqual(p.graphs[0]!.change, { now: 4200, last: 4200 });
  const rising = websitePage(site({ days: Array.from({ length: 30 }, (_, i) => ({ day: day(i), visitors: i < 23 ? 100 : 110, views: 1 })) }))!;
  assert.deepEqual(rising.graphs[0]!.change, { now: 770, last: 700 });
  const speed = p.blocks.find((b) => b.heading === 'Page speed')!;
  assert.ok('facts' in speed);
  assert.deepEqual(speed.facts, [
    { key: 'Loads', value: '1.9 s', words: 'good' },
    { key: 'Responds', value: '600 ms', words: 'poor' },
    { key: 'Shifts', value: '0.2', words: 'needs work' },
    { key: 'On phones', value: '78%', words: 'of visitors' },
  ]);
  const pages = p.blocks.find((b) => b.heading === 'Pages')!;
  assert.ok('lines' in pages);
  assert.deepEqual(pages.lines, [{ name: '/', value: '9,840' }]);
  assert.equal(websitePage(site({ since: null })), null);
  const noVitals = websitePage(site({ vitals: { lcp: null, inp: null, cls: null, ttfb: null, samples: 0 } }))!.blocks.find((b) => b.heading === 'Page speed')!;
  assert.ok('facts' in noVitals);
  assert.deepEqual(noVitals.facts[0], { key: 'Loads', value: '–', words: '' });
  const cls = websitePage(site({ vitals: { lcp: null, inp: null, cls: 0.104, ttfb: null, samples: 1 } }))!.blocks.find((b) => b.heading === 'Page speed')!;
  assert.ok('facts' in cls);
  assert.deepEqual(cls.facts[2], { key: 'Shifts', value: '0.104', words: 'needs work' });
});

test('a venue row opens the host for holders of Hosts only', () => {
  const staff = (pages: string[]) => ({ owner: false, pages }) as unknown as Staff;
  assert.equal(venueOpens(venue(), staff(['venues', 'hosts'])), '/hosts/h1');
  assert.equal(venueOpens(venue(), staff(['venues'])), null);
});
