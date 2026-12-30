import {
  type AnalyticsStats,
  APPLICATION_STATUSES,
  type ApplicationList,
  type AskAdmin,
  type Broadcast,
  type Broadcasts,
  type CareersStats,
  type Channel,
  type CheckInEvent,
  type CheckInEventPage,
  type CheckInEvents,
  type ContentAdmin,
  type DashboardStats,
  type DayCount,
  DEFAULT_CONTENT,
  type DeliveryLog,
  type DocDetail,
  type DocList,
  EVENT_STATUSES,
  type EventDetails,
  type EventRequest,
  type FailedWebhook,
  FEATURE_PAGES,
  type GalaxyHostFile,
  type GalaxyKinds,
  type GalaxyPersonFile,
  type GalaxySeats,
  type GalaxyWording,
  type HostFees,
  type InboxPage,
  KINDS,
  type KindDef,
  type NoticeKind,
  type OpeningAdmin,
  type OpeningList,
  PAYMENT_STATUSES,
  type PaymentDetail,
  type PaymentList,
  type PaymentRow,
  type Payouts,
  PLATFORMS,
  PM_CLOSED,
  type PmActivity,
  type PmBoard,
  type PmTask,
  type PmTaskRow,
  type PmTrack,
  type RefundAsk,
  type RefundQueue,
  type RefundRow,
  type ReportSubject,
  ROLE_PAGES,
  ROOM_OPEN_DAYS,
  type SiteStats,
  type StaffBooking,
  type StaffEvent,
  type StaffEventRequest,
  type StaffRequest,
  type StaffVerifyRequest,
  type StaffEvents,
  type StaffFeature,
  STAFF_FEATURES,
  type StaffGrant,
  type StaffInvite,
  type StaffLineup,
  type StaffPayoutAccount,
  type StaffPerson,
  type StaffReport,
  type StaffReportDetail,
  type StaffReportList,
  type StaffRoom,
  type StaffRoomRow,
  type StaffRooms,
  type StaffSlotHolds,
  type StaffSupportList,
  type StaffSupportRow,
  type StaffSupportThread,
  type StaffVenues,
  SUPPORT_STATUSES,
  type SupportApp,
  type Wording,
  DISPUTE_STATES,
  type DisputeDetail,
  type DisputeList,
  type DisputeRow,
} from "@orbit/contract";
import { istDay } from "../activity.ts";
import { addDays, last30, weeksOf } from "../analytics.ts";
import { isUuid, pageOf } from "../http.ts";
import { saleMoney } from "../payments/sale.ts";
import { branches, fill, inboxFor, pushFor, samplesOf, SUBJECT_OFF, varsOf, words } from "../notification-emails.ts";

// What the HQ app's App Review account sees (auth/review.ts; build plan "Review account: demo-safe by default"). It holds
// no staff access, so requirePage (roles/access.ts) never lets it reach a staff handler: on a GET listed in SAMPLES it
// gets this fixed answer, and on every other staff route 403 "demo" ("Demo account: changes are off."), so a write's
// button answers politely and nothing changes. Code, not rows: made-up people and numbers, typed by the contract, with
// days relative to now, so nothing is seeded into real tables and real counts stay clean. Other review accounts get the
// usual 404 on every staff route.
// POST /galaxy/assistant (ask.ts), the one route not a GET HQ's account may use, answers it from dashboardSample.
// A PR that makes a shipped hq screen read another staff route adds its sample here in the same PR, or the reviewer sees
// that screen refused. Any change here gets a Fable review.

// Every block and every optional field filled: the demo shows all six features.
type Full<T> = { [K in keyof T]-?: NonNullable<T[K]> extends readonly unknown[] ? NonNullable<T[K]> : NonNullable<T[K]> extends object ? Full<NonNullable<T[K]>> : T[K] };

// One number a day, oldest first, for the last 30 IST days.
const SIGNUPS = [38, 42, 35, 51, 47, 60, 55, 41, 39, 48, 52, 63, 58, 49, 44, 50, 57, 61, 54, 66, 72, 59, 53, 62, 68, 71, 64, 77, 81, 74];
const ACTIVE = [1180, 1215, 1162, 1240, 1298, 1376, 1331, 1204, 1189, 1252, 1287, 1402, 1365, 1258, 1231, 1270, 1315, 1388, 1342, 1420, 1486, 1397, 1322, 1364, 1431, 1478, 1442, 1519, 1574, 1503];
const BOOKINGS = [22, 31, 19, 27, 44, 58, 49, 24, 21, 30, 35, 52, 61, 46, 25, 28, 33, 47, 63, 55, 29, 26, 34, 39, 57, 66, 51, 31, 37, 42];
const TICKET = 34_900; // paise: what an average booking paid, ₹349
const SENDS = [1620, 1585, 1710, 1544, 1802, 1930, 1876, 1598, 1561, 1690, 1735, 1912, 1968, 1704, 1577, 1640, 1722, 1885, 1994, 1810, 1603, 1582, 1668, 1749, 1903, 1987, 1836, 1615, 1694, 1758];
const FAILED = [41, 28, 63, 35, 72, 54, 47, 22, 39, 58, 31, 86, 44, 26, 61, 33, 49, 77, 52, 38, 24, 57, 29, 68, 45, 90, 36, 53, 21, 64]; // of SENDS, a day
const OPENED = [2, 1, 0, 3, 1, 2, 0, 0, 1, 2, 1, 3, 0, 1, 2, 0, 1, 1, 2, 0, 0, 1, 3, 2, 1, 0, 1, 2, 1, 1];
const CLOSED = [1, 2, 1, 0, 2, 1, 0, 0, 2, 1, 1, 2, 1, 0, 1, 0, 2, 1, 1, 1, 0, 0, 2, 3, 1, 1, 0, 1, 2, 0];

const series = (at: number, counts: number[]): DayCount[] => last30(at).map((day, i) => ({ day, count: counts[i]! }));

// HQ's inbox (GET /me/inbox?app=hq, me-notifications.ts): staff notices over the last few days, worded as the real rows
// are (inboxFor), with made-up data and no names. Newest first; the first four unread.
const NOTICES: [ago: number, kind: NoticeKind, data: Record<string, unknown>][] = [
  [8 * 60_000, "staffNewRequest", { again: false }],
  [25 * 60_000, "staffRiskyAction", { action: "people.suspend", reason: "Repeated fake bookings" }],
  [70 * 60_000, "staffNewSupport", { app: "orbit" }],
  [2 * 3_600_000, "broadcastWaiting", { title: "New this weekend", audienceCount: 4_210 }],
  [5 * 3_600_000, "staffRefundFailed", { title: "Open Mic Night", amountPaise: 120_000 }],
  [26 * 3_600_000, "providerFailing", { channel: "email", failed: 9, total: 31 }],
  [2 * 86_400_000, "staffGrantAdded", { roles: ["Support"], reason: "Joining the support desk" }],
  [3 * 86_400_000, "staffHeavyPaging", { pages: 40 }],
  [5 * 86_400_000, "staffGrantStarted", { role: "Support", reason: "Joining the support desk" }],
];
const UNREAD = 4;

export function inboxSample(at: number) {
  return {
    items: NOTICES.map(([ago, kind, data], i) => {
      const w = inboxFor(kind, data);
      return { id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, at: new Date(at - ago).toISOString(), from: w.fromName, kind, type: "account", text: w.text, picture: null, opens: null, read: i >= UNREAD };
    }),
    unread: UNREAD,
    next: null,
  } satisfies InboxPage;
}

export function dashboardSample(at: number): DashboardStats {
  const signups = series(at, SIGNUPS);
  const bookings = series(at, BOOKINGS);
  const revenue = series(at, BOOKINGS.map((n) => n * TICKET));
  const paid = weeksOf(revenue);
  const sends = series(at, SENDS);
  const delivered = series(at, SENDS.map((n, i) => n - FAILED[i]!)); // never more than were sent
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
    sends: { ...weeksOf(sends), days: sends, delivered: { week: weeksOf(delivered).week, days: delivered } },
    tickets: { open: TASKS.filter((t) => !PM_CLOSED.includes(t.status)).length, opened: series(at, OPENED), closed: series(at, CLOSED) },
    staff: { active: 7, invites: 2 },
    // As each list counts it (dashboard.ts): Tickets' is the viewer's own, and the reviewer is on no ticket.
    waiting: {
      requests: REQUESTS.filter((r) => r.status === "open").length,
      verifyRequests: 1, // verifySample
      ownerRequests: 0, // no sample
      support: SUPPORT.filter((t) => t.status === "open").length,
      reports: REPORTS.filter((r) => r.status === "open").length,
      refunds: REFUNDS.filter((r) => r.status === "failed").length,
      refundAsks: refundAsksSample(at).length,
      disputes: disputesSample(at, { state: "toAnswer" }).total,
      payouts: 1, // payoutsSample's one asked
      payoutAccounts: ACCOUNTS.filter((a) => a.state === "checking").length,
      tickets: 0,
      papers: AGREEMENTS.filter((a) => a.hours === null).length,
    },
  } satisfies Full<DashboardStats>;
}

// ---------- Insights: GET /galaxy/analytics, agreeing with the Dashboard's sample ----------
// The same series: active a day is ACTIVE, of them new is SIGNUPS (everyone who signed up used the app that day), bookings
// made a day are BOOKINGS (all confirmed) and a few cancelled ones, and paid a day is the Dashboard's. Tallies carry the
// names analytics.ts gives them, in its order. People and cities are counts only.

const IST = 330 * 60_000;
const CANCELLED = [1, 0, 2, 0, 1, 3, 0, 1, 0, 0, 2, 1, 0, 2, 1, 0, 0, 3, 1, 0, 1, 0, 2, 0, 1, 2, 0, 1, 0, 1];
const OLDER = 45; // sign-ups a day before the 30 days SIGNUPS covers, for the retention cohorts
const BACK = [0.42, 0.34, 0.3, 0.27]; // the share back in the 1st to 4th week after sign-up, give or take a point
const round2 = (v: number) => Math.round(v * 100) / 100;
const total = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const byCount = (t: { name: string; count: number }[]) => [...t].sort((a, b) => b.count - a.count);

