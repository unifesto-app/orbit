import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type DashboardStats, FEATURE_PAGES, type Staff } from '@orbit/contract';

import { community } from './community.ts';
import { company, pairDays } from './company.ts';
import { content } from './content.ts';
import { hosts } from './hosts.ts';
import { BUILT, builtKey, homeSections, pagesFor } from './model.ts';
import { money } from './money.ts';

// 30 days, oldest first, ending today; counts 1..30 so the last 14 are 17..30.
const days = Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, count: i + 1 }));

const full: DashboardStats = {
  people: { total: 4812, today: 14, week: 96, prevWeek: 71, days, active: { day: 300, week: 900, month: 2000 } },
  hosts: { total: 44, verified: 31, week: 2, follows: 900 },
  events: { upcoming: 27, week: 4, drafts: 9, cancelled: 1 },
  bookings: { week: 148, prevWeek: 120, checkInRate: 0.81, today: 21, days },
  revenue: { week: 18_430_000, prevWeek: 15_600_000, orbitWeek: 921_500, today: 2_630_000, days },
  waiting: { requests: 3, support: 5, reports: 2, refundAsks: 2, refunds: 1, payouts: 2, payoutAccounts: 1, tickets: 4, papers: 0 },
};

const owner: Staff = { owner: true, pages: [], features: [], confirmed: true };

test('Community from a full answer', () => {
  const m = community(full);
  assert.deepEqual(m.hero, { value: '4,812', sub: 'Accounts · 14 new today' });
  assert.deepEqual(m.graph?.right, { value: '96', change: { now: 96, last: 71 } });
  assert.equal(m.graph?.title, 'Sign-ups');
  assert.equal(m.graph?.label, 'Sign-ups a day for the last 14 days, 96 this week');
  assert.deepEqual(m.blocks, [
    {
      kind: 'facts',
      heading: 'Waiting',
      facts: [
        { value: '5', key: 'Support', words: 'open' },
        { value: '2', key: 'Reports', words: 'open' },
      ],
    },
  ]);
  assert.deepEqual(m.pages, { Users: '4,812', Support: '5 open', Reports: '2 open' });
});

test('Hosts and events from a full answer', () => {
  const m = hosts(full);
  assert.deepEqual(m.hero, { value: '27', sub: 'Events coming up · 9 in draft' });
  assert.equal(m.graph?.title, 'Bookings');
  assert.deepEqual(m.graph?.right, { value: '148', change: { now: 148, last: 120 } });
  assert.equal(m.graph?.label, 'Bookings a day for the last 14 days, 148 this week');
  assert.deepEqual(m.blocks, [
    {
      kind: 'gauge',
      heading: 'Check-in',
      share: 0.81,
      value: '81%',
      words: 'scanned at the door',
      label: '81% of tickets scanned at the door',
      note: 'Tickets scanned at the door, at events that ended in the last 30 days.',
    },
    {
      kind: 'facts',
      heading: 'Hosts',
      facts: [
        { value: '44', key: 'Hosts', words: '31 verified' },
        { value: '3', key: 'Requests', words: 'waiting' },
      ],
    },
  ]);
  assert.deepEqual(m.pages, { Requests: '3 waiting', Hosts: '44', Events: '27 coming up', 'Check-in': '81%' });
  assert.equal(hosts({ ...full, waiting: { ...full.waiting, requests: 3, verifyRequests: 2 } }).pages.Requests, '5 waiting');
  assert.equal(hosts({ ...full, waiting: { ...full.waiting, requests: 3, verifyRequests: 2, ownerRequests: 1 } }).pages.Requests, '6 waiting');
});

test('Money from a full answer', () => {
  const m = money(full);
  assert.deepEqual(m.hero, { value: '₹1,84,300', sub: 'Paid this week · ₹9,215 in fees', change: { now: 18_430_000, last: 15_600_000 } });
  assert.deepEqual(m.graph?.right, { text: '₹26,300 today' });
  assert.equal(m.graph?.title, 'Paid a day');
  assert.equal(m.graph?.show?.(26_300_00), '₹26,300'); // the days are paise
  assert.equal(m.graph?.label, 'Rupees paid a day for the last 14 days');
  assert.deepEqual(m.blocks, [
    {
      kind: 'facts',
      heading: 'To do',
      facts: [
        { value: '2', key: 'Refund asks', words: 'to answer' },
        { value: '1', key: 'Refunds', words: 'failed' },
        { value: '2', key: 'Payouts', words: 'asked' },
        { value: '1', key: 'Payout accounts', words: 'to check' },
      ],
    },
  ]);
  assert.deepEqual(m.pages, {
    Payments: '₹1.84L',
    'Bookings and tickets': '148',
    Refunds: '2 to answer · 1 failed',
    Payouts: '2 asked',
    'Payout accounts': '1 to check',
    Fees: '3%+2% · 5%',
  });
});

