// The read-only pages (HQ44; Teams3, Venues3, Webhooks3, Analytics3, Website3; Galaxy's /teams, /venues,
// /money/failed-webhooks, /analytics, /website), pure for Node's tests (readonly.test.ts). Reads: GET /galaxy/teams?page=
// (Teams), /galaxy/venues (Venues), /galaxy/money/failed-webhooks (Failed webhooks), /galaxy/analytics (Analytics,
// audited) and /galaxy/website/stats (Website, audited). None of them writes. The screens are app/(in)/(staff)/.
import { type AnalyticsStats, type DayCount, type FailedWebhook, type GalaxySeat, HOST_STATUS_WORDS, hasPage, type SiteStats, type Staff, type StaffVenue } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { inr } from './format.ts';
import { dayLabel, timeLabel } from './inbox.ts';
import { dayShort } from './reports.ts';
import type { Fact } from './sections/model.ts';
import type { Tone } from './status.ts';

const IST = 330 * 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type Tally = { name: string; count: number }[];

/** A share as a whole percent; above 0 but rounding to 0 is "<1%", so what's there never reads as none. "–" with no total. */
export function pct(part: number, of: number): string {
  if (!of) return '–';
  const p = Math.round((part / of) * 100);
  return p === 0 && part > 0 ? '<1%' : `${p}%`;
}
const share = (v: number | null) => (v === null ? '–' : pct(v, 1));

// ---------- Team members (Teams3) ----------

// Galaxy's words: crew on the host itself is a Venue's Desk; on an event, its Crew.
const ROLES = { admin: 'Admin', lead: 'Event lead', crew: 'Crew' } as const;
export const roleOf = (s: Pick<GalaxySeat, 'role' | 'event'>) => (s.role === 'crew' && !s.event ? 'Desk' : ROLES[s.role]);

/** "Nov", with the year when it isn't this one (India's). */
function monthOf(at: string, now: number) {
  const d = new Date(Date.parse(at) + IST);
  const y = d.getUTCFullYear();
  return `${MONTHS[d.getUTCMonth()]}${y === new Date(now + IST).getUTCFullYear() ? '' : ` ${y}`}`;
}

/** A row as Teams3 draws it: the person, then the host and the event they're on, the host's state when it isn't live,
 * else since when; Owner in place of the role on the owner's seat. */
export function teamRow(s: GalaxySeat, now = Date.now()) {
  const after = s.status !== 'live' ? `host ${HOST_STATUS_WORDS[s.status].toLowerCase()}` : s.event ? s.event.title : `since ${monthOf(s.since, now)}`;
  return { face: initials(s.name), title: s.name ?? 'No name yet', sub: `${s.host} · ${after}`, tag: { text: s.owner ? 'Owner' : roleOf(s) } };
}

/** Where a tap goes, as Galaxy links it: the person's page for holders of Users, else the host's for holders of Hosts. */
export function teamOpens(s: GalaxySeat, staff: Staff | null): string | null {
  if (hasPage(staff, 'users')) return `/users/${s.userId}`;
  if (hasPage(staff, 'hosts')) return `/hosts/${s.hostId}`;
  return null;
}

// ---------- Venues (Venues3) ----------

export type VenueState = 'live' | 'setup' | 'none' | 'paused' | 'suspended' | 'archived';
const VENUE_WORDS: Record<VenueState, string> = { ...HOST_STATUS_WORDS, setup: 'Setup pending', none: 'No stations' };
const VENUE_TONES: Record<VenueState, Tone> = { live: 'plain', setup: 'act', none: 'plain', paused: 'plain', suspended: 'bad', archived: 'plain' };

/** Galaxy's VenueBadge: the host's own state first (a venue that isn't live takes no bookings), then setup, then stations. */
export function venueState({ host, venue, stations }: StaffVenue): VenueState {
  if (host.status !== 'live') return host.status;
  if (!venue) return 'setup';
  return stations.some((s) => !s.archived) ? 'live' : 'none';
}

export function venueRow(v: StaffVenue) {
  const n = v.stations.filter((s) => !s.archived).length;
  const state = venueState(v);
  return {
    face: initials(v.host.name),
    title: v.host.name,
    sub: `${v.venue ? v.venue.area : v.host.city} · ${n ? `${n} ${n === 1 ? 'station' : 'stations'}` : 'no stations yet'}`,
    tag: { text: VENUE_WORDS[state], tone: VENUE_TONES[state] },
  };
}