export function analyticsSample(at: number): AnalyticsStats {
  const today = istDay(at);
  const days = last30(at);
  const d = dashboardSample(at);
  const people = d.people!;
  const confirmed = total(BOOKINGS);
  const cancelled = total(CANCELLED);
  const paid = d.revenue!.days!;
  const gross = total(paid.map((x) => x.count));
  // As analytics.ts counts retention: the 8 full weeks before this one, Monday to Sunday; a week after sign-up is known
  // once it has fully ended. The log began 89 days ago, before every cohort.
  const since = addDays(today, -89);
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const signupsOn = (day: string) => {
    const i = days.indexOf(day);
    return i < 0 ? OLDER : SIGNUPS[i]!;
  };
  const retention = Array.from({ length: 8 }, (_, w) => {
    const week = addDays(monday, 7 * (w - 8));
    return {
      week,
      size: total(Array.from({ length: 7 }, (_, i) => signupsOn(addDays(week, i)))),
      weeks: BACK.map((share, k) => (Date.parse(`${addDays(week, 7 * (k + 2))}T00:00:00Z`) - IST <= at ? round2(share - 0.01 * (w % 3)) : null)),
    };
  });
  return {
    since,
    active: { day: people.active.day, week: people.active.week, month: people.active.month },
    days: days.map((day, i) => ({ day, active: ACTIVE[i]!, new: SIGNUPS[i]!, returning: ACTIVE[i]! - SIGNUPS[i]! })),
    // Distinct people in 30 days on each; one on two platforms counts on both, so they add up to a little over the month.
    platforms: byCount([
      { name: PLATFORMS.ios, count: 5_480 },
      { name: PLATFORMS.android, count: 4_010 },
      { name: PLATFORMS.web, count: 620 },
      { name: PLATFORMS.app, count: 85 },
    ]),
    versions: byCount([
      { name: `${PLATFORMS.ios} 1.0.0`, count: 1_910 },
      { name: `${PLATFORMS.android} 1.0.0`, count: 1_540 },
      { name: `${PLATFORMS.ios} 0.9.2`, count: 170 },
      { name: `${PLATFORMS.android} 0.9.2`, count: 115 },
    ]),
    retention,
    signIns: byCount([
      { name: "Phone code", count: 6_240 },
      { name: "Google", count: 2_310 },
      { name: "Apple", count: 1_480 },
      { name: "Email code", count: 640 },
      { name: "Passkey", count: 390 },
    ]),
    ways: [
      { name: "Phone", count: 15_870 },
      { name: "Email", count: 9_420 },
      { name: "Google", count: 5_960 },
      { name: "Apple", count: 3_210 },
      { name: "Passkey", count: 1_140 },
    ],
    // Every account in one band, one gender and at most one city: each adds up to people.total (cities to less).
    ages: [
      { name: "Under 18", count: 410 },
      { name: "18–24", count: 7_920 },
      { name: "25–34", count: 6_850 },
      { name: "35–44", count: 1_930 },
      { name: "45+", count: 640 },
      { name: "Not given", count: 670 },
    ],
    genders: byCount([
      { name: "Man", count: 9_310 },
      { name: "Woman", count: 7_640 },
      { name: "Not given", count: 860 },
      { name: "Rather not say", count: 340 },
      { name: "Non-binary", count: 180 },
      { name: "Other", count: 90 },
    ]),
    cities: [
      { name: "Hyderabad", count: 4_870 },
      { name: "Bengaluru", count: 3_920 },
      { name: "Chennai", count: 1_860 },
      { name: "Pune", count: 1_540 },
      { name: "Mumbai", count: 1_310 },
      { name: "Delhi", count: 980 },
      { name: "Visakhapatnam", count: 640 },
      { name: "Kochi", count: 520 },
      { name: "Vijayawada", count: 470 },
      { name: "Ahmedabad", count: 380 },
      { name: "Others", count: 1_190 },
    ],
    follows: { people: people.total, following: 2_140, p50: 2, p90: 6 }, // 5,130 follows, as hosts.follows
    deletions: { pending: 6, month: 14 },
    bookings: {
      total: confirmed + cancelled,
      confirmed,
      cancelled,
      tickets: Math.round(confirmed * 1.6),
      days: days.map((day, i) => ({ day, count: BOOKINGS[i]! + CANCELLED[i]! })),
      sources: byCount([
        { name: "Orbit app", count: confirmed - 96 },
        { name: "Host", count: 96 },
      ]),
      paid: confirmed, // every confirmed one paid: paid a day is BOOKINGS × TICKET
      free: 0,
      perBooking: { p50: 1, p90: 3 },
    },
    // The Dashboard's 82%.
    checkIn: { events: 37, tickets: 1_250, admitted: 1_025, rate: d.bookings!.checkInRate, p50: 0.85, p10: 0.61 },
    // Gross is the paid days only: the cancelled bookings never paid, and the 4 refunds are of payments made before these
    // 30 days, so none of them is in gross.
    revenue: {
      gross,
      orbit: Math.round(gross * 0.05),
      refunded: 4 * TICKET,
      payments: confirmed,
      days: paid,
      kinds: [
        { name: "Tickets", count: gross },
        { name: "Slots", count: 0 },
      ],
      order: { p50: 29_900, p90: 99_800 },
    },
  } satisfies Full<AnalyticsStats>;
}

// ---------- Search: one made-up cast for People, Hosts, Events, Bookings, Payments and Support ----------
// Fixed ids so every row points at the others, times relative to now. Phones are +91 00000…, which no real number is
// (so the sample reads any 10 digits, where the real search reads only 6 to 9 first); emails @example.com; Razorpay ids
// say Demo. Each sample filters as its route does and answers in its shape, for someone holding all six features.

type Query = Record<string, string>;
const HOUR = 3_600_000;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ago = (at: number, hours: number) => new Date(at - hours * HOUR).toISOString();
// ilike '%q%'
const has = (s: string, q: string) => s.toLowerCase().includes(q.toLowerCase());
// readPhone (contract/user.ts), taking any 10 digits.
const phoneOf = (q: string) => {
  const m = /^(?:\+91|91(?=\d{10}$)|0(?=\d{10}$))?(\d{10})$/.exec(q.replace(/[\s\-()]/g, ""));
  return m ? `+91${m[1]}` : null;
};

// Newest first. 107 and 108 own the hosts; 111 to 113 are staff (STAFF), who are people too.
const PEOPLE = [
  { id: uuid(102), name: "Kabir Monsoon", phone: "+910000000102", email: "kabir.monsoon@example.com", suspended: false, hours: 30 },
  { id: uuid(103), name: "Tara Pebble", phone: "+910000000103", email: null, suspended: false, hours: 80 },
  { id: uuid(101), name: "Meera Lantern", phone: "+910000000101", email: "meera.lantern@example.com", suspended: false, hours: 100 },
  { id: uuid(104), name: "Rohan Kite", phone: "+910000000104", email: "rohan.kite@example.com", suspended: true, hours: 200 },
  { id: uuid(105), name: "Ira Marigold", phone: null, email: "ira.marigold@example.com", suspended: false, hours: 410 },
  { id: uuid(113), name: "Leela Nova", phone: "+910000000113", email: "leela.nova@example.com", suspended: false, hours: 600 },
  { id: uuid(106), name: "Dev Saffron", phone: "+910000000106", email: "dev.saffron@example.com", suspended: false, hours: 900 },
  { id: uuid(107), name: "Anika Rain", phone: "+910000000107", email: "anika.rain@example.com", suspended: false, hours: 2_000 },
  { id: uuid(108), name: "Arjun Tide", phone: "+910000000108", email: "arjun.tide@example.com", suspended: false, hours: 2_400 },
  { id: uuid(111), name: "Nisha Comet", phone: "+910000000111", email: "nisha.comet@example.com", suspended: false, hours: 3_000 },
  { id: uuid(112), name: "Farhan Meteor", phone: "+910000000112", email: "farhan.meteor@example.com", suspended: false, hours: 3_200 },
];
// `plan`: the fee plan the host picked, which its payments carry. `owner`: its owner and only Admin.
const HOSTS = [
  { id: uuid(201), slug: "demo-pebble-run-crew", name: "Pebble Run Crew", city: "Chennai", status: "paused", verified: false, plan: "3+2", kind: "other", owner: uuid(107), created: 1_500 },
  { id: uuid(202), slug: "demo-marigold-comedy-house", name: "Marigold Comedy House", city: "Bengaluru", status: "live", verified: false, plan: "3+2", kind: "comedy-group", owner: uuid(108), created: 1_800 },
  { id: uuid(203), slug: "demo-lantern-jam-club", name: "Lantern Jam Club", city: "Hyderabad", status: "live", verified: true, plan: "5+0", kind: "jam-circle", owner: uuid(107), created: 1_900 },
  { id: uuid(204), slug: "demo-monsoon-courts", name: "Monsoon Courts", city: "Pune", status: "live", verified: true, plan: "5+0", kind: "venue", owner: uuid(108), created: 2_300 },
] as const;
// Each with its one ticket type. `created` hours ago, starting on [days from today, at that hour] in India (a draft has
// no start yet; "now": at the top of the hour before this one) and lasting `long` hours. The draft has no bookings, so
// the status filter has one of each to show. 305 is on now (its door and room open), 306 ended two days ago (25 to 49
// hours), so its refund (803, 12 hours ago) and payout ask (1401, 10 hours ago) come after it at any hour: Check-in and
// Rooms show them.
const EVENTS: readonly {
  id: string; hostId: string; slug: string; title: string; category: string; status: "draft" | "published"; created: number;
  on: [day: number, hour: number] | "now" | null; long: number; ticketTypeId: string; ticketTypeName: string; pricePaise: number;
}[] = [
  { id: uuid(301), hostId: uuid(203), slug: "demo-lantern-jam-night", title: "Lantern Jam Night", category: "jams", status: "published", created: 300, on: [2, 19], long: 3, ticketTypeId: uuid(401), ticketTypeName: "General", pricePaise: 49_900 },
  { id: uuid(302), hostId: uuid(202), slug: "demo-marigold-open-mic", title: "Marigold Open Mic", category: "comedy", status: "published", created: 400, on: [4, 20], long: 2, ticketTypeId: uuid(402), ticketTypeName: "Front rows", pricePaise: 29_900 },
  { id: uuid(303), hostId: uuid(201), slug: "demo-pebble-sunrise-5k", title: "Pebble Sunrise 5K", category: "run-clubs", status: "published", created: 500, on: [7, 6], long: 2, ticketTypeId: uuid(403), ticketTypeName: "Runner", pricePaise: 19_900 },
  { id: uuid(304), hostId: uuid(204), slug: "demo-monsoon-doubles-ladder", title: "Monsoon Doubles Ladder", category: "sports", status: "draft", created: 20, on: null, long: 4, ticketTypeId: uuid(404), ticketTypeName: "Pair", pricePaise: 39_900 },
  { id: uuid(305), hostId: uuid(203), slug: "demo-lantern-makers-meetup", title: "Lantern Makers Meetup", category: "meetups", status: "published", created: 350, on: "now", long: 4, ticketTypeId: uuid(405), ticketTypeName: "Entry", pricePaise: 9_900 },
  { id: uuid(306), hostId: uuid(202), slug: "demo-marigold-late-show", title: "Marigold Late Show", category: "comedy", status: "published", created: 600, on: [-2, 20], long: 3, ticketTypeId: uuid(406), ticketTypeName: "Standard", pricePaise: 24_900 },
];
// When an event starts, in hours from `at` (null: a draft's).
const startsIn = (at: number, e: Pick<(typeof EVENTS)[number], "on">) => {
  if (e.on === null) return null;
  if (e.on === "now") return -1 - ((at + IST) % HOUR) / HOUR; // the top of India's hour before this one
  const today = Math.floor((at + IST) / (24 * HOUR)) * 24 * HOUR - IST; // India's midnight
  return (today + (e.on[0] * 24 + e.on[1]) * HOUR - at) / HOUR;
};
const startOf = (at: number, e: Pick<(typeof EVENTS)[number], "on">, plus = 0) => {
  const h = startsIn(at, e);
  return h === null ? null : new Date(at + (h + plus) * HOUR).toISOString();
};

// Newest first, each after its person signed up. Each paid or refunded one made a booking (a refunded one's is
// cancelled 2 hours later, and the refund settled an hour after that); a failed one none. `in`: how many on the
// booking were let in at the door.
const PAYMENTS = [
  { n: 1, userId: uuid(101), eventId: uuid(301), quantity: 2, status: "paid", hours: 6, in: 0 },
  { n: 7, userId: uuid(102), eventId: uuid(305), quantity: 2, status: "paid", hours: 20, in: 2 },
  { n: 2, userId: uuid(102), eventId: uuid(302), quantity: 1, status: "paid", hours: 26, in: 0 },
  { n: 8, userId: uuid(103), eventId: uuid(305), quantity: 1, status: "paid", hours: 44, in: 1 },
  { n: 3, userId: uuid(103), eventId: uuid(301), quantity: 1, status: "refunded", hours: 50, in: 0 },
  { n: 4, userId: uuid(101), eventId: uuid(303), quantity: 1, status: "paid", hours: 75, in: 0 },
  { n: 10, userId: uuid(101), eventId: uuid(306), quantity: 1, status: "paid", hours: 90, in: 1 },
  { n: 5, userId: uuid(106), eventId: uuid(302), quantity: 3, status: "paid", hours: 120, in: 0 },
  { n: 6, userId: uuid(105), eventId: uuid(303), quantity: 1, status: "failed", hours: 140, in: 0 },
  { n: 9, userId: uuid(106), eventId: uuid(306), quantity: 2, status: "paid", hours: 160, in: 2 },
] as const;