test('the graphs take the last 14 days', () => {
  for (const m of [community(full), hosts(full), money(full)]) {
    assert.equal(m.graph?.days.length, 14);
    assert.deepEqual(m.graph?.days[0], days[16]);
    assert.deepEqual(m.graph?.days[13], days[29]);
  }
  const short = community({ ...full, people: { ...full.people!, days: days.slice(0, 5) } });
  assert.equal(short.graph?.days.length, 5);
});

test('parts are left out when their block is missing', () => {
  const none = { waiting: undefined };
  const c = community({ ...full, ...none });
  assert.deepEqual(c.blocks, []); // no queues, no Waiting
  assert.deepEqual(c.pages, { Users: '4,812' });
  assert.equal(community({}).hero, undefined);
  assert.equal(community({}).graph, undefined);

  const h = hosts({ ...full, bookings: { ...full.bookings!, checkInRate: null } });
  assert.deepEqual(h.blocks.map((b) => b.kind), ['facts']); // no rate, no gauge
  assert.equal(h.pages['Check-in'], undefined);
  const bare = hosts({ events: full.events });
  assert.ok(bare.hero);
  assert.equal(bare.graph, undefined);
  assert.deepEqual(bare.blocks, []);
  assert.equal(hosts({ bookings: { week: 1, prevWeek: 0, checkInRate: 0.5 } }).graph, undefined); // no days

  const m = money({ waiting: { payouts: 4 } });
  assert.equal(m.hero, undefined); // no money block, no hero
  assert.equal(m.graph, undefined);
  assert.deepEqual(m.blocks, [{ kind: 'facts', heading: 'To do', facts: [{ value: '4', key: 'Payouts', words: 'asked' }] }]);
  assert.deepEqual(m.pages, { Payouts: '4 asked', Fees: '3%+2% · 5%' });
});

test('Money: an API that sends no refund asks yet says only what failed', () => {
  const m = money({ waiting: { refunds: 1 } });
  assert.deepEqual(m.blocks, [{ kind: 'facts', heading: 'To do', facts: [{ value: '1', key: 'Refunds', words: 'failed' }] }]);
  assert.equal(m.pages.Refunds, '1 failed');
});

test('zeros are shown, not dropped', () => {
  const zero: DashboardStats = {
    people: { total: 0, today: 0, week: 0, prevWeek: 0, days: [], active: { day: 0, week: 0, month: 0 } },
    bookings: { week: 0, prevWeek: 0, checkInRate: 0, days: [] },
    revenue: { week: 0, prevWeek: 0, orbitWeek: 0, today: 0, days: [] },
    waiting: { requests: 0, support: 0, reports: 0, refundAsks: 0, refunds: 0, payouts: 0, payoutAccounts: 0 },
  };
  assert.deepEqual(community(zero).hero, { value: '0', sub: 'Accounts · 0 new today' });
  assert.deepEqual(community(zero).pages, { Users: '0', Support: '0 open', Reports: '0 open' });
  const h = hosts(zero);
  assert.equal(h.blocks[0]?.kind, 'gauge');
  assert.equal(h.pages['Check-in'], '0%');
  assert.equal(h.pages.Requests, '0 waiting');
  const m = money(zero);
  assert.deepEqual(m.hero, { value: '₹0', sub: 'Paid this week · ₹0 in fees', change: { now: 0, last: 0 } });
  assert.equal(m.graph, undefined); // no days to draw
  assert.equal(community(zero).graph, undefined);
  assert.equal(h.graph, undefined);
  assert.equal(m.pages.Refunds, '0 failed');
  const zeroDays = money({ revenue: { ...zero.revenue!, days: days.map((x) => ({ ...x, count: 0 })) } });
  assert.deepEqual(zeroDays.graph?.right, { text: '₹0 today' }); // a zero day is still shown
});

test('Money: today from the last day when the answer has no today, else no right side', () => {
  const { today: _, ...noToday } = full.revenue!;
  const m = money({ revenue: { ...noToday, days: [...days.slice(0, 29), { day: '2026-11-30', count: 2_630_000 }] } });
  assert.deepEqual(m.graph?.right, { text: '₹26,300 today' });
  assert.equal(m.graph?.label, 'Rupees paid a day for the last 14 days');
  const bare = money({ revenue: { week: 0, prevWeek: 0, orbitWeek: 0 } });
  assert.equal(bare.graph, undefined); // no days, no graph
  assert.ok(bare.hero);
});