/** A tap opens the host's page, for holders of Hosts. */
export const venueOpens = (v: StaffVenue, staff: Staff | null) => (hasPage(staff, 'hosts') ? `/hosts/${v.host.id}` : null);

export const ALL = 'all';

/** All, then each state other than Live that some venue is in, with its count, in the badge's order. */
export function venueChips(vs: readonly StaffVenue[]) {
  const counts = new Map<VenueState, number>();
  for (const v of vs) counts.set(venueState(v), (counts.get(venueState(v)) ?? 0) + 1);
  const order: VenueState[] = ['setup', 'none', 'paused', 'suspended', 'archived'];
  return [{ key: ALL, label: 'All', count: vs.length }, ...order.filter((k) => counts.has(k)).map((k) => ({ key: k, label: VENUE_WORDS[k], count: counts.get(k)! }))];
}

export const venuesIn = (vs: readonly StaffVenue[], chip: string) => (chip === ALL ? vs : vs.filter((v) => venueState(v) === chip));

// ---------- Failed webhooks (Webhooks3) ----------

/** "9:12" today, else "Yesterday", a weekday within the week, or "4 Dec". India's time. */
export function shortWhen(at: string, now: number) {
  const day = dayLabel(at, now);
  return day === 'Today' ? timeLabel(at) : day === 'Yesterday' ? day : dayShort(at, now);
}

export const webhookRow = (w: FailedWebhook, now = Date.now()) => ({ title: w.reason, excerpt: w.excerpt, side: shortWhen(w.receivedAt, now) });

// ---------- Analytics and Website: shared shapes ----------

/** One bar under a label: the label, its number or share, and how full the bar is (0 to 1). */
export type Meter = { name: string; value: string; fill: number };
export type Graph = { title: string; value: string; days: DayCount[]; change: { now: number; last: number } | null; label: string };
export type Block = { heading: string; meters: Meter[] } | { heading: string; facts: Fact[] } | { heading: string; lines: { name: string; value: string }[] };

const fill = (part: number, of: number) => (of > 0 ? Math.min(1, Math.max(0, part / of)) : 0);

/** A tally's bars, each the share of `of`: shown as the count (`counts`) or as the share. */
export const meters = (data: Tally, of: number, counts: boolean): Meter[] => data.map((r) => ({ name: r.name, value: counts ? whole(r.count) : pct(r.count, of), fill: fill(r.count, of) }));

/** The last 7 days against the 7 before, for the graph's change pill; null without 14 days to compare. */
export function weekChange(counts: readonly number[]): { now: number; last: number } | null {
  if (counts.length < 14) return null;
  const sum = (xs: readonly number[]) => xs.reduce((n, x) => n + (Number.isFinite(x) ? x : 0), 0);
  return { now: sum(counts.slice(-7)), last: sum(counts.slice(-14, -7)) };
}

/** Each of the 4 weeks after sign-up: of everyone in the cohorts whose week has ended, the share that came back. */
export function cameBack(retention: AnalyticsStats['retention']): Meter[] {
  return [0, 1, 2, 3].flatMap((k) => {
    const cohorts = retention.filter((c) => c.size > 0 && c.weeks[k] != null);
    const size = cohorts.reduce((n, c) => n + c.size, 0);
    if (!size) return [];
    const back = cohorts.reduce((n, c) => n + c.size * c.weeks[k]!, 0) / size;
    return [{ name: `${k + 1} ${k ? 'weeks' : 'week'}`, value: pct(back, 1), fill: fill(back, 1) }];
  });
}

const blocksOf = (blocks: Block[]) => blocks.filter((b) => ('meters' in b ? b.meters : 'facts' in b ? b.facts : b.lines).length > 0);

// ---------- Analytics (Analytics3) ----------

/** Analytics3, top to bottom. Revenue shows only when the API sends it (holders of Money): `revenue` present and not
 * null, even at ₹0. */