// The real row is the payments row as it is (paymentRow in payments/galaxy.ts), so it carries two fields PaymentRow doesn't.
type DemoPayment = PaymentRow & { claimId: string | null; slotBooked: boolean };
const paymentOf = (at: number, p: (typeof PAYMENTS)[number]): DemoPayment => {
  const u = PEOPLE.find((x) => x.id === p.userId)!;
  const e = EVENTS.find((x) => x.id === p.eventId)!;
  const h = HOSTS.find((x) => x.id === e.hostId)!;
  const price = e.pricePaise * p.quantity;
  const [buyerFeeBps, commissionBps] = h.plan === "5+0" ? [500, 0] : [300, 200];
  const amountPaise = price + Math.round((price * buyerFeeBps) / 10_000);
  const id = String(p.n).padStart(10, "0");
  const settled = p.status !== "failed";
  return {
    id: uuid(600 + p.n), kind: "ticket", status: p.status, userId: u.id, userName: u.name, hostId: h.id, hostName: h.name,
    eventId: e.id, eventTitle: e.title, ticketTypeId: e.ticketTypeId, claimId: null, quantity: p.quantity, unitPricePaise: e.pricePaise,
    plan: h.plan, buyerFeeBps, buyerFeePaise: amountPaise - price, commissionBps, commissionPaise: Math.round((price * commissionBps) / 10_000),
    feeIncluded: false, gstFeePaise: 0, gstCommissionPaise: 0, amountPaise, merchant: "orbit",
    razorpayOrderId: `order_Demo${id}`, razorpayPaymentId: `pay_Demo${id}`,
    razorpayFeePaise: settled ? Math.round(amountPaise * 0.02) : null, razorpayTaxPaise: settled ? Math.round(amountPaise * 0.0036) : null,
    bookingId: settled ? uuid(500 + p.n) : null, slotBooked: false,
    createdAt: ago(at, p.hours + 0.05), updatedAt: ago(at, p.status === "refunded" ? p.hours - 3 : p.hours),
  };
};
const later = (iso: string, hours: number) => new Date(Date.parse(iso) + hours * HOUR).toISOString();
const bookingOf = (p: DemoPayment): StaffBooking => {
  const e = EVENTS.find((x) => x.id === p.eventId)!;
  return {
    id: p.bookingId!, status: p.status === "refunded" ? "cancelled" : "confirmed", quantity: p.quantity, createdAt: later(p.createdAt, 0.05),
    cancelledAt: p.status === "refunded" ? later(p.createdAt, 2) : null,
    userId: p.userId, eventId: e.id, userName: p.userName, eventTitle: e.title, hostId: p.hostId, hostName: p.hostName,
    ticketTypeName: e.ticketTypeName, pricePaise: e.pricePaise, payment: { id: p.id, status: p.status, amountPaise: p.amountPaise, quantity: p.quantity },
  };
};
const payments = (at: number) => PAYMENTS.map((p) => paymentOf(at, p));

// GET /galaxy/people?q= (roles/routes.ts): no q, a page of everyone; else up to 20 by exact phone or email, or by name.
export function peopleSample(at: number, query: Query = {}) {
  const rows = PEOPLE.map(({ hours, ...p }) => ({ ...p, since: ago(at, hours) }));
  if (query.q === undefined) {
    const { page, limit, offset } = pageOf(query.page);
    return { people: rows.slice(offset, offset + limit), total: rows.length, page, pageSize: limit };
  }
  const q = query.q.trim();
  if (q.length < 3) return []; // the real one's 400
  const phone = phoneOf(q);
  return rows.filter((p) => (phone ? p.phone === phone : q.includes("@") ? p.email === q.toLowerCase() : has(p.name, q))).slice(0, 20);
}

// GET /galaxy/hosts?q= (hosts/routes.ts): no q, the newest 50; else up to 20 by exact slug or by name, by name.
export function hostsSample(_at: number, query: Query = {}) {
  const q = (query.q ?? "").trim();
  if (q.length === 1) return []; // the real one's 400
  const rows = q ? HOSTS.filter((h) => h.slug === q.toLowerCase() || has(h.name, q)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20) : HOSTS.slice(0, 50);
  return rows.map(({ id, slug, name, city, status, verified }) => ({ id, slug, name, city, status, verified }));
}

// GET /galaxy/bookings?person=&event= (payments/galaxy.ts): by exact phone or email or by name, and/or by event id,
// booking id or event title; newest 100.
export function bookingsSample(at: number, query: Query = {}): StaffBooking[] {
  const person = (query.person ?? "").trim(), event = (query.event ?? "").trim();
  if ((person && person.length < 3) || (event && event.length < 3)) return []; // the real one's 400
  const phone = person ? phoneOf(person) : null;
  const who = (userId: string) => {
    const u = PEOPLE.find((x) => x.id === userId)!;
    return !person || (phone ? u.phone === phone : person.includes("@") ? u.email === person.toLowerCase() : has(u.name, person));
  };
  return payments(at)
    .filter((p) => p.bookingId && who(p.userId) && (!event || (isUuid(event) ? p.eventId === event || p.bookingId === event : has(p.eventTitle!, event))))
    .map(bookingOf)
    .slice(0, 100);
}

// GET /galaxy/money/payments?status=&host=&event=&q=&page= (payments/galaxy.ts): `q` an exact Razorpay order
// or payment id, a payment or booking id, or (2+) any part of the event title or host name.
export function paymentsSample(at: number, query: Query = {}) {
  const { page, limit, offset } = pageOf(query.page);
  const { status, host, event } = query, q = query.q?.trim();
  const rows = payments(at).filter(
    (p) =>
      (!status || !(PAYMENT_STATUSES as readonly string[]).includes(status) || p.status === status) &&
      (!host || !isUuid(host) || p.hostId === host) &&
      (!event || !isUuid(event) || p.eventId === event) &&
      (!q || p.razorpayOrderId === q || p.razorpayPaymentId === q || p.id === q || p.bookingId === q || (q.length >= 2 && (has(p.eventTitle ?? "", q) || has(p.hostName, q)))),
  );
  return { payments: rows.slice(offset, offset + limit), total: rows.length, page, pageSize: limit } satisfies PaymentList;
}

// GET /galaxy/events?status=&host=&q=&page= (events/galaxy.ts): `q` (2+) any part of the title or an exact slug; newest
// first. `sold` is confirmed tickets: a paid payment's booking (a refunded one's is cancelled).
export function eventsSample(at: number, query: Query = {}) {
  const { page, limit, offset } = pageOf(query.page);
  const { status, host } = query, q = (query.q ?? "").trim();
  const refused = q.length === 1 || (!!status && !(EVENT_STATUSES as readonly string[]).includes(status)) || (!!host && !isUuid(host)); // the real one's 400
  const rows = refused
    ? []
    : EVENTS.filter(
          (e) =>
            (!status || e.status === status) &&
            (!host || e.hostId === host) &&
            (!q || has(e.title, q) || e.slug === q.toLowerCase()),
        )
          .sort((a, b) => a.created - b.created)
          .map((e) => {
            const h = HOSTS.find((x) => x.id === e.hostId)!;
            return {
              id: e.id, slug: e.slug, title: e.title, status: e.status, startsAt: startOf(at, e), city: h.city,
              createdAt: ago(at, e.created), host: { id: h.id, name: h.name },
              sold: PAYMENTS.filter((p) => p.eventId === e.id && p.status === "paid").reduce((n, p) => n + p.quantity, 0),
            };
          });
  return { events: rows.slice(offset, offset + limit), total: rows.length, page, pageSize: limit } satisfies StaffEvents;
}

// Help threads, newest first by their last message, each after its person signed up. Made-up words about tickets,
// refunds and hosting. A message is [hours ago, the staff member who wrote it or null for the person, its words]: an
// answered thread's last is staff's. 703 is Rohan's, before his suspension; 704 is Tara's, after her refund
// (payment 3) settled.
const SUPPORT: { id: string; userId: string; app: SupportApp; status: StaffSupportRow["status"]; messages: [hours: number, staff: string | null, body: string][] }[] = [
  { id: uuid(701), userId: uuid(101), app: "orbit", status: "open", messages: [[2, null, "The QR on my ticket won't open in the app. Can you send it again?"]] },
  { id: uuid(702), userId: uuid(106), app: "station", status: "open", messages: [[5, null, "Can I hold a court every Sunday morning for a regular game?"]] },
  {
    id: uuid(703), userId: uuid(104), app: "launch", status: "answered",
    messages: [
      [40, null, "How do I add a second ticket type before I publish my event?"],
      [37, uuid(111), "Open the event, then Tickets, then Add a type. Both show on the page once you publish."],
    ],
  },
  {
    id: uuid(704), userId: uuid(103), app: "orbit", status: "closed",
    messages: [
      [44, null, "My refund for Lantern Jam Night hasn't reached my account yet."],
      [42, uuid(111), "It left us yesterday. Banks take 5 to 7 working days to show it."],
      [40, null, "Got it, thank you."],
    ],
  },
];
const PREVIEW = 140; // support.ts cuts the last message to this
// As maskContact (roles/access.ts) masks a contact; not imported: access.ts imports this file, and this file imports
// nothing that reaches roles/ (saleMoney is in the leaf payments/sale.ts for that).
const mask = (c: string) => (c.startsWith("+") ? `+91 ••••••${c.slice(-4)}` : c.includes("@") ? `${c[0]}•••@${c.split("@")[1]}` : c);

const supportRow = (at: number, t: (typeof SUPPORT)[number]): StaffSupportRow => {
  const u = PEOPLE.find((x) => x.id === t.userId)!;
  const [hours, , body] = t.messages.at(-1)!;
  const person = { id: u.id, name: u.name, phone: u.phone && mask(u.phone), email: u.email && mask(u.email) };
  return { id: t.id, app: t.app, status: t.status, updatedAt: ago(at, hours), preview: body.slice(0, PREVIEW), person };
};

// GET /galaxy/support?status=&q= (support.ts): no q, up to 200 in one status (open unless given); with q (3+), up to 20
// of the people found by exact phone or email or by name, in every status unless one is given. Contacts masked.
export function supportSample(at: number, query: Query = {}): StaffSupportList {
  const { status } = query, q = query.q?.trim();
  const cap = q === undefined ? 200 : 20;
  if ((status !== undefined && !(SUPPORT_STATUSES as readonly string[]).includes(status)) || (q !== undefined && q.length < 3)) return { threads: [], total: 0, page: 1, pageSize: cap }; // the real one's 400
  const phone = q ? phoneOf(q) : null;
  const threads: StaffSupportRow[] = SUPPORT.flatMap((t) => {
    const u = PEOPLE.find((x) => x.id === t.userId)!;
    const found = q === undefined ? t.status === (status ?? "open") : (!status || t.status === status) && (phone ? u.phone === phone : q.includes("@") ? u.email === q.toLowerCase() : has(u.name, q));
    if (!found) return [];
    return [supportRow(at, t)];
  });
  return { threads: threads.slice(0, cap), total: threads.length, page: 1, pageSize: cap };
}

// ---------- Every other HQ page: the same cast, from each page's list to its detail ----------
// A detail route answers the row its list shows for that id, and for any other id the first one, never a 404. Lists
// filter by status and page as their routes do; with so few rows, page 2 on is empty.

const personOf = (id: string) => PEOPLE.find((x) => x.id === id)!;
const hostOf = (id: string) => HOSTS.find((x) => x.id === id)!;
const eventOf = (id: string) => EVENTS.find((x) => x.id === id)!;
const pick = <T extends { id: string }>(rows: readonly T[], id?: string) => rows.find((r) => r.id === id) ?? rows[0]!;
const paged = <T>(rows: T[], query: Query) => {
  const { page, limit, offset } = pageOf(query.page);
  return { rows: rows.slice(offset, offset + limit), total: rows.length, page, pageSize: limit };
};
const first = (name: string | null) => name?.split(" ")[0] ?? null;
const fromNow = (at: number, hours: number) => new Date(at + hours * HOUR).toISOString(); // `hours` from now
// Exact shares of a total, the last taking what rounding left.
const split = (total: number, shares: [string, number][]) => {
  let left = total;
  return shares.map(([name, share], i) => {
    const count = i === shares.length - 1 ? left : Math.round(total * share);
    left -= count;
    return { name, count };
  });
};

// ---------- Staff: three made-up staff members and the six starter roles ----------

const ROLE_NAMES: Record<StaffFeature, string> = { people: "People", hosts: "Hosts and events", queues: "Queues", money: "Money", platform: "Platform", staff: "Staff" };
const ROLES = STAFF_FEATURES.map((f, i) => ({ id: uuid(121 + i), name: ROLE_NAMES[f], permissions: [...FEATURE_PAGES[f]] }));
const role = (f: StaffFeature) => ROLES[STAFF_FEATURES.indexOf(f)]!;
// Newest first. Leela's waits for a second holder of Staff to confirm it.
const GRANTS = [
  { id: uuid(131), userId: uuid(113), role: role("hosts"), addedBy: uuid(111), hours: 20, starts: null },
  { id: uuid(132), userId: uuid(112), role: role("money"), addedBy: uuid(111), hours: 3_100, starts: 3_090 },
  { id: uuid(133), userId: uuid(111), role: role("queues"), addedBy: uuid(112), hours: 2_900, starts: 2_890 },
  { id: uuid(134), userId: uuid(111), role: role("people"), addedBy: uuid(112), hours: 2_900, starts: 2_890 },
  { id: uuid(135), userId: uuid(111), role: role("staff"), addedBy: uuid(112), hours: 2_900, starts: 2_890 },
];
const STAFF = [uuid(111), uuid(112), uuid(113)].map((id) => ({ id, name: personOf(id).name }));
const pagesOf = (userId: string) => ROLE_PAGES.filter((p) => GRANTS.some((g) => g.userId === userId && g.starts !== null && g.role.permissions.includes(p)));

