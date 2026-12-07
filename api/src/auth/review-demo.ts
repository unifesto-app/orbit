import type { DashboardStats, DayCount } from "@orbit/contract";
import { last30, weeksOf } from "../analytics.ts";

// What the HQ app's App Review account sees (auth/review.ts; build plan "Review account: demo-safe by default"). It holds
// no staff access, so requireFeature (roles/access.ts) never lets it reach a staff handler: on a route listed here it
// gets this fixed answer, and on every other staff route the usual 404. Code, not rows: made-up numbers, typed by the
// contract, with days relative to now, so nothing is seeded into real tables and real counts stay clean.
// A PR that makes a shipped hq screen read another staff route adds its sample here in the same PR, or the reviewer sees
// that screen empty. Any change here gets a Fable review.

// Every block and every optional field filled: the demo shows all six features.
type Full<T> = { [K in keyof T]-?: NonNullable<T[K]> extends readonly unknown[] ? NonNullable<T[K]> : NonNullable<T[K]> extends object ? Full<NonNullable<T[K]>> : T[K] };

// One number a day, oldest first, for the last 30 IST days.
const SIGNUPS = [38, 42, 35, 51, 47, 60, 55, 41, 39, 48, 52, 63, 58, 49, 44, 50, 57, 61, 54, 66, 72, 59, 53, 62, 68, 71, 64, 77, 81, 74];
const ACTIVE = [1180, 1215, 1162, 1240, 1298, 1376, 1331, 1204, 1189, 1252, 1287, 1402, 1365, 1258, 1231, 1270, 1315, 1388, 1342, 1420, 1486, 1397, 1322, 1364, 1431, 1478, 1442, 1519, 1574, 1503];
const BOOKINGS = [22, 31, 19, 27, 44, 58, 49, 24, 21, 30, 35, 52, 61, 46, 25, 28, 33, 47, 63, 55, 29, 26, 34, 39, 57, 66, 51, 31, 37, 42];
const TICKET = 34_900; // paise: what an average booking paid, ₹349

const series = (at: number, counts: number[]): DayCount[] => last30(at).map((day, i) => ({ day, count: counts[i]! }));

export function dashboardSample(at: number): DashboardStats {
  const signups = series(at, SIGNUPS);
  const bookings = series(at, BOOKINGS);
  const revenue = series(at, BOOKINGS.map((n) => n * TICKET));
  const paid = weeksOf(revenue);
  return {
    // today, week and prevWeek read off each series, as the real answer's are (analytics.ts weeksOf).
    people: {
      total: 18_420,
      ...weeksOf(signups),
      days: signups,
      // Distinct people over 7 or 30 days: more than any one day, fewer than the days added up.
      active: { day: ACTIVE[29]!, week: 3_960, month: 9_870, prevWeek: 3_610, days: series(at, ACTIVE) },
    },
    website: { visitors: 2_340, views: 6_910 },
    hosts: { total: 214, verified: 97, week: 6, follows: 5_130 },
    events: { upcoming: 48, week: 11, drafts: 17, cancelled: 9 },
    bookings: { ...weeksOf(bookings), checkInRate: 0.82, days: bookings },
    revenue: { ...paid, orbitWeek: Math.round(paid.week * 0.05), days: revenue },
    staff: { active: 7 },
    waiting: { requests: 3, support: 5, reports: 2, refunds: 1, payouts: 4, payoutAccounts: 2, tickets: 6, papers: 1 },
  } satisfies Full<DashboardStats>;
}

// By method and the route's pattern as registered ("GET /galaxy/dashboard"; hono/route routePath). A Map, so no key
// reaches Object's own properties. Release 1 reads the Dashboard only.
export const SAMPLES: ReadonlyMap<string, (at: number) => unknown> = new Map([["GET /galaxy/dashboard", dashboardSample]]);
