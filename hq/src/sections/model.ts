// A section screen's content ((in)/(staff)/section/[key].tsx), worked out from GET /galaxy/dashboard (and, for Insights,
// GET /galaxy/analytics). Pure, so node:test runs it (sections.test.ts). One file per section turns the answers into a
// SectionModel; each part shows only when its block is in the answer. A new section adds its file and a line in BUILT.
import { type AnalyticsStats, type DashboardStats, type DayCount, navFor, type Staff } from '@orbit/contract';
import type { HeatRow } from '@orbit/mobile/charts';

import { linked } from '../routes.ts';
import { community } from './community.ts';
import { company } from './company.ts';
import { content } from './content.ts';
import { hosts } from './hosts.ts';
import { insights } from './insights.ts';
import { money } from './money.ts';

/** This week against last week, for a ChangePill (none without a last week). */
export type Change = { now: number; last?: number | null };

export type Hero = { value: string; sub: string; change?: Change };

/** The graph card: its title, what sits at its right (a value with its change, or a line of text), and its days: bars of
 * the last 14, or with `week` a line of the last 30 and a Week | Month toggle (Month first; `week` the last 7). `pair`: a
 * second series on the same days, drawn beside each day's bar (Company's opened and closed). `show`: how the bars'
 * figure is written, when it isn't a plain count (Money's paise). */
export type Graph = {
  title: string;
  right?: { value: string; change: Change } | { text: string };
  days: DayCount[];
  pair?: DayCount[];
  show?: (n: number) => string;
  label: string;
  week?: { days: DayCount[]; label: string };
};

// A heat-grid row, as @orbit/mobile/charts draws it.
export type { HeatRow };

export type Share = { name: string; pct: string; count: number };

export type Fact = { value: string; key: string; words: string };

/** What follows the graph, each under its heading. */
export type Block =
  | { kind: 'facts'; heading: string; facts: Fact[] }
  | { kind: 'gauge'; heading: string; share: number; value: string; words: string; label: string; note: string }
  | { kind: 'heat'; heading: string; rows: HeatRow[]; label: string }
  // No heading: it follows the heat grid. `busiest`: "Sun 6 Dec, 212 active."
  | { kind: 'platforms'; shares: Share[]; busiest?: string }
  | { kind: 'stat'; heading: string; value: string; sub: string };

/** `pages`: a value for some of the section's pages, by their label in hqNav. */
export type SectionModel = { hero?: Hero; graph?: Graph; blocks: Block[]; pages: Partial<Record<string, string>> };

// Each section's key in the app's route (/section/<key>) and its title in hqNav.
export const TITLES = {
  insights: 'Insights',
  community: 'Community',
  hosts: 'Hosts and events',
  money: 'Money',
  content: 'Content',
  company: 'Company',
} as const;

export type SectionKey = keyof typeof TITLES;

/** A route's key as a section's, or null ("toString" isn't one). */
export const keyOf = (key: string): SectionKey | null => (Object.hasOwn(TITLES, key) ? (key as SectionKey) : null);

/** Each section's model, by key: a section not here isn't shown. */
export const BUILT: Partial<Record<SectionKey, (d: DashboardStats, a?: AnalyticsStats | null) => SectionModel>> = { insights, community, hosts, money, content, company };

/** The built section's key for an hqNav title, or null. */
export const builtKey = (title: string): SectionKey | null => {
  const key = (Object.keys(TITLES) as SectionKey[]).find((k) => TITLES[k] === title);
  return key && BUILT[key] ? key : null;
};

export type Page = { label: string; href: string; value?: string };

/** The section's pages this person can open here, in hqNav's order, each with its value when the model has one. Null when
 * the key isn't a built section or the section isn't open to them. A page left out of the app (routes.ts) isn't listed. */
export function pagesFor(key: string, staff: Staff | null, model?: SectionModel | null): Page[] | null {
  const k = keyOf(key);
  if (!k || !BUILT[k]) return null;
  const section = navFor(staff).find((s) => s.title === TITLES[k]);
  if (!section) return null;
  return linked(section.items).map((i) => {
    const value = model?.pages[i.label];
    return { label: i.label, href: i.href, ...(value !== undefined && { value }) };
  });
}

/** Home's Sections rows: each section this person opens, with its key, when it has a page that opens here. */
export const homeSections = (staff: Staff | null) =>
  navFor(staff).flatMap((section) => {
    const key = builtKey(section.title);
    return key && pagesFor(key, staff)?.length ? [{ section, key }] : [];
  });