// GET /galaxy/staff (roles/routes.ts): every open grant.
export function staffSample(at: number): StaffGrant[] {
  return GRANTS.map((g) => ({
    id: g.id, userId: g.userId, name: personOf(g.userId).name, role: g.role, addedBy: g.addedBy,
    status: g.starts === null ? "waitingConfirm" : "active", startsAt: g.starts === null ? null : ago(at, g.starts),
  }));
}

// GET /galaxy/staff/roles: each role and how many hold it, A to Z.
export function staffRolesSample() {
  return ROLES.map((r) => ({ ...r, holders: GRANTS.filter((g) => g.role.id === r.id).length })).sort((a, b) => a.name.localeCompare(b.name));
}

// GET /galaxy/staff/invites: newest first; a contact in full only while its invite is open. Leela's is signed and waits
// on her grant.
export function staffInvitesSample(at: number): StaffInvite[] {
  const nisha = { id: uuid(111), name: personOf(uuid(111)).name };
  const expires = (hours: number) => ago(at, hours - 14 * 24);
  return [
    { id: uuid(141), contact: "kiran.sky@example.com", state: "invited", roles: [{ id: role("queues").id, name: role("queues").name }], papers: 1, signed: 0, invitedBy: nisha, invitedAt: ago(at, 6), expiresAt: expires(6), user: null },
    { id: uuid(142), contact: mask("+910000000113"), state: "waiting", roles: [{ id: role("hosts").id, name: role("hosts").name }], papers: 1, signed: 1, invitedBy: nisha, invitedAt: ago(at, 30), expiresAt: expires(30), user: { id: uuid(113), name: personOf(uuid(113)).name } },
  ];
}

// ---------- People ----------

const SEATS = [
  ...HOSTS.map((h, i) => ({ id: uuid(1201 + i), userId: h.owner, hostId: h.id, role: "admin" as const, eventId: null, hours: h.created })),
  { id: uuid(1205), userId: uuid(101), hostId: uuid(203), role: "lead" as const, eventId: uuid(301), hours: 200 },
].sort((a, b) => a.hours - b.hours);

// GET /galaxy/people/:id: a person's page, as a holder of Users and Staff sees it. Rohan is suspended and barred from
// rooms; 107 and 108 run the hosts.
export function personSample(at: number, _q: Query = {}, p: Query = {}): GalaxyPersonFile {
  const u = pick(PEOPLE, p.id);
  const i = PEOPLE.indexOf(u);
  const rohan = u.id === uuid(104);
  return {
    id: u.id, name: u.name, phone: u.phone, email: u.email, suspended: u.suspended, since: ago(at, u.hours),
    phoneVerified: !!u.phone, emailVerified: !!u.email, dob: `${1988 + (i % 12)}-0${1 + (i % 9)}-1${i % 10}`, gender: ["Woman", "Man", null][i % 3]!,
    suspendedUntil: rohan ? fromNow(at, 120) : null, suspensionReason: rohan ? "Repeated fake bookings" : null, deletionDue: null,
    roomBarredAt: rohan ? ago(at, 25) : null, waitlistedAt: u.id === uuid(101) ? ago(at, 400) : null, review: false, owner: false,
    staff: pagesOf(u.id),
    hosts: SEATS.filter((s) => s.userId === u.id && !s.eventId).map((s) => ({ ...pickHost(s.hostId), owner: true })),
    devices: rohan ? [] : [{ name: i % 2 ? "Pixel 8" : "iPhone 15", client: "app", since: ago(at, u.hours), lastActive: ago(at, 1 + i) }],
    history: rohan ? [{ action: "people.suspend", by: personOf(uuid(111)).name, reason: "Repeated fake bookings", at: ago(at, 25) }] : [],
  };
}
const pickHost = (id: string) => {
  const h = hostOf(id);
  return { id: h.id, slug: h.slug, name: h.name, status: h.status };
};

// ---------- Support, Reports, Rooms ----------

// GET /galaxy/support/:id: the thread with its messages, oldest first.
export function supportThreadSample(at: number, _q: Query = {}, p: Query = {}): StaffSupportThread {
  const t = pick(SUPPORT, p.id);
  return {
    ...supportRow(at, t), createdAt: ago(at, t.messages[0]![0]),
    messages: t.messages.map(([hours, staff, body], i) => ({ id: uuid(2_100 + 10 * SUPPORT.indexOf(t) + i), from: staff ? "staff" : "person", name: staff && first(personOf(staff).name), body, at: ago(at, hours) })),
  };
}

const ROOM = eventOf(uuid(305));
// Room 305's cards: both guests let in at its door.
const MEMBERS = [
  { id: uuid(2201), userId: uuid(102), line: "Building a tiny synth from scrap", reach: [{ label: "Instagram", value: "https://example.com/kabir-monsoon" }], hours: 0.5 },
  { id: uuid(2202), userId: uuid(103), line: "Here for the lantern workshop", reach: [{ label: "Phone", value: "+91 00000 00103" }], hours: 0.4 },
];
// Newest first. 902 is about a person in room 305.
const REPORTS = [
  { id: uuid(902), userId: uuid(103), status: "open", reason: "spam", note: "Keeps asking everyone to join a paid group.", hours: 0.3, on: { person: MEMBERS[0]! } },
  { id: uuid(901), userId: uuid(105), status: "open", reason: "misleading", note: "The line-up on the page doesn't match the poster.", hours: 10, on: { event: uuid(302) } },
  { id: uuid(903), userId: uuid(106), status: "resolved", reason: "other", note: null, hours: 120, on: { host: uuid(201) } },
] as const;
const reportRow = (at: number, r: (typeof REPORTS)[number]): StaffReport => {
  const u = personOf(r.userId);
  const subject: ReportSubject =
    "person" in r.on
      ? { kind: "person", id: ROOM.id, slug: ROOM.slug, name: ROOM.title, person: { userId: r.on.person.userId, name: personOf(r.on.person.userId).name, memberId: r.on.person.id, line: r.on.person.line } }
      : "event" in r.on
        ? { kind: "event", id: r.on.event, slug: eventOf(r.on.event).slug, name: eventOf(r.on.event).title }
        : { kind: "host", id: r.on.host, slug: hostOf(r.on.host).slug, name: hostOf(r.on.host).name };
  return {
    id: r.id, status: r.status, reason: r.reason, note: r.note, createdAt: ago(at, r.hours), subject,
    reporter: { id: u.id, name: u.name, phone: u.phone && mask(u.phone), email: u.email && mask(u.email) },
    openOnSubject: r.status === "open" ? 1 : 0,
  };
};

// GET /galaxy/reports?status= (reports.ts): one status, open unless given, newest first.
export function reportsSample(at: number, query: Query = {}): StaffReportList {
  const status = query.status ?? "open";
  const reports = REPORTS.filter((r) => r.status === status).map((r) => reportRow(at, r));
  return { reports, total: reports.length, page: 1, pageSize: 200 };
}
// GET /galaxy/reports/:id: with what staff decided.
export function reportSample(at: number, _q: Query = {}, p: Query = {}): StaffReportDetail {
  const r = pick(REPORTS, p.id);
  const decided = r.status !== "open";
  return {
    ...reportRow(at, r),
    staffNote: decided ? "Spoke to the organiser: the route is marked now." : null,
    decidedBy: decided ? { id: uuid(111), name: personOf(uuid(111)).name } : null, decidedAt: decided ? ago(at, r.hours - 20) : null,
  };
}

const roomRow = (at: number): StaffRoomRow => ({
  eventId: ROOM.id, slug: ROOM.slug, title: ROOM.title, hostName: hostOf(ROOM.hostId).name, status: ROOM.status,
  startsAt: startOf(at, ROOM), closesAt: startOf(at, ROOM, ROOM.long + ROOM_OPEN_DAYS * 24), members: MEMBERS.length, removed: 0,
});
// GET /galaxy/rooms (rooms.ts), GET /galaxy/rooms/:eventId: the one meetup with its room on.
export const roomsSample = (at: number): StaffRooms => ({ rooms: [roomRow(at)], total: 1, page: 1, pageSize: 200 });
export function roomSample(at: number): StaffRoom {
  return {
    room: roomRow(at),
    members: MEMBERS.map((m) => ({
      id: m.id, userId: m.userId, name: personOf(m.userId).name, line: m.line, reach: m.reach, joinedAt: ago(at, m.hours),
      leftAt: null, removedAt: null, removedBy: null, barred: false, letIn: true,
    })),
  };
}

// ---------- Hosts: requests, hosts, teams ----------

const REQUESTS: (Omit<EventRequest, "createdAt" | "updatedAt" | "decidedAt"> & { userId: string; hours: number; decided: number | null; by: string | null })[] = [
  {
    id: uuid(1001), status: "open", note: null, userId: uuid(105), hostId: null, eventId: null, hours: 30, decided: null, by: null,
    host: { name: "Clay Table Studio", kind: "workshop-studio", city: "Hyderabad", about: "Small pottery classes, eight at a table." },
    event: { title: "Clay and Chai", category: "workshops", startsAt: "", venue: "Road No. 10, Banjara Hills", paid: true, expectedSize: 16 },
  },
  {
    id: uuid(1002), status: "changes", note: "Add the café's name, so people can find it.", userId: uuid(106), hostId: null, eventId: null, hours: 70, decided: 50, by: uuid(113),
    host: { name: "Saffron Quiz Nights", kind: "cafe-meetup", city: "Pune", about: null },
    event: { title: "Quiz Night", category: "events", startsAt: "", venue: null, paid: false, expectedSize: 40 },
  },
  {
    id: uuid(1003), status: "approved", note: null, userId: uuid(107), hostId: uuid(203), eventId: uuid(301), hours: 1_950, decided: 1_920, by: uuid(111),
    host: { name: "Lantern Jam Club", kind: "jam-circle", city: "Hyderabad", about: "Open jams for anyone with an instrument." },
    event: { title: "Lantern Jam Night", category: "jams", startsAt: "", venue: "Lantern Studio", paid: true, expectedSize: 60 },
  },
];
// Each request's event: a fortnight or so out, at 5 PM and 7:30 PM; the approved one as its event now stands.
const asked = (at: number, r: (typeof REQUESTS)[number]) =>
  r.eventId ? startOf(at, eventOf(r.eventId))! : startOf(at, { on: r.id === uuid(1001) ? [16, 17] : [14, 19.5] })!;
const requestOf = (at: number, r: (typeof REQUESTS)[number]): StaffEventRequest => {
  const { userId, hours, decided, by, ...rest } = r;
  const u = personOf(userId);
  return {
    ...rest, kind: "host", event: rest.event && { ...rest.event, startsAt: asked(at, r) }, createdAt: ago(at, hours), updatedAt: ago(at, decided ?? hours), decidedAt: decided === null ? null : ago(at, decided),
    user: { id: u.id, name: u.name, phone: u.phone && mask(u.phone), email: u.email && mask(u.email) }, decidedBy: by,
  };
};
// The one ask to be verified, open: Marigold Comedy House's.
const verifySample = (at: number): StaffVerifyRequest => {
  const h = hostSample(at, {}, { id: uuid(202) });
  const { id, name, phone, email } = h.owner;
  return {
    id: uuid(1004), kind: "verify", status: "open", note: null, link: "https://marigoldcomedy.example.com", askedName: h.name,
    host: {
      id: h.id, slug: h.slug, name: h.name, kind: "comedy-group", city: h.city, about: h.about, logo: h.logo, website: h.website,
      status: h.status, visibility: h.visibility, verified: false, followers: h.followers,
    },
    user: { id, name, phone, email }, createdAt: ago(at, 20), updatedAt: ago(at, 20), decidedAt: null, decidedBy: null,
  };
};
// GET /galaxy/event-requests?kind=&status=&page= (hosts/requests.ts): one kind and status, open requests to host unless
// given, oldest first.
export function requestsSample(at: number, query: Query = {}) {
  const status = query.status ?? "open";
  if (query.kind === "verify") {
    const { rows, ...page } = paged(status === "open" ? [verifySample(at)] : [], query);
    return { requests: rows, ...page };
  }
  const { rows, ...page } = paged(REQUESTS.filter((r) => r.status === status && query.kind !== "owner").sort((a, b) => b.hours - a.hours), query);
  return { requests: rows.map((r) => requestOf(at, r)), ...page };
}
export const requestSample = (at: number, _q: Query = {}, p: Query = {}): StaffRequest => (p.id === uuid(1004) ? verifySample(at) : requestOf(at, pick(REQUESTS, p.id)));