export function analyticsPage(a: AnalyticsStats) {
  const { active: act, follows, bookings: b, checkIn } = a;
  const accounts = follows.people;
  const top: Fact[] = [
    { value: whole(act.day), key: 'Today', words: 'active' },
    { value: whole(act.week), key: 'This week', words: 'active' },
    { value: whole(act.month), key: 'This month', words: 'active' },
    { value: pct(act.day, act.month), key: 'Came today', words: 'of the month' },
  ];
  const graphs: Graph[] = [];
  if (a.since && a.days.length) {
    const last = a.days[a.days.length - 1]!;
    const active = a.days.map((d) => ({ day: d.day, count: d.active }));
    const fresh = a.days.slice(-14).map((d) => ({ day: d.day, count: d.new }));
    graphs.push(
      { title: 'Active a day', value: whole(act.day), days: active, change: weekChange(active.map((d) => d.count)), label: `People active a day for the last ${active.length} days, ${whole(act.day)} today` },
      { title: 'New a day', value: whole(last.new), days: fresh, change: null, label: `New people a day for the last ${fresh.length} days, ${whole(last.new)} today` },
    );
  }
  const signIns = a.signIns.reduce((n, r) => n + r.count, 0);
  const blocks = blocksOf([
    { heading: 'Came back after', meters: cameBack(a.retention) },
    { heading: 'Phones', meters: meters(a.platforms, act.month, true) },
    { heading: 'App versions', meters: meters(a.versions, act.week, false) },
    { heading: 'Cities', meters: meters(a.cities, accounts, true) },
    { heading: 'Age', meters: meters(a.ages, accounts, false) },
    { heading: 'Sign-ins', facts: a.signIns.map((r) => ({ value: pct(r.count, signIns), key: r.name, words: '' })) },
    {
      heading: 'Bookings and money',
      facts: [
        { value: whole(b.total), key: 'Bookings', words: '30 days' },
        { value: share(checkIn.rate), key: 'Checked in', words: '' },
        ...(a.revenue != null ? [{ value: inr(a.revenue.gross), key: 'Revenue', words: '30 days' }] : []),
        { value: pct(follows.following, accounts), key: 'Follow a host', words: 'of people' },
      ],
    },
  ]);
  return { top, graphs, blocks };
}

// ---------- Website (Website3) ----------

/** A median time on a page as Website3 writes it: "0:48", "3:05". */
export function minSec(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return '–';
  const n = Math.max(0, Math.round(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

/** Core Web Vitals by Google's thresholds (good, then poor), at the 75th percentile of views, as Galaxy rates them. */
function rate(v: number | null, good: number, poor: number, show: (v: number) => string): Pick<Fact, 'value' | 'words'> {
  return v === null ? { value: '–', words: '' } : { value: show(v), words: v <= good ? 'good' : v <= poor ? 'needs work' : 'poor' };
}

// deviceOf's systems that are phones.
const PHONES = new Set(['iPhone', 'Android']);

/** Website3, top to bottom; null before the visit log has a day. */
export function websitePage(t: SiteStats) {
  if (!t.since) return null;
  const today = t.days[t.days.length - 1];
  const visitors = t.days.slice(-14).map((d) => ({ day: d.day, count: d.visitors }));
  const phones = t.os.filter((o) => PHONES.has(o.name)).reduce((n, o) => n + o.count, 0);
  const top: Fact[] = [
    { value: whole(t.visitors), key: 'Visitors', words: '30 days' },
    { value: whole(t.views), key: 'Page views', words: '' },
    { value: whole(t.today.visitors), key: 'Today', words: 'visitors' },
    { value: minSec(t.seconds), key: 'Time on a page', words: 'median' },
  ];
  const graphs: Graph[] = today
    ? [{ title: 'Visitors a day', value: whole(t.today.visitors), days: visitors, change: weekChange(t.days.map((d) => d.visitors)), label: `Visitors a day for the last ${visitors.length} days, ${whole(t.today.visitors)} today` }]
    : [];
  const blocks = blocksOf([
    { heading: 'Came from', meters: meters(t.sources.map((s) => ({ name: s.name, count: s.visitors })), t.visitors, true) },
    { heading: 'Pages', lines: t.pages.map((p) => ({ name: p.name, value: whole(p.views) })) },
    {
      heading: 'Page speed',
      facts: [
        { key: 'Loads', ...rate(t.vitals.lcp, 2500, 4000, (ms) => `${(ms / 1000).toFixed(1)} s`) },
        { key: 'Responds', ...rate(t.vitals.inp, 200, 500, (ms) => `${Math.round(ms)} ms`) },
        { key: 'Shifts', ...rate(t.vitals.cls, 0.1, 0.25, String) },
        ...(t.visitors ? [{ value: pct(phones, t.visitors), key: 'On phones', words: 'of visitors' }] : []),
      ],
    },
  ]);
  return { top, graphs, blocks };
}