test('pages follow navFor: only what the person opens, in order, with values', () => {
  assert.deepEqual(pagesFor('community', owner, community(full)), [
    { label: 'Users', href: '/users', value: '4,812' },
    { label: 'Support', href: '/support', value: '5 open' },
    { label: 'Reports', href: '/reports', value: '2 open' },
    { label: 'Rooms', href: '/rooms' },
  ]);
  const queues: Staff = { owner: false, pages: [...FEATURE_PAGES.queues], features: ['queues'], confirmed: true };
  assert.deepEqual(
    pagesFor('community', queues, community(full))?.map((p) => p.label),
    ['Support', 'Reports', 'Rooms'],
  );
  assert.equal(pagesFor('money', queues, null), null); // not open to them
  assert.equal(pagesFor('nope', owner, null), null);
  assert.equal(pagesFor('toString', owner, null), null);
  const before = pagesFor('hosts', owner, null)!; // before the numbers land: the pages, no values
  assert.equal(before.length, 7);
  assert.ok(before.every((p) => p.value === undefined));
});

test('Home lists each section open to them that has a page here; a section lists no page that opens nothing', () => {
  assert.deepEqual(homeSections(owner).map((h) => h.key), ['insights', 'community', 'hosts', 'money', 'content', 'company']);
  assert.ok(!pagesFor('company', owner, null)!.some((p) => p.href === '/activity')); // HQ46: left out of the app
  assert.deepEqual(homeSections(null).map((h) => h.key), ['company']); // My papers, every account's
});

test('every section opens in the app', () => {
  assert.equal(builtKey('Community'), 'community');
  assert.equal(builtKey('Hosts and events'), 'hosts');
  assert.equal(builtKey('Money'), 'money');
  assert.equal(builtKey('Insights'), 'insights');
  assert.equal(builtKey('Company'), 'company');
  assert.equal(builtKey('Content'), 'content');
  assert.deepEqual(Object.keys(BUILT).sort(), ['community', 'company', 'content', 'hosts', 'insights', 'money']);
});

// Content and Company (plan PR 20).
const sends = { today: 1510, week: 12_400, prevWeek: 11_000, days, delivered: { week: 12_028, days } };
const opened = days.map((x) => ({ ...x, count: x.count % 4 }));
const closed = days.map((x) => ({ ...x, count: x.count % 3 }));
const company0: DashboardStats = {
  staff: { active: 7, invites: 2 },
  tickets: { open: 4, opened, closed },
  waiting: { tickets: 1, papers: 3 },
};

test('Content from a full answer', () => {
  const m = content({ ...full, sends });
  assert.deepEqual(m.hero, { value: '12.4k', sub: 'Sent this week · 97% delivered', change: { now: 12_400, last: 11_000 } });
  assert.equal(m.graph?.title, 'Sent a day');
  assert.deepEqual(m.graph?.right, { text: '1,510 today' });
  assert.deepEqual(m.graph?.days, days.slice(-14));
  assert.equal(m.graph?.label, 'Notifications sent a day for the last 14 days');
  assert.deepEqual(m.blocks, []);
  assert.deepEqual(m.pages, { Notifications: '97% delivered' });
});

test('Content: a quiet week, and no sends block', () => {
  const m = content({ sends: { ...sends, week: 0, delivered: { week: 0, days: [] } } });
  assert.deepEqual(m.hero, { value: '0', sub: 'Sent this week', change: { now: 0, last: 11_000 } });
  assert.deepEqual(m.pages, {});
  const none = content(full);
  assert.equal(none.hero, undefined);
  assert.equal(none.graph, undefined);
  assert.deepEqual(none.pages, {});
  const people: Staff = { owner: false, pages: [...FEATURE_PAGES.people], features: ['people'], confirmed: true }; // no Platform: just the pages
  assert.deepEqual(pagesFor('content', people, none), [{ label: 'Notifications', href: '/notifications' }]);
});