const FOLLOWERS: Record<string, number> = { [uuid(201)]: 140, [uuid(202)]: 820, [uuid(203)]: 1_310, [uuid(204)]: 460 };
const ABOUT: Record<string, string> = {
  [uuid(201)]: "Sunrise runs on the beach, every pace welcome.",
  [uuid(202)]: "Stand-up and open mics, four nights a week.",
  [uuid(203)]: "Open jams for anyone with an instrument.",
  [uuid(204)]: "Two floodlit courts for doubles and ladders.",
};
// The owner's signatures on Orbit's host agreement (DOCS): Arjun hasn't signed for his comedy house yet.
const AGREEMENTS = [
  { id: uuid(1511), hostId: uuid(203), hours: 1_890 },
  { id: uuid(1512), hostId: uuid(201), hours: 1_490 },
  { id: uuid(1513), hostId: uuid(204), hours: 2_290 },
  { id: uuid(1514), hostId: uuid(202), hours: null },
];
// GET /galaxy/hosts/:id (hosts/routes.ts): the staff page, the owner's contacts masked.
export function hostSample(at: number, _q: Query = {}, p: Query = {}): GalaxyHostFile {
  const h = pick(HOSTS, p.id);
  const o = personOf(h.owner);
  const signed = AGREEMENTS.find((a) => a.hostId === h.id)!;
  return {
    id: h.id, slug: h.slug, name: h.name, kind: h.kind, city: h.city, about: ABOUT[h.id]!, website: null, logo: null, banner: null,
    status: h.status, visibility: "public", suspendReason: null,
    verified: h.verified ? { at: ago(at, h.created - 48), by: uuid(111) } : null,
    parent: null, clubs: [], followers: FOLLOWERS[h.id]!,
    team: [{ userId: o.id, name: o.name, role: "admin", owner: true }],
    owner: { id: o.id, name: o.name, phone: o.phone && mask(o.phone), email: o.email && mask(o.email), suspended: false, since: ago(at, o.hours) },
    agreement: { current: signed.hours !== null, signed: signed.hours === null ? null : { id: signed.id, version: 1, at: ago(at, signed.hours) } },
  };
}

// GET /galaxy/teams?page= (hosts/routes.ts): every started seat, newest first.
export function teamsSample(at: number, query: Query = {}): GalaxySeats {
  const { rows, ...page } = paged(SEATS, query);
  return {
    seats: rows.map((s) => {
      const h = hostOf(s.hostId);
      const e = s.eventId ? eventOf(s.eventId) : null;
      return { id: s.id, userId: s.userId, name: personOf(s.userId).name, role: s.role, since: ago(at, s.hours), hostId: h.id, host: h.name, status: h.status, owner: h.owner === s.userId, event: e && { id: e.id, title: e.title } };
    }),
    ...page,
  };
}

// ---------- Events: the page, its line-up, the people picker ----------

const PLACES: Record<string, { venue: string; address: string; area: string; city: string }> = {
  [uuid(201)]: { venue: "Elliot's Beach", address: "Elliot's Beach Road", area: "Besant Nagar", city: "Chennai" },
  [uuid(202)]: { venue: "Marigold Hall", address: "12th Main Road", area: "Indiranagar", city: "Bengaluru" },
  [uuid(203)]: { venue: "Lantern Studio", address: "Road No. 36", area: "Jubilee Hills", city: "Hyderabad" },
  [uuid(204)]: { venue: "Monsoon Courts", address: "Baner Road", area: "Baner", city: "Pune" },
};
const DETAILS: Record<string, EventDetails> = {
  comedy: { language: "Hindi and English", seating: "First come, first seated" },
  jams: { style: "Acoustic covers and originals", bring: "Your instrument", onSite: "A cajon and two amps" },
};
// Confirmed tickets: the paid payments' bookings.
const soldOf = (eventId: string) => PAYMENTS.filter((p) => p.eventId === eventId && p.status === "paid").reduce((n, p) => n + p.quantity, 0);

// GET /galaxy/events/:id (events/galaxy.ts): the event as its team reads it (no online link), its ticket type and bookings.
export function eventSample(at: number, _q: Query = {}, p: Query = {}): StaffEvent {
  const e = pick(EVENTS, p.id);
  const h = hostOf(e.hostId);
  const published = e.status === "published" ? ago(at, e.created - 2) : null;
  return {
    event: {
      id: e.id, hostId: h.id, slug: e.slug, status: e.status, visibility: "public", title: e.title, category: e.category,
      startsAt: startOf(at, e), endsAt: startOf(at, e, e.long), movedFrom: null, timezone: "Asia/Kolkata",
      place: { ...PLACES[h.id]!, lat: null, lng: null, placeId: null }, online: false,
      about: `${e.title}, by ${h.name}. ${ABOUT[h.id]}`, agenda: [], faq: [{ q: "Is there parking?", a: "A little, on the street. Come early." }], terms: ["No refunds after the doors open."], vibes: [],
      details: DETAILS[e.category] ?? {}, inRoom: e.category === "meetups", minAge: e.category === "comedy" ? 18 : null, languages: e.category === "comedy" ? ["hindi", "english"] : [],
      poster: null, wide: null, wideEdge: null, tone: null, publishedAt: published, cancelledAt: null, cancelReason: null, saved: null, venueAsk: null, series: null,
      createdAt: ago(at, e.created), updatedAt: published ?? ago(at, e.created),
    },
    host: { id: h.id, name: h.name, slug: h.slug },
    tickets: [{ id: e.ticketTypeId, name: e.ticketTypeName, pricePaise: e.pricePaise, quantity: 100, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, team: false, sortOrder: 0, sold: soldOf(e.id) }],
    bookings: PAYMENTS.filter((x) => x.eventId === e.id && x.status !== "failed").length,
  };
}

// Line-up people (Orbit's own records of performers), A to Z, and who's on which event.
const PERSONS = [
  { id: uuid(2502), name: "Omar Quill", headline: "Host and MC", bio: null, links: [], hours: 900 },
  { id: uuid(2501), name: "Rhea Lark", headline: "Stand-up comic", bio: "Ten years of crowd work in three languages.", links: [{ label: "Instagram", url: "https://example.com/rhea-lark" }], hours: 1_000 },
  { id: uuid(2503), name: "Zoya Strum", headline: "Guitarist", bio: "Leads the jam on Thursdays.", links: [], hours: 800 },
];
const LINEUP: Record<string, [person: string, role: string][]> = {
  [uuid(302)]: [[uuid(2501), "Headliner"], [uuid(2502), "Host"]],
  [uuid(306)]: [[uuid(2501), "Headliner"]],
  [uuid(301)]: [[uuid(2503), "Lead guitar"]],
};
const staffPerson = (at: number, x: (typeof PERSONS)[number]): StaffPerson => {
  const { hours, ...rest } = x;
  return { ...rest, clip: null, createdAt: ago(at, hours), updatedAt: ago(at, hours - 100) };
};
// GET /galaxy/persons?q= (people.ts): by name, A to Z.
export function personsSample(at: number, query: Query = {}) {
  const q = (query.q ?? "").trim();
  return { persons: PERSONS.filter((x) => !q || has(x.name, q)).map((x) => staffPerson(at, x)) };
}
// GET /galaxy/events/:id/lineup: its people, in order; no fest items or acts.
export function lineupSample(at: number, _q: Query = {}, p: Query = {}): StaffLineup {
  const e = pick(EVENTS, p.id);
  return { people: (LINEUP[e.id] ?? []).map(([id, role]) => ({ ...staffPerson(at, PERSONS.find((x) => x.id === id)!), role })), festItems: [], acts: [] };
}

// ---------- Check-in and slots ----------

// Events whose door is open or that ended in the last 7 days, latest start first: 305 (on now) and 306.
const doors = (at: number) =>
  EVENTS.filter((e) => e.on !== null && startsIn(at, e)! <= 24 && startsIn(at, e)! + e.long >= -7 * 24).sort((a, b) => startsIn(at, b)! - startsIn(at, a)!);
const doorOf = (at: number, e: (typeof EVENTS)[number]): CheckInEvent => {
  const paid = PAYMENTS.filter((p) => p.eventId === e.id && p.status === "paid");
  return {
    id: e.id, title: e.title, hostId: e.hostId, hostName: hostOf(e.hostId).name, startsAt: startOf(at, e)!, endsAt: startOf(at, e, e.long)!,
    booked: paid.reduce((n, p) => n + p.quantity, 0), in: paid.reduce((n, p) => n + p.in, 0),
  };
};
// GET /galaxy/check-in?page= (checkin.ts).
export function checkInSample(at: number, query: Query = {}): CheckInEvents {
  const { rows, ...page } = paged(doors(at), query);
  return { events: rows.map((e) => doorOf(at, e)), ...page };
}
// GET /galaxy/check-in/:eventId: who's in, latest first, let in by the host's owner at its door.
export function checkInEventSample(at: number, _q: Query = {}, p: Query = {}): CheckInEventPage {
  const e = pick(doors(at), p.eventId);
  const by = personOf(hostOf(e.hostId).owner).name;
  const guests = PAYMENTS.filter((x) => x.eventId === e.id && x.status === "paid" && x.in > 0).map((x, i) => ({
    id: uuid(500 + x.n), name: personOf(x.userId).name, quantity: x.quantity, admitted: x.in, checkedInAt: startOf(at, e, 0.2 + 0.2 * i)!, by,
  }));
  return { event: doorOf(at, e), guests: guests.reverse() };
}

const COURT = (n: number) => `Court ${n}`;
// GET /galaxy/slot-holds (slots/galaxy.ts): live holds at Monsoon Courts, soonest to end first, and a week of alerts.
export function slotHoldsSample(at: number): StaffSlotHolds {
  const h = hostOf(uuid(204));
  const hold = (id: number, n: number, who: string, start: number, count: number, minutes: number) => ({
    id: uuid(id), hostId: h.id, venue: h.name, station: COURT(n), person: personOf(who).name, start: fromNow(at, start), count,
    holdEndsAt: new Date(at + minutes * 60_000).toISOString(), minutesLeft: minutes,
  });
  const alert = (id: number, n: number, who: string, start: number, count: number, made: number, sent: number | null) => ({
    id: uuid(id), venue: h.name, station: COURT(n), person: personOf(who).name, start: fromNow(at, start), count, createdAt: ago(at, made),
    sentAt: sent === null ? null : ago(at, sent), state: sent !== null ? ("sent" as const) : start > 0 ? ("waiting" as const) : ("expired" as const),
  });
  return {
    holds: [hold(2301, 1, uuid(106), 3, 1, 6), hold(2302, 2, uuid(102), 26, 2, 9)],
    alerts: [alert(2311, 1, uuid(101), 50, 1, 4, null), alert(2312, 2, uuid(105), 5, 1, 30, 2), alert(2313, 1, uuid(103), -20, 1, 60, null)],
  };
}

// GET /galaxy/venues: every Venue host, its venue and its stations.
export function venuesSample(at: number): StaffVenues {
  return {
    venues: HOSTS.filter((h) => h.kind === "venue").map((h) => ({
      host: { id: h.id, name: h.name, city: h.city, status: h.status, createdAt: ago(at, h.created) },
      venue: { area: PLACES[h.id]!.area, address: `Plot 12, ${PLACES[h.id]!.address}, ${h.city}`, deskPhone: "+910000000204" },
      stations: [1, 2].map((n) => ({ id: uuid(2400 + n), name: COURT(n), unit: "court", tile: "sports" as const, count: 1, pricePaise: 80_000, archived: false })),
    })),
  };
}

// ---------- Money: refunds, refund asks, payouts, accounts, fees, webhooks ----------

