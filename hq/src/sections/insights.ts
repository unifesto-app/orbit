// Insights (hq-canvas/Insights.dc.html): who used Orbit today and over the month, the days by week, the platforms, who
// came back, and the website. The hero, the line chart and the website come from the dashboard; the grid, platforms and
// came back from GET /galaxy/analytics, so they're left out while that answer is missing.
import type { AnalyticsStats, DashboardStats } from '@orbit/contract';
import { dayLabel, whole } from '@orbit/mobile/format';

import type { Block, HeatRow, SectionModel } from './model.ts';
import { drawn } from './parts.ts';

const DAY = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// An IST calendar day ("2026-12-06") read as a UTC date: its weekday and arithmetic need no time zone.
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) => new Date(ms(day) + n * DAY).toISOString().slice(0, 10);
/** 0 Monday … 6 Sunday. */
const fromMonday = (day: string) => (new Date(ms(day)).getUTCDay() + 6) % 7;

/** "Sun 6 Dec". */
export const weekdayLabel = (day: string) => `${WEEKDAYS[new Date(ms(day)).getUTCDay()]} ${dayLabel(day)}`;

/** The By day grid: a row a week, Monday to Sunday, each labelled by its Monday. Days before the first and after the last
 * (today) are null. Each day's band comes from the series' own range, in thirds from lowest to highest; an all-equal
 * series sits in the middle band, unless it's all zeros, which sit in the lowest (as Home's line lies on the floor). */
export function heatRows(days: { day: string; count: number }[]): HeatRow[] {
  if (!days.length) return [];
  const counts = days.map((d) => (Number.isFinite(d.count) ? d.count : 0));
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  const band = (v: number): 0 | 1 | 2 => (hi === lo ? (hi === 0 ? 0 : 1) : (Math.min(2, Math.floor(((v - lo) / (hi - lo)) * 3)) as 0 | 1 | 2));
  const lead = fromMonday(days[0]!.day);
  const cells = [...Array<null>(lead).fill(null), ...counts.map(band)];
  const monday = addDays(days[0]!.day, -lead);
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, r) => {
    const row = cells.slice(r * 7, r * 7 + 7);
    return { label: dayLabel(addDays(monday, 7 * r)), cells: [...row, ...Array<null>(7 - row.length).fill(null)] };
  });
}

/** A share above 0 that rounds to 0 is "<1%", so a platform that's there never reads as none. */
const pctOf = (share: number) => {
  const pct = Math.round(share * 100);
  return pct === 0 && share > 0 ? '<1%' : `${pct}%`;
};

export function insights(d: DashboardStats, a?: AnalyticsStats | null): SectionModel {
  const { people, website } = d;
  const active = people?.active;
  const today = active ? whole(active.day) : '';
  const blocks: Block[] = [];
  if (a) {
    const actives = a.days.map((x) => (Number.isFinite(x.active) ? x.active : 0));
    if (a.days.length) {
      blocks.push({
        kind: 'heat',
        heading: 'By day',
        rows: heatRows(a.days.map((x) => ({ day: x.day, count: x.active }))),
        label: `People active each day, the last 30 days, a row a week, from ${whole(Math.min(...actives))} to ${whole(Math.max(...actives))} a day`,
      });
    }
    const shown = a.platforms.filter((p) => p.count > 0);
    const total = shown.reduce((n, p) => n + p.count, 0);
    // The latest on a tie: the most recent busiest day.
    const top = a.days.reduce<(typeof a.days)[number] | null>((b, x) => (!b || x.active >= b.active ? x : b), null);
    const busiest = top && top.active > 0 ? `${weekdayLabel(top.day)}, ${whole(top.active)} active.` : undefined;
    if (shown.length || busiest)
      blocks.push({ kind: 'platforms', shares: shown.map((p) => ({ name: p.name, pct: pctOf(p.count / total), count: p.count })), ...(busiest && { busiest }) });
    const cohort = [...a.retention].reverse().find((c) => c.size > 0 && c.weeks[0] != null);
    if (cohort) {
      const share = cohort.weeks[0]!;
      const pct = `${Math.round(share * 100)}%`;
      blocks.push({
        kind: 'gauge',
        heading: 'Came back',
        share,
        value: pct,
        words: 'the week after',
        label: `${pct} came back the week after`,
        note: `Of sign-ups in the week of ${dayLabel(cohort.week)}, ${pct} came back the week after.`,
      });
    }
  }
  if (website) blocks.push({ kind: 'stat', heading: 'Website', value: whole(website.visitors), sub: `Visitors in 7 days, ${whole(website.views)} page views` });
  return {
    ...(active && {
      hero: { value: today, sub: `Active today · ${whole(active.week)} this week`, change: { now: active.week, last: active.prevWeek } },
    }),
    ...(active && drawn(active.days) && {
      graph: {
        title: 'Active people',
        days: active.days.slice(-30),
        label: `People active a day for the last 30 days, ${today} today`,
        week: { days: active.days.slice(-7), label: `People active a day for the last 7 days, ${today} today` },
      },
    }),
    blocks,
    pages: {
      ...(active && { Analytics: `${today} today` }),
      ...(website && { Website: `${whole(website.visitors)} visitors` }),
    },
  };
}