test('Company from a full answer', () => {
  const m = company(company0);
  assert.deepEqual(m.hero, { value: '7', sub: 'Staff · 2 invites open' });
  assert.equal(m.graph?.title, 'Tickets');
  assert.deepEqual(m.graph?.right, { text: '4 open' });
  assert.deepEqual(m.graph?.days, opened.slice(-14));
  assert.deepEqual(m.graph?.pair, closed.slice(-14));
  assert.equal(m.graph?.label, 'Tickets opened and closed a day for the last 14 days, 4 still open');
  assert.deepEqual(m.blocks, [
    {
      kind: 'facts',
      heading: 'Team',
      facts: [
        { value: '4', key: 'Tickets', words: 'open, 1 yours' },
        { value: '3', key: 'Papers', words: 'out for signing' },
      ],
    },
  ]);
  assert.deepEqual(m.pages, { Staff: '7', Tickets: '4 open' });
});

test('Company: parts left out with their blocks', () => {
  const noStaff = company({ ...company0, staff: undefined });
  assert.equal(noStaff.hero, undefined);
  assert.equal(noStaff.pages.Staff, undefined);
  assert.equal(company({ ...company0, staff: { active: 1, invites: 1 } }).hero?.sub, 'Staff · 1 invite open');
  assert.deepEqual(company({ staff: { active: 7 } }).hero, { value: '7', sub: 'Staff' });

  const noTickets = company({ ...company0, tickets: undefined });
  assert.equal(noTickets.graph, undefined);
  assert.deepEqual(noTickets.blocks, [{ kind: 'facts', heading: 'Team', facts: [{ value: '3', key: 'Papers', words: 'out for signing' }] }]);
  assert.deepEqual(noTickets.pages, { Staff: '7' });

  const notMine = company({ tickets: company0.tickets });
  assert.deepEqual(notMine.blocks, [{ kind: 'facts', heading: 'Team', facts: [{ value: '4', key: 'Tickets', words: 'open' }] }]);
  assert.equal(company({ tickets: { open: 0, opened: [], closed: [] } }).graph, undefined); // no days, no graph
});

test('Company: opened and closed matched by day', () => {
  const a = [{ day: '2026-11-01', count: 1 }, { day: '2026-11-03', count: 3 }];
  const b = [{ day: '2026-11-02', count: 2 }, { day: '2026-11-03', count: 5 }];
  assert.deepEqual(pairDays(a, b), {
    days: [{ day: '2026-11-01', count: 1 }, { day: '2026-11-02', count: 0 }, { day: '2026-11-03', count: 3 }],
    pair: [{ day: '2026-11-01', count: 0 }, { day: '2026-11-02', count: 2 }, { day: '2026-11-03', count: 5 }],
  });
  const { days: d, pair } = pairDays(opened, closed.slice(5)); // closed starts later: still the same 14 days
  assert.equal(d.length, 14);
  assert.deepEqual(d.map((x) => x.day), pair.map((x) => x.day));
  assert.deepEqual(pair, closed.slice(-14));
});

test('Content: delivered is floored and capped at 100', () => {
  const at = (week: number, delivered: number) => content({ sends: { ...sends, week, delivered: { week: delivered, days } } });
  assert.equal(at(1000, 996).hero?.sub, 'Sent this week · 99% delivered');
  assert.equal(at(1000, 996).pages.Notifications, '99% delivered');
  assert.equal(at(10, 12).hero?.sub, 'Sent this week · 100% delivered');
  assert.equal(at(10, 12).pages.Notifications, '100% delivered');
});

test('Content: no days, no graph, the hero stays', () => {
  const m = content({ sends: { ...sends, days: [] } });
  assert.equal(m.graph, undefined);
  assert.equal(m.hero?.value, '12.4k');
});

test('Company: no open invites reads just Staff', () => {
  assert.equal(company({ staff: { active: 7, invites: 0 } }).hero?.sub, 'Staff');
});

test('pairDays: last 14 of two offset lists, and one empty list', () => {
  const shifted = days.map((x, i) => ({ day: `2026-11-${String(i + 2).padStart(2, '0')}`, count: x.count }));
  const { days: d, pair } = pairDays(days, shifted); // 1–30 Nov and 2–31 Nov: 31 days in all
  assert.equal(d.length, 14);
  assert.equal(d[0]!.day, '2026-11-18');
  assert.equal(d.at(-1)!.day, '2026-11-31');
  assert.deepEqual(d.at(-1), { day: '2026-11-31', count: 0 }); // opened has no 31st
  assert.deepEqual(pair.at(-1), { day: '2026-11-31', count: 30 });
  assert.deepEqual(d.map((x) => x.day), pair.map((x) => x.day));

  const one = pairDays(days, []);
  assert.deepEqual(one.days, days.slice(-14));
  assert.ok(one.pair.every((x) => x.count === 0) && one.pair.length === 14);
  assert.deepEqual(pairDays([], []), { days: [], pair: [] });
});