// Refunds, newest first: Tara's ticket (payment 3, her ask approved: what she paid less the buyer fee, as
// refund-requests.ts's backOf, so `amountPaise` null), one seat of Dev's that keeps failing, and part of Meera's for a
// late start, on its way.
const REFUNDS = [
  { id: uuid(803), n: 10, amountPaise: 10_000, reason: "The show started 40 minutes late", kind: "staff", status: "sent", attempts: 1, by: uuid(112), hours: 12, updated: 12 },
  { id: uuid(801), n: 3, amountPaise: null, reason: "Can't make it any more", kind: "request", status: "processed", attempts: 1, by: null, hours: 48, updated: 47 },
  { id: uuid(802), n: 5, amountPaise: 29_900, reason: "One friend can't come", kind: "staff", status: "failed", attempts: 3, by: uuid(112), hours: 100, updated: 97 },
] as const;
const refundOf = (at: number, r: (typeof REFUNDS)[number]): RefundRow => {
  const p = paymentOf(at, PAYMENTS.find((x) => x.n === r.n)!);
  return {
    id: r.id, paymentId: p.id, razorpayPaymentId: p.razorpayPaymentId, amountPaise: r.amountPaise ?? p.amountPaise - p.buyerFeePaise, reason: r.reason, kind: r.kind, status: r.status,
    razorpayRefundId: r.status === "failed" ? null : `rfnd_Demo${String(r.n).padStart(8, "0")}`, attempts: r.attempts,
    nextAttemptAt: null, byName: r.by && personOf(r.by).name, createdAt: ago(at, r.hours), updatedAt: ago(at, r.updated),
  };
};

// GET /galaxy/money/payments/:id (payments/galaxy.ts, PR #404 N8): one payment, its refunds and what can still go back.
export function paymentSample(at: number, _q: Query = {}, p: Query = {}): PaymentDetail {
  const all = payments(at);
  const { claimId: _, slotBooked: __, ...payment } = pick(all, p.id);
  const refunds = REFUNDS.filter((r) => uuid(600 + r.n) === payment.id).map((r) => refundOf(at, r));
  return { payment, refunds, refundablePaise: payment.status === "paid" ? payment.amountPaise - refunds.reduce((n, r) => n + r.amountPaise, 0) : 0 };
}

// GET /galaxy/money/refunds: on their way, and failed.
export function refundsSample(at: number): RefundQueue {
  const rows = REFUNDS.map((r) => refundOf(at, r));
  return { open: rows.filter((r) => r.status === "requested" || r.status === "sent"), failed: rows.filter((r) => r.status === "failed") };
}

// GET /galaxy/money/disputes?state=&page= (payments/disputes.ts): one to answer in two days, and one Orbit won. Each is on
// a paid payment above, by its number.
const DISPUTES = [
  { n: 2, id: "disp_Demo0000000002", state: "toAnswer", status: "open", code: "chargeback", text: "The buyer says the event didn't happen", hours: 5, by: 48 },
  { n: 5, id: "disp_Demo0000000005", state: "won", status: "won", code: "chargeback", text: "The buyer doesn't recognise the payment", hours: 90, by: -20 },
] as const;
const disputeOf = (at: number, d: (typeof DISPUTES)[number]): DisputeRow => {
  const p = paymentOf(at, PAYMENTS.find((x) => x.n === d.n)!);
  return {
    id: d.id, state: d.state, status: d.status, phase: "chargeback", reasonCode: d.code, reasonText: d.text, amountPaise: p.amountPaise, deductedPaise: 0,
    respondBy: fromNow(at, d.by), submittedAt: d.state === "won" ? ago(at, 70) : null, closedAt: d.state === "won" ? ago(at, 12) : null, createdAt: ago(at, d.hours),
    razorpayPaymentId: p.razorpayPaymentId!, paymentId: p.id, userName: p.userName, hostId: p.hostId, hostName: p.hostName, eventId: p.eventId, eventTitle: p.eventTitle,
  };
};
export function disputesSample(at: number, query: Query = {}): DisputeList {
  const { page, limit, offset } = pageOf(query.page);
  const state = DISPUTE_STATES.find((s) => s === query.state);
  const rows = DISPUTES.filter((d) => !state || d.state === state).map((d) => disputeOf(at, d));
  return { disputes: rows.slice(offset, offset + limit), total: rows.length, page, pageSize: limit };
}
export const disputeSample = (at: number, _q: Query = {}, p: Query = {}): DisputeDetail => ({
  ...disputeOf(at, pick(DISPUTES, p.id)), parentId: null, fee: null, syncedAt: ago(at, 0),
});

// GET /galaxy/money/refund-requests (payments/refund-requests.ts): Orbit's to answer. Meera asked an hour after paying
// (payment 4); the host's 3 days ran out 2 hours ago, well before the run's day-before cut-off.
export function refundAsksSample(at: number): RefundAsk[] {
  const x = PAYMENTS.find((p) => p.n === 4)!;
  const p = paymentOf(at, x);
  const e = eventOf(x.eventId);
  const price = p.unitPricePaise * p.quantity;
  return [{
    id: uuid(851), bookingId: p.bookingId!, eventId: e.id, eventTitle: e.title, startsAt: startOf(at, e)!, hostId: p.hostId, hostName: p.hostName,
    buyerName: p.userName, ticketTypeName: e.ticketTypeName, quantity: p.quantity, paidPaise: p.amountPaise, amountPaise: price, earningsPaise: price - p.commissionPaise,
    buyerFeePaise: p.buyerFeePaise, refundedBeforePaise: 0, reason: "I hurt my ankle and can't run.", status: "open", decides: "orbit", hostUntil: ago(at, 2),
    answer: null, decidedAs: null, decidedAt: null, createdAt: ago(at, 74),
  }];
}

// Each event's money, sale by sale with payments/sale.ts's saleMoney (as payments/galaxy.ts's earningsOf) over every refund of the sale (refundsOf counts
// a failed one too); the Late Show's host asked for all of it.
const earningsOf = (at: number) =>
  EVENTS.flatMap((e) => {
    const sold = payments(at).filter((p) => p.eventId === e.id && p.bookingId);
    if (!sold.length) return [];
    const h = hostOf(e.hostId);
    const row = { eventId: e.id, eventTitle: e.title, hostId: h.id, hostName: h.name, salesPaise: 0, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, earningsPaise: 0, paidOutPaise: 0, requestedPaise: 0, availablePaise: 0 };
    for (const p of sold) {
      const mine = REFUNDS.filter((r) => uuid(600 + r.n) === p.id).map((r) => refundOf(at, r));
      const m = saleMoney(p, mine.length ? { n: total(mine.map((r) => r.amountPaise)), cancel: mine.some((r) => r.kind === "request") } : undefined);
      row.salesPaise += m.price;
      row.commissionPaise += m.commission;
      row.includedPaise += m.included;
      row.refundedPaise += m.undone;
      row.earningsPaise += m.earnings;
    }
    row.requestedPaise = e.id === uuid(306) ? row.earningsPaise : 0;
    row.availablePaise = row.earningsPaise - row.paidOutPaise - row.requestedPaise;
    return [row];
  });

// GET /galaxy/money/payouts: the Late Show's ask, waiting, and Monsoon Courts' slot money paid last week.
export function payoutsSample(at: number): Payouts {
  const earnings = earningsOf(at);
  const late = earnings.find((e) => e.eventId === uuid(306))!;
  const courts = hostOf(uuid(204));
  const arjun = personOf(uuid(108)).name;
  return {
    payouts: [
      { id: uuid(1401), hostId: late.hostId, hostName: late.hostName, eventId: late.eventId, eventTitle: late.eventTitle, amountPaise: late.requestedPaise, status: "requested", utr: null, reason: null, fromHost: true, askedByName: arjun, byName: null, createdAt: ago(at, 10), at: ago(at, 10) },
      { id: uuid(1402), hostId: courts.id, hostName: courts.name, eventId: null, eventTitle: null, amountPaise: 240_000, status: "paid", utr: "DEMOUTR0001234", reason: null, fromHost: true, askedByName: arjun, byName: personOf(uuid(112)).name, createdAt: ago(at, 170), at: ago(at, 150) },
    ],
    earnings,
    venues: [{
      hostId: courts.id, hostName: courts.name, bookings: 14, salesPaise: 560_000, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, earningsPaise: 560_000,
      paidOutPaise: 240_000, requestedPaise: 0, waitingPaise: 80_000, opensAt: fromNow(at, 50), availablePaise: 240_000, nextAskAt: null,
    }],
    accounts: Object.fromEntries(ACCOUNTS.map((a) => [a.hostId, a.state])),
  };
}

// Where each host is paid, those still to check first. The bank's name is the sample's own: the DEMO IFSCs are no real
// bank's, so bankName would say "Your bank".
const ACCOUNTS = [
  { hostId: uuid(202), kind: "bank", holder: "Marigold Comedy House", accountNumber: "000000004821", ifsc: "DEMO0000001", bank: "Demo Bank", upi: null, state: "checking", reason: null, by: null, hours: 12 },
  { hostId: uuid(201), kind: "upi", holder: "Anika Rain", accountNumber: null, ifsc: null, bank: "UPI", upi: "pebblerun@okdemo", state: "checking", reason: null, by: null, hours: 30 },
  { hostId: uuid(203), kind: "upi", holder: "Lantern Jam Club", accountNumber: null, ifsc: null, bank: "UPI", upi: "lanternjam@okdemo", state: "verified", reason: null, by: uuid(112), hours: 1_800 },
  { hostId: uuid(204), kind: "bank", holder: "Monsoon Courts", accountNumber: "000000007310", ifsc: "DEMO0000002", bank: "Demo Bank", upi: null, state: "verified", reason: null, by: uuid(112), hours: 2_200 },
] as const;
// GET /galaxy/money/payout-accounts: every detail, as Money holders check them.
export function payoutAccountsSample(at: number): StaffPayoutAccount[] {
  return ACCOUNTS.map((a) => ({
    hostId: a.hostId, hostName: hostOf(a.hostId).name, kind: a.kind, holder: a.holder, accountNumber: a.accountNumber, ifsc: a.ifsc, upi: a.upi,
    bankName: a.bank, state: a.state, reason: a.reason, checkedByName: a.by && personOf(a.by).name,
    checkedAt: a.by ? ago(at, a.hours - 20) : null, updatedAt: ago(at, a.hours),
  }));
}

// GET /galaxy/money/fees?q=&page=: hosts by name with their fee plan.
export function feesSample(_at: number, query: Query = {}): HostFees {
  const q = query.q?.trim();
  const { rows, ...page } = paged(HOSTS.filter((h) => !q || has(h.name, q)).sort((a, b) => a.name.localeCompare(b.name)), query);
  return { hosts: rows.map((h) => ({ id: h.id, name: h.name, plan: h.plan, feeIncluded: false })), ...page };
}

// GET /galaxy/money/failed-webhooks: the last refused.
export const failedWebhooksSample = (at: number): FailedWebhook[] => [
  { id: uuid(1451), receivedAt: ago(at, 3), reason: "Signature didn't match", excerpt: '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_Demo0000000099"' },
  { id: uuid(1452), receivedAt: ago(at, 52), reason: "No payment with that order", excerpt: '{"event":"refund.processed","payload":{"refund":{"entity":{"id":"rfnd_Demo00000098"' },
];

// ---------- Tickets: the PM board ----------

const TRACKS: PmTrack[] = [
  { key: "LAUNCH", name: "Launch", sortOrder: 0 },
  { key: "OPS", name: "Operations", sortOrder: 1 },
];
const TASKS = [
  { key: "LAUNCH1", track: "LAUNCH", title: "Sign up ten more venues in Pune", status: "IN_PROGRESS", due: 5, labels: ["venues"], who: uuid(113), team: role("hosts"), priority: "high", hours: 3, notes: "Start with the courts near Baner." },
  { key: "LAUNCH2", track: "LAUNCH", title: "Check every comedy host's payout account", status: "NEXT", due: 2, labels: ["money"], who: uuid(112), team: role("money"), priority: "normal", hours: 20, notes: null },
  { key: "OPS1", track: "OPS", title: "Answer support within two hours on weekends", status: "PLANNED", due: null, labels: ["support"], who: uuid(111), team: role("queues"), priority: "normal", hours: 50, notes: null },
  { key: "OPS2", track: "OPS", title: "Write the refund help answer", status: "DONE", due: null, labels: [], who: uuid(111), team: null, priority: "low", hours: 120, notes: "Live in Help since Tuesday." },
] as const;
// Newest first.
const PM_LOG: [key: string, who: string, message: string, hours: number][] = [
  ["LAUNCH1", uuid(113), "Moved to In progress", 3],
  ["LAUNCH2", uuid(112), "Created", 20],
  ["OPS1", uuid(111), "Created", 50],
  ["OPS2", uuid(111), "Moved to Done", 120],
];
const pmRow = (at: number, t: (typeof TASKS)[number], i: number): PmTaskRow => ({
  key: t.key, track: t.track, title: t.title, status: t.status, owner: null, dueDate: t.due === null ? null : istDay(at + t.due * 24 * HOUR), labels: [...t.labels],
  sortOrder: i, updatedAt: ago(at, t.hours), assignee: { id: t.who, name: personOf(t.who).name }, team: t.team && { id: t.team.id, name: t.team.name }, priority: t.priority,
});
const pmLog = (at: number, key?: string): PmActivity[] =>
  PM_LOG.filter(([k]) => !key || k === key).map(([k, who, message, hours], i) => ({ id: uuid(1_551 + i), key: k, actor: personOf(who).name, message, at: ago(at, hours) }));
