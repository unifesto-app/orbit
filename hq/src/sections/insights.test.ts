import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AnalyticsStats, DashboardStats } from '@orbit/contract';

import { heatRows, insights, weekdayLabel } from './insights.ts';
import { BUILT, builtKey } from './model.ts';

const DAY = 86_400_000;
const run = (first: string, counts: number[]) =>
  counts.map((count, i) => ({ day: new Date(Date.parse(`${first}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10), count }));

test('heat grid: each start weekday is padded back to its Monday', () => {
  // 2026-11-02 is a Monday; each next day starts one later in the week.
  for (let lead = 0; lead < 7; lead++) {
    const days = run(`2026-11-0${2 + lead}`, Array(30).fill(5));
    const rows = heatRows(days);
    assert.equal(rows[0]!.label, '2 Nov', `lead ${lead}`);
    assert.deepEqual(rows[0]!.cells.slice(0, lead), Array(lead).fill(null));
    assert.notEqual(rows[0]!.cells[lead], null);
    assert.equal(rows.length, Math.ceil((lead + 30) / 7));
    assert.ok(rows.every((r) => r.cells.length === 7));
    assert.equal(rows.flatMap((r) => r.cells).filter((c) => c !== null).length, 30);
  }
});

test('heat grid: the days after today are blank, and rows are labelled by their Monday', () => {
  const rows = heatRows(run('2026-11-07', Array(30).fill(3))); // Sat 7 Nov to Sun 6 Dec
  assert.deepEqual(rows.map((r) => r.label), ['2 Nov', '9 Nov', '16 Nov', '23 Nov', '30 Nov']);
  assert.deepEqual(rows[4]!.cells, [1, 1, 1, 1, 1, 1, 1]); // ends on a Sunday: no tail
  const short = heatRows(run('2026-11-02', Array(10).fill(3))); // Mon 2 to Wed 11 Nov
  assert.deepEqual(short[1]!.cells, [1, 1, 1, null, null, null, null]);
  assert.deepEqual(heatRows([]), []);
});

test('heat grid: three bands from the lowest day to the highest', () => {
  const rows = heatRows(run('2026-11-02', [0, 10, 33, 34, 66, 67, 100]));
  assert.deepEqual(rows[0]!.cells, [0, 0, 0, 1, 1, 2, 2]);
  const offset = heatRows(run('2026-11-02', [100, 200, 300]));
  assert.deepEqual(offset[0]!.cells.slice(0, 3), [0, 1, 2]); // the series' own range, not from zero
  assert.deepEqual(heatRows(run('2026-11-02', [7, 7, 7]))[0]!.cells.slice(0, 3), [1, 1, 1]); // all equal: middle
  assert.deepEqual(heatRows(run('2026-11-02', [0, 0, 0]))[0]!.cells.slice(0, 3), [0, 0, 0]); // all zero: lowest
});

test('weekday labels need no time zone', () => {
  assert.equal(weekdayLabel('2026-12-06'), 'Sun 6 Dec');
  assert.equal(weekdayLabel('2026-11-02'), 'Mon 2 Nov');
});

// Sat 7 Nov to Sun 6 Dec 2026.
const active = run('2026-11-07', Array.from({ length: 30 }, (_, i) => 100 + i));
const dash: DashboardStats = {
  people: { total: 4812, today: 14, week: 96, prevWeek: 71, days: active, active: { day: 212, week: 1140, month: 3000, prevWeek: 1018, days: active } },
  website: { visitors: 2310, views: 5920 },
};
const analytics = {
  since: '2026-10-01',
  active: { day: 212, week: 1140, month: 3000 },
  days: active.map(({ day, count }) => ({ day, active: count, new: 10, returning: count - 10 })),
  platforms: [
    { name: 'iOS', count: 580 },
    { name: 'Android', count: 380 },
    { name: 'Web', count: 40 },
    { name: 'App (older build)', count: 0 },
  ],
  versions: [],
  retention: [
    { week: '2026-10-12', size: 50, weeks: [0.4, 0.3, 0.2, 0.2] },
    { week: '2026-11-16', size: 60, weeks: [0.375, null, null, null] },
    { week: '2026-11-23', size: 0, weeks: [null, null, null, null] },
    { week: '2026-11-30', size: 70, weeks: [null, null, null, null] },
  ],
  signIns: [],
  ways: [],
  ages: [],
  genders: [],
  cities: [],
  follows: { people: 0, following: 0, p50: null, p90: null },
  deletions: { pending: 0, month: 0 },
  bookings: { total: 0, confirmed: 0, cancelled: 0, tickets: 0, days: [], sources: [], paid: 0, free: 0, perBooking: { p50: null, p90: null } },
  checkIn: { events: 0, tickets: 0, admitted: 0, rate: null, p50: null, p10: null },
  revenue: null,
} satisfies AnalyticsStats;

test('Insights with both answers', () => {
  const m = insights(dash, analytics);
  assert.deepEqual(m.hero, { value: '212', sub: 'Active today · 1,140 this week', change: { now: 1140, last: 1018 } });
  assert.equal(m.graph?.title, 'Active people');
  assert.equal(m.graph?.days.length, 30);
  assert.equal(m.graph?.label, 'People active a day for the last 30 days, 212 today');
  assert.deepEqual(m.graph?.week?.days, active.slice(-7));
  assert.equal(m.graph?.week?.label, 'People active a day for the last 7 days, 212 today');
  assert.equal(m.graph?.right, undefined);
  assert.deepEqual(m.blocks.map((b) => b.kind), ['heat', 'platforms', 'gauge', 'stat']);
  const heat = m.blocks[0]!;
  assert.ok(heat.kind === 'heat' && heat.heading === 'By day' && heat.rows.length === 5);
  assert.equal(heat.label, 'People active each day, the last 30 days, a row a week, from 100 to 129 a day');
  assert.deepEqual(m.blocks[1], {
    kind: 'platforms',
    shares: [
      { name: 'iOS', pct: '58%', count: 580 },
      { name: 'Android', pct: '38%', count: 380 },
      { name: 'Web', pct: '4%', count: 40 },
    ],
    busiest: 'Sun 6 Dec, 129 active.',
  });
  assert.deepEqual(m.blocks[2], {
    kind: 'gauge',
    heading: 'Came back',
    share: 0.375,
    value: '38%',
    words: 'the week after',
    label: '38% came back the week after',
    note: 'Of sign-ups in the week of 16 Nov, 38% came back the week after.',
  });
  assert.deepEqual(m.blocks[3], { kind: 'stat', heading: 'Website', value: '2,310', sub: 'Visitors in 7 days, 5,920 page views' });
  assert.deepEqual(m.pages, { Analytics: '212 today', Website: '2,310 visitors' });
});

test('Insights without analytics keeps the dashboard parts', () => {
  for (const a of [null, undefined]) {
    const m = insights(dash, a);
    assert.ok(m.hero && m.graph);
    assert.deepEqual(m.blocks.map((b) => b.kind), ['stat']);
  }
  const bare = insights({});
  assert.deepEqual(bare, { blocks: [], pages: {} });
});

test('no cohort with a week after: no Came back', () => {
  const m = insights(dash, { ...analytics, retention: analytics.retention.map((c) => ({ ...c, weeks: [null, null, null, null] })) });
  assert.ok(!m.blocks.some((b) => b.kind === 'gauge'));
  const empty = insights(dash, { ...analytics, retention: [{ week: '2026-11-16', size: 0, weeks: [0, null, null, null] }] });
  assert.ok(!empty.blocks.some((b) => b.kind === 'gauge')); // an empty cohort says nothing
});

test('platforms: zeros left out; busiest the latest on a tie, none when all zero', () => {
  const tie = analytics.days.map((x, i) => ({ ...x, active: i === 3 || i === 20 ? 500 : 1 }));
  const m = insights(dash, { ...analytics, days: tie, platforms: [{ name: 'Web', count: 0 }, { name: 'iOS', count: 3 }] });
  const p = m.blocks.find((b) => b.kind === 'platforms');
  assert.deepEqual(p, { kind: 'platforms', shares: [{ name: 'iOS', pct: '100%', count: 3 }], busiest: `${weekdayLabel(tie[20]!.day)}, 500 active.` });
  const quiet = insights(dash, { ...analytics, days: analytics.days.map((x) => ({ ...x, active: 0 })), platforms: [{ name: 'iOS', count: 0 }] });
  assert.ok(!quiet.blocks.some((b) => b.kind === 'platforms'));
});

test('Insights is built and opens in the app', () => {
  assert.equal(builtKey('Insights'), 'insights');
  assert.ok(BUILT.insights);
});

test('a share above 0 that rounds to 0 is "<1%"', () => {
  const m = insights(dash, { ...analytics, platforms: [{ name: 'iOS', count: 999 }, { name: 'Web', count: 1 }] });
  const p = m.blocks.find((b) => b.kind === 'platforms');
  assert.ok(p?.kind === 'platforms');
  assert.deepEqual(p.shares.map((x) => x.pct), ['100%', '<1%']);
});

test('a cohort with weeks[0] at 0 is a real 0% and shows', () => {
  const m = insights(dash, { ...analytics, retention: [{ week: '2026-11-16', size: 40, weeks: [0, null, null, null] }] });
  const g = m.blocks.find((b) => b.kind === 'gauge');
  assert.ok(g?.kind === 'gauge');
  assert.equal(g.share, 0);
  assert.equal(g.value, '0%');
});

test('heat grid: a non-finite count counts as 0', () => {
  const rows = heatRows(run('2026-11-02', [NaN, Infinity, 6, 3]));
  assert.deepEqual(rows[0]!.cells.slice(0, 4), [0, 0, 2, 1]);
});