// GET /galaxy/pm/board (pm/routes.ts), GET /galaxy/pm/tasks/:key, GET /galaxy/pm/activity.
export function pmBoardSample(at: number): PmBoard {
  return { tracks: TRACKS, tasks: TASKS.map((t, i) => pmRow(at, t, i)), staff: STAFF, teams: ROLES.map(({ id, name }) => ({ id, name })) };
}
export function pmTaskSample(at: number, _q: Query = {}, p: Query = {}): PmTask {
  const t = TASKS.find((x) => x.key === p.key) ?? TASKS[0];
  return { ...pmRow(at, t, TASKS.indexOf(t)), notes: t.notes, activity: pmLog(at, t.key) };
}
export const pmActivitySample = (at: number) => pmLog(at);

// ---------- Documents ----------

const DOCS = [
  { slug: "staff-nda", audience: "staff", title: "Staff confidentiality agreement", body: "I, {{name}}, will keep what I see in Orbit HQ to myself, on {{date}}.", id: uuid(1501), hours: 3_300 },
  { slug: "host-agreement", audience: "host", title: "Orbit host agreement", body: "{{host}} hosts on Orbit under these terms, agreed by {{name}} on {{date}}.", id: uuid(1502), hours: 2_600 },
] as const;
// Asked of each, newest first: the staff paper of every staff member (Leela's signed with her invite), the host
// agreement of every owner.
const SIGNATURES = [
  ...STAFF.map((s, i) => ({ id: uuid(1521 + i), doc: DOCS[0], userId: s.id, hostId: null as string | null, asked: s.id === uuid(113) ? 30 : 3_100 - 100 * i, signed: s.id === uuid(113) ? 28 : 3_090 - 100 * i })),
  ...AGREEMENTS.map((a) => ({ id: a.id, doc: DOCS[1], userId: hostOf(a.hostId).owner as string, hostId: a.hostId as string | null, asked: a.hours === null ? 40 : a.hours + 2, signed: a.hours })),
].sort((a, b) => a.asked - b.asked);
// GET /galaxy/documents (sign/routes.ts): each by its latest version.
export function documentsSample(): DocList {
  return {
    documents: DOCS.map((d) => {
      const mine = SIGNATURES.filter((s) => s.doc === d);
      return { slug: d.slug, audience: d.audience, title: d.title, published: 1, publishedId: d.id, draft: false, waiting: mine.filter((s) => s.signed === null).length, signed: mine.filter((s) => s.signed !== null).length };
    }),
  };
}
// GET /galaxy/documents/:slug?page=: its one version and the signatures asked for, newest first.
export function documentSample(at: number, query: Query = {}, p: Query = {}): DocDetail {
  const d = DOCS.find((x) => x.slug === p.slug) ?? DOCS[0];
  const { rows, ...page } = paged(SIGNATURES.filter((s) => s.doc === d), query);
  return {
    versions: [{ id: d.id, slug: d.slug, audience: d.audience, title: d.title, version: 1, body: d.body, resign: true, publishedAt: ago(at, d.hours), createdAt: ago(at, d.hours + 24) }],
    signatures: rows.map((s) => {
      const u = personOf(s.userId);
      return {
        id: s.id, documentId: d.id, version: 1, user: { id: u.id, name: u.name }, host: s.hostId ? { id: s.hostId, name: hostOf(s.hostId).name } : null,
        requestedAt: ago(at, s.asked), signedAt: s.signed === null ? null : ago(at, s.signed), typedName: s.signed === null ? null : u.name, voidedAt: null,
      };
    }),
    ...page,
  };
}

// ---------- Careers ----------

const OPENINGS = [
  {
    id: uuid(1602), slug: "demo-design-intern", title: "Design intern", team: "Design", place: "Remote in India", kind: "intern", status: "draft", hours: 100, updated: 90,
    about: "Draw the screens people book with, next to the people who build them.", does: ["Draw screens for the Orbit app", "Test them with real people"], needs: ["A portfolio of anything you've drawn"],
  },
  {
    id: uuid(1601), slug: "demo-community-lead-hyderabad", title: "Community lead, Hyderabad", team: "Community", place: "Hyderabad, in office", kind: "full", pay: "₹6 to 8 lakh a year", status: "open", hours: 700, updated: 300,
    about: "Find the hosts who make Hyderabad's weekends, and help them sell out.\n\nYou'll be out most evenings.", does: ["Meet hosts and bring them onto Orbit", "Run the city's host meetups"], needs: ["You know the city's scenes", "You like talking to strangers"],
  },
] as const;
// Opening 1601's, newest first.
const APPLICATIONS = [
  { id: uuid(1701), name: "Sana Breeze", email: "sana.breeze@example.com", phone: "+91 00000 01701", linkedin: "https://example.com/in/sana-breeze", status: "new", hours: 5 },
  { id: uuid(1702), name: "Yash Ember", email: "yash.ember@example.com", link: "https://example.com/yash-ember", note: "I ran an open mic for two years.", status: "shortlisted", hours: 60 },
  { id: uuid(1703), name: "Kavya Drift", email: "kavya.drift@example.com", status: "reviewing", hours: 140 },
] as const;
const openingOf = (at: number, o: (typeof OPENINGS)[number]): OpeningAdmin => {
  const { hours, updated, does, needs, ...rest } = o;
  const mine = o.id === uuid(1601) ? APPLICATIONS : [];
  return { ...rest, does: [...does], needs: [...needs], createdAt: ago(at, hours), updatedAt: ago(at, updated), applications: mine.length, fresh: mine.filter((a) => a.status === "new").length };
};
// GET /galaxy/openings (careers.ts), GET /galaxy/openings/:id, GET /galaxy/openings/:id/applications?page=.
export const openingsSample = (at: number): OpeningList => ({ openings: OPENINGS.map((o) => openingOf(at, o)) });
export const openingSample = (at: number, _q: Query = {}, p: Query = {}) => openingOf(at, pick(OPENINGS, p.id));
export function applicationsSample(at: number, query: Query = {}, p: Query = {}): ApplicationList {
  const { rows, ...page } = paged(pick(OPENINGS, p.id).id === uuid(1601) ? [...APPLICATIONS] : [], query);
  return { applications: rows.map(({ hours, ...a }) => ({ ...a, createdAt: ago(at, hours) })), ...page };
}
// GET /galaxy/careers/stats: the applications above, and made-up careers visits.
export function careersStatsSample(at: number): CareersStats {
  const open = OPENINGS.find((o) => o.id === uuid(1601))!;
  const days = last30(at).map((day) => ({ day, count: APPLICATIONS.filter((a) => istDay(at - a.hours * HOUR) === day).length }));
  return {
    total: APPLICATIONS.length, today: days[29]!.count, week: total(days.slice(-7).map((d) => d.count)), open: OPENINGS.filter((o) => o.status === "open").length, days,
    statuses: Object.entries(APPLICATION_STATUSES).map(([k, name]) => ({ name, count: APPLICATIONS.filter((a) => a.status === k).length })),
    cities: [{ name: "Hyderabad", count: APPLICATIONS.length }], roles: [{ name: "Community lead", count: APPLICATIONS.length }], openings: [{ name: open.title, count: APPLICATIONS.length }],
    visitors: 1_240, funnel: { list: 980, opening: 610, applied: 3 },
    sources: [{ name: "LinkedIn", visitors: 540, applied: 2 }, { name: "Direct", visitors: 380, applied: 1 }, { name: "Instagram", visitors: 220, applied: 0 }, { name: "Google", visitors: 100, applied: 0 }],
  };
}

// ---------- App content and Ask Orbit ----------

// GET /galaxy/app-content (content.ts): the lists as the app shows them, with sample ads and the demo's events promoted.
export function appContentSample(at: number): ContentAdmin {
  const by = (hours: number, who: string) => ({ at: ago(at, hours), by: personOf(who).name });
  return {
    content: {
      ...DEFAULT_CONTENT,
      ads: [
        { kicker: "Card offer", title: "10% off with cards", line: "Up to ₹150, till 30 Nov", colour: "forest", href: "/account/payment", places: ["home", "account"], ends: "2026-12-01T00:00:00+05:30" },
        { kicker: "Play", title: "First slot ₹200 off", line: "Any turf, court or café", colour: "moss", href: "/search", places: ["home", "search"] },
      ],
      featured: [{ kind: "pick", href: "/event/demo-marigold-open-mic" }],
      promoted: [{ href: "/event/demo-lantern-jam-night" }, { href: "/event/demo-pebble-sunrise-5k", ends: fromNow(at, 170) }],
      knowledge: [{ title: "Refund timing", body: "Banks take 5 to 7 working days to show a refund once Orbit sends it." }],
    },
    saved: { ads: null, help: by(300, uuid(111)), asks: null, featured: by(30, uuid(113)), promoted: by(30, uuid(113)), interests: null, knowledge: by(120, uuid(111)) },
  };
}

// GET /galaxy/ask (ask.ts): the switch, cost a day for 30 days, newest first, and the latest asks.
const ASKS: [hours: number, who: string, question: string, reply: string][] = [
  [1, uuid(101), "Comedy this week", "Marigold Open Mic is on {day} at Marigold Hall, from ₹299."],
  [4, uuid(102), "Turf slots tonight", "Monsoon Courts has Court 2 free from 8 PM."],
  [9, uuid(105), "Free events near me", "Nothing free this week yet. Lantern Makers Meetup is ₹99."],
  [26, uuid(106), "How do refunds work?", "Ask from the ticket. The host decides until their cut-off, then Orbit does."],
];
export function askSample(at: number): AskAdmin {
  const day = new Date(startOf(at, eventOf(uuid(302)))!).toLocaleDateString("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" });
  const counts = [12, 9, 15, 11, 8, 14, 17, 10, 7, 13, 16, 12, 9, 11, 18, 14, 10, 8, 12, 15, 13, 11, 9, 16, 14, 12, 10, 13, 15, 4];
  return {
    on: true, keySet: true,
    days: last30(at).map((day, i) => ({ day, asks: counts[i]!, costUsd: Math.round(counts[i]! * 0.0029 * 1e6) / 1e6 })).reverse(),
    log: ASKS.map(([hours, who, question, reply]) => ({ at: ago(at, hours), who: personOf(who).name, question, reply: reply.replace("{day}", day), status: "ok", tokens: 4_700, costUsd: 0.0029 })),
  };
}

// ---------- Notifications ----------

// As galaxy-notifications.ts's channelsOf; not imported, since it imports access.ts, which imports this file (no cycle
// here: see mask).
const channelsOf = (d: KindDef): Channel[] => [...(d.email ? ["email" as const] : []), ...(d.push ? ["push" as const] : []), ...(d.inbox ? ["inbox" as const] : [])];
// GET /galaxy/notifications/kinds: the real catalog; one switch off.
export function kindsSample(at: number): GalaxyKinds {
  const off = { email: { by: personOf(uuid(111)).name, at: ago(at, 30), reason: "Too many emails while we fix the unsubscribe link" } };
  return {
    kinds: (Object.entries(KINDS) as [NoticeKind, KindDef][]).map(([kind, d]) => ({ kind, group: d.group, level: d.level, app: d.app, channels: channelsOf(d), off: kind === "hostAnnouncement" ? off : {} })),
    all: {},
  };
}

// Sends, newest first: [person, kind, channel, status, reason, hours ago, tries].
const SENDS_LOG: [who: string, kind: NoticeKind, channel: Channel, status: string, reason: string | null, hours: number, tries: number][] = [
  [uuid(101), "bookingConfirmed", "push", "sent", null, 6, 1],
  [uuid(101), "bookingConfirmed", "email", "sent", null, 6, 1],
  [uuid(102), "bookingConfirmed", "push", "sent", null, 20, 1],
  [uuid(102), "bookingConfirmed", "email", "failed", "bounced", 20, 3],
  [uuid(103), "refundSent", "push", "sent", null, 47, 1],
  [uuid(106), "hostAnnouncement", "email", "skipped", "killSwitch", 28, 0],
  [uuid(106), "bookingConfirmed", "push", "sent", null, 120, 1],
];
// GET /galaxy/notifications/deliveries?q=: one person's sends by phone, email or account id; with no q, everyone's.
export function deliveriesSample(at: number, query: Query = {}): DeliveryLog {
  const q = (query.q ?? "").trim();
  const phone = phoneOf(q);
  const u = q ? PEOPLE.find((x) => x.id === q || (phone !== null && x.phone === phone) || x.email === q.toLowerCase()) : undefined;
  if (q && !u) return { person: null, deliveries: [] };
  return {
    person: u ? { id: u.id, name: u.name } : null,
    deliveries: SENDS_LOG.flatMap(([who, kind, channel, status, reason, hours, tries], i) => {
      if (u && who !== u.id) return [];
      const p = personOf(who);
      const to = channel === "email" ? `${p.email![0]}***@${p.email!.split("@")[1]}` : channel === "push" ? (i % 2 ? "android · orbit" : "ios · orbit") : null;
      return [{ id: uuid(1801 + i), kind, channel, status, reason, to: status === "skipped" ? null : to, tries, createdAt: ago(at, hours), sentAt: status === "sent" ? ago(at, hours - 0.01) : null }];
    }),
  };
}

// GET /galaxy/notifications/templates/:kind: the code's wording, as the real one renders it; nothing saved in HQ.
export function templatesSample(_at: number, _q: Query = {}, p: Query = {}): GalaxyWording {
  const kind = (Object.hasOwn(KINDS, p.kind ?? "") ? p.kind : "bookingConfirmed") as NoticeKind;
  const data = samplesOf(kind);
  const email = words(kind, data);
  const push = pushFor(kind, data);
  const code: Record<Channel, Wording> = { email: { subject: email.subject, body: email.line ?? "" }, push: { title: push.title, body: push.body }, inbox: { body: inboxFor(kind, data).text } };
  return {
    kind,
    vars: Object.fromEntries(Object.entries(varsOf(kind)).map(([n, v]) => [n, fill(`{${n}}`, { [n]: v }, data)])),
    subjectOff: [...(SUBJECT_OFF[kind] ?? [])],
    channels: channelsOf(KINDS[kind]).map((channel) => ({ channel, editable: !branches(kind, channel), saved: null, code: code[channel] })),
  };
}

// Broadcasts, newest first: one waiting for a second Platform holder (this viewer may confirm it), one sent, one cancelled.
const BROADCASTS = [
  { id: uuid(1901), type: "news", segment: { city: "Hyderabad" }, channels: ["push"], title: "New this weekend", text: "Jams, comedy and a makers meetup. Open Orbit to see them.", status: "waiting", author: uuid(113), confirmer: null, audienceCount: 4_210, sent: 0, failed: 0, reason: null, hours: 2 },
  { id: uuid(1902), type: "news", segment: { all: true }, channels: ["push", "email"], title: "Courts to book in Pune", text: "Monsoon Courts takes bookings on Orbit now.", status: "sent", author: uuid(111), confirmer: uuid(112), audienceCount: 18_200, sent: 18_082, failed: 118, reason: null, hours: 100 },
  { id: uuid(1903), type: "notice", segment: { hostId: uuid(201) }, channels: ["push"], title: "Pebble Run Crew is taking a break", text: "Runs pause until the new year.", status: "cancelled", author: uuid(112), confirmer: null, audienceCount: 140, sent: 0, failed: 0, reason: "The host told their runners themselves.", hours: 300 },
] as const;
const broadcastOf = (at: number, b: (typeof BROADCASTS)[number]): Broadcast => ({
  id: b.id, type: b.type, segment: b.segment, channels: [...b.channels], title: b.title, text: b.text, status: b.status,
  author: { id: b.author, name: personOf(b.author).name }, confirmer: b.confirmer ? { id: b.confirmer, name: personOf(b.confirmer).name } : null, sendAt: null,
  audienceCount: b.audienceCount, sent: b.sent, failed: b.failed, reason: b.reason, createdAt: ago(at, b.hours), autoAt: null, autoSent: false, canConfirm: b.status === "waiting",
});
// GET /galaxy/notifications/broadcasts (broadcasts.ts), GET …/broadcasts/:id.
export const broadcastsSample = (at: number): Broadcasts => ({ items: BROADCASTS.map((b) => broadcastOf(at, b)), total: BROADCASTS.length, page: 1, pageSize: 100 });
export const broadcastSample = (at: number, _q: Query = {}, p: Query = {}) => broadcastOf(at, pick(BROADCASTS, p.id));

// ---------- Website: GET /galaxy/website/stats (visits.ts), its last 7 days the Dashboard's website block ----------

const VISITORS = [262, 248, 281, 305, 296, 254, 239, 270, 288, 312, 301, 266, 251, 284, 297, 318, 309, 272, 260, 291, 304, 333, 300, 320, 310, 350, 360, 340, 360];
const VIEWS = [790, 742, 851, 918, 884, 760, 711, 806, 869, 940, 905, 795, 748, 853, 891, 957, 925, 818, 779, 870, 912, 1_001, 880, 930, 900, 1_010, 1_050, 1_020, 1_120];
export function websiteSample(at: number): SiteStats {
  const days = last30(at).map((day, i) => ({ day, visitors: [255, ...VISITORS][i]!, views: [770, ...VIEWS][i]! }));
  const visitors = total(days.map((d) => d.visitors)), views = total(days.map((d) => d.views));
  const pageViews = split(views, [["/", 0.38], ["/explore", 0.24], ["/event/[slug]", 0.22], ["/host/[slug]", 0.09], ["/careers", 0.04], ["/waitlist", 0.03]]);
  return {
    since: addDays(istDay(at), -89), visitors, views, today: { visitors: days[29]!.visitors, views: days[29]!.views }, days,
    sources: split(visitors, [["Direct", 0.41], ["Google", 0.27], ["Instagram", 0.16], ["WhatsApp", 0.1], ["LinkedIn", 0.06]]).map(({ name, count }) => ({ name, visitors: count })),
    pages: pageViews.map(({ name, count }, i) => ({ name, views: count, visitors: Math.round(count / (2.1 + i * 0.2)), seconds: [21.4, 34.2, 41.8, 26.5, 52.1, 12.3][i]! })),
    seconds: 29.6,
    os: split(visitors, [["iOS", 0.46], ["Android", 0.38], ["Windows", 0.09], ["macOS", 0.07]]),
    apps: split(visitors, [["Safari", 0.39], ["Chrome", 0.37], ["Instagram", 0.16], ["Edge", 0.08]]),
    countries: split(visitors, [["India", 0.97], ["United Arab Emirates", 0.03]]),
    cities: split(Math.round(visitors * 0.9), [["Hyderabad, Telangana", 0.34], ["Bengaluru, Karnataka", 0.27], ["Chennai, Tamil Nadu", 0.15], ["Pune, Maharashtra", 0.14], ["Mumbai, Maharashtra", 0.1]]),
    vitals: { lcp: 2_140, inp: 176, cls: 0.04, ttfb: 410, samples: 1_830 },
  };
}

// By method and the route's pattern as registered ("GET /galaxy/dashboard"; hono/route routePath), each given the
// request's query and path params. A Map, so no key reaches Object's own properties. Every staff read a screen of the
// hq app makes (HQ34 to HQ44), route → screen; a detail route answers whatever id it's given.
// Not here, so they answer HQ's account "demo" as writes do: GET /galaxy/activity and /galaxy/pm/tokens (no hq screen),
// and the two files in FILES, with their own words.
// The files a screen opens (a host's agreement or a document's signature, an applicant's résumé): no made-up PDF.
export const FILES: ReadonlySet<string> = new Set(["GET /galaxy/signatures/:id/pdf", "GET /galaxy/applications/:id/resume"]);
type Sample = (at: number, query?: Query, params?: Query) => unknown;
export const SAMPLES: ReadonlyMap<string, Sample> = new Map<string, Sample>([
  ["GET /galaxy/dashboard", dashboardSample], // Home, each Section
  ["GET /galaxy/analytics", analyticsSample], // Insights, Analytics
  ["GET /galaxy/people", peopleSample], // Users, Search, the person pickers
  ["GET /galaxy/people/:id", personSample], // User
  ["GET /galaxy/staff", staffSample], // Staff
  ["GET /galaxy/staff/roles", staffRolesSample], // Staff, Role, Invite
  ["GET /galaxy/staff/invites", staffInvitesSample], // Staff, Invite
  ["GET /galaxy/support", supportSample], // Support, Search
  ["GET /galaxy/support/:id", supportThreadSample], // Support thread
  ["GET /galaxy/reports", reportsSample], // Reports
  ["GET /galaxy/reports/:id", reportSample], // Report
  ["GET /galaxy/rooms", roomsSample], // Rooms
  ["GET /galaxy/rooms/:eventId", roomSample], // Room
  ["GET /galaxy/event-requests", requestsSample], // Requests
  ["GET /galaxy/event-requests/:id", requestSample], // Request
  ["GET /galaxy/hosts", hostsSample], // Hosts, Search, Events' host chip, Host's Set parent
  ["GET /galaxy/hosts/:id", hostSample], // Host
  ["GET /galaxy/teams", teamsSample], // Teams
  ["GET /galaxy/events", eventsSample], // Events, Search
  ["GET /galaxy/events/:id", eventSample], // Event, its Details editor
  ["GET /galaxy/events/:id/lineup", lineupSample], // Event's People, Acts and Fest editors
  ["GET /galaxy/persons", personsSample], // Event's People picker
  ["GET /galaxy/check-in", checkInSample], // Check-in
  ["GET /galaxy/check-in/:eventId", checkInEventSample], // Check-in event
  ["GET /galaxy/slot-holds", slotHoldsSample], // Slot holds
  ["GET /galaxy/venues", venuesSample], // Venues
  ["GET /galaxy/money/payments", paymentsSample], // Payments, Search
  ["GET /galaxy/money/payments/:id", paymentSample], // Payment
  ["GET /galaxy/bookings", bookingsSample], // Bookings, Search
  ["GET /galaxy/money/refunds", refundsSample], // Refunds
  ["GET /galaxy/money/refund-requests", refundAsksSample], // Refunds' asks
  ["GET /galaxy/money/disputes", disputesSample],
  ["GET /galaxy/money/disputes/:id", disputeSample],
  ["GET /galaxy/money/payouts", payoutsSample], // Payouts, Earnings
  ["GET /galaxy/money/payout-accounts", payoutAccountsSample], // Payout accounts
  ["GET /galaxy/money/fees", feesSample], // Fees
  ["GET /galaxy/money/failed-webhooks", failedWebhooksSample], // Failed webhooks
  ["GET /galaxy/pm/board", pmBoardSample], // Tickets, Ticket
  ["GET /galaxy/pm/tasks/:key", pmTaskSample], // Ticket
  ["GET /galaxy/pm/activity", pmActivitySample], // Tickets' activity
  ["GET /galaxy/documents", documentsSample], // Documents, New document, Staff's Invite
  ["GET /galaxy/documents/:slug", documentSample], // Document
  ["GET /galaxy/careers/stats", careersStatsSample], // Careers
  ["GET /galaxy/openings", openingsSample], // Careers, New opening
  ["GET /galaxy/openings/:id", openingSample], // Opening
  ["GET /galaxy/openings/:id/applications", applicationsSample], // Opening, Applicant
  ["GET /galaxy/app-content", appContentSample], // App content and each list, Event's Promote
  ["GET /galaxy/ask", askSample], // App content's Ask Orbit, Questions
  ["GET /galaxy/notifications/kinds", kindsSample], // Notifications, Wording
  ["GET /galaxy/notifications/templates/:kind", templatesSample], // Wording
  ["GET /galaxy/notifications/deliveries", deliveriesSample], // Delivery log
  ["GET /galaxy/notifications/broadcasts", broadcastsSample], // Broadcasts
  ["GET /galaxy/notifications/broadcasts/:id", broadcastSample], // Broadcast
  ["GET /galaxy/website/stats", websiteSample], // Website
]);
