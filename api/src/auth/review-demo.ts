import {
  type AnalyticsStats,
  type DashboardStats,
  type DayCount,
  EVENT_STATUSES,
  type InboxPage,
  type NoticeKind,
  PAYMENT_STATUSES,
  PLATFORMS,
  type PaymentList,
  type PaymentRow,
  type StaffBooking,
  type StaffEvents,
  type StaffSupportRow,
  SUPPORT_STATUSES,
  type SupportApp,
} from "@orbit/contract";
import { istDay } from "../activity.ts";
import { addDays, last30, weeksOf } from "../analytics.ts";
import { isUuid, pageOf } from "../http.ts";
import { inboxFor } from "../notification-emails.ts";

// What the HQ app's App Review account sees (auth/review.ts; build plan "Review account: demo-safe by default"). It holds
// no staff access, so requireFeature (roles/access.ts) never lets it reach a staff handler: on a route listed here it
// gets this fixed answer, and on every other staff route the usual 404. Code, not rows: made-up numbers, typed by the
// contract, with days relative to now, so nothing is seeded into real tables and real counts stay clean.
// POST /galaxy/assistant (ask.ts), the one route not a GET HQ's account may use, answers it from dashboardSample.
// A PR that makes a shipped hq screen read another staff route adds its sample here in the same PR, or the reviewer sees
// that screen empty. Any change here gets a Fable review.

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
    tickets: { open: 9, opened: series(at, OPENED), closed: series(at, CLOSED) },
    staff: { active: 7, invites: 2 },
    waiting: { requests: 3, support: 5, reports: 2, refunds: 1, payouts: 4, payoutAccounts: 2, tickets: 6, papers: 1 },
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

// Newest first.
const PEOPLE = [
  { id: uuid(102), name: "Kabir Monsoon", phone: "+910000000102", email: "kabir.monsoon@example.com", suspended: false, hours: 30 },
  { id: uuid(103), name: "Tara Pebble", phone: "+910000000103", email: null, suspended: false, hours: 80 },
  { id: uuid(101), name: "Meera Lantern", phone: "+910000000101", email: "meera.lantern@example.com", suspended: false, hours: 100 },
  { id: uuid(104), name: "Rohan Kite", phone: "+910000000104", email: "rohan.kite@example.com", suspended: true, hours: 200 },
  { id: uuid(105), name: "Ira Marigold", phone: null, email: "ira.marigold@example.com", suspended: false, hours: 410 },
  { id: uuid(106), name: "Dev Saffron", phone: "+910000000106", email: "dev.saffron@example.com", suspended: false, hours: 900 },
];
// `plan`: the fee plan the host picked, which its payments carry.
const HOSTS = [
  { id: uuid(201), slug: "demo-pebble-run-crew", name: "Pebble Run Crew", city: "Chennai", status: "paused", verified: false, plan: "3+2" },
  { id: uuid(202), slug: "demo-marigold-comedy-house", name: "Marigold Comedy House", city: "Bengaluru", status: "live", verified: false, plan: "3+2" },
  { id: uuid(203), slug: "demo-lantern-jam-club", name: "Lantern Jam Club", city: "Hyderabad", status: "live", verified: true, plan: "5+0" },
  { id: uuid(204), slug: "demo-monsoon-courts", name: "Monsoon Courts", city: "Pune", status: "live", verified: true, plan: "5+0" },
] as const;
// Each with its one ticket type. `created` hours ago, starting `starts` hours from now (a draft has no start yet). The
// draft has no bookings, so the status filter has one of each to show.
const EVENTS = [
  { id: uuid(301), hostId: uuid(203), slug: "demo-lantern-jam-night", title: "Lantern Jam Night", status: "published", created: 300, starts: 52, ticketTypeId: uuid(401), ticketTypeName: "General", pricePaise: 49_900 },
  { id: uuid(302), hostId: uuid(202), slug: "demo-marigold-open-mic", title: "Marigold Open Mic", status: "published", created: 400, starts: 100, ticketTypeId: uuid(402), ticketTypeName: "Front rows", pricePaise: 29_900 },
  { id: uuid(303), hostId: uuid(201), slug: "demo-pebble-sunrise-5k", title: "Pebble Sunrise 5K", status: "published", created: 500, starts: 170, ticketTypeId: uuid(403), ticketTypeName: "Runner", pricePaise: 19_900 },
  { id: uuid(304), hostId: uuid(204), slug: "demo-monsoon-doubles-ladder", title: "Monsoon Doubles Ladder", status: "draft", created: 20, starts: null, ticketTypeId: uuid(404), ticketTypeName: "Pair", pricePaise: 39_900 },
] as const;
// Newest first, each after its person signed up. Each paid or refunded one made a booking (a refunded one's is
// cancelled 2 hours later, and the refund settled an hour after that); a failed one none.
const PAYMENTS = [
  { n: 1, userId: uuid(101), eventId: uuid(301), quantity: 2, status: "paid", hours: 6 },
  { n: 2, userId: uuid(102), eventId: uuid(302), quantity: 1, status: "paid", hours: 26 },
  { n: 3, userId: uuid(103), eventId: uuid(301), quantity: 1, status: "refunded", hours: 50 },
  { n: 4, userId: uuid(101), eventId: uuid(303), quantity: 1, status: "paid", hours: 75 },
  { n: 5, userId: uuid(106), eventId: uuid(302), quantity: 3, status: "paid", hours: 120 },
  { n: 6, userId: uuid(105), eventId: uuid(303), quantity: 1, status: "failed", hours: 140 },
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
    ticketTypeName: e.ticketTypeName, pricePaise: e.pricePaise, payment: { id: p.id, status: p.status, amountPaise: p.amountPaise },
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

// GET /galaxy/bookings?person=&event= (payments/galaxy.ts): by exact phone or email or by name, and/or by event id or
// title; newest 100.
export function bookingsSample(at: number, query: Query = {}): StaffBooking[] {
  const person = (query.person ?? "").trim(), event = (query.event ?? "").trim();
  if ((person && person.length < 3) || (event && event.length < 3)) return []; // the real one's 400
  const phone = person ? phoneOf(person) : null;
  const who = (userId: string) => {
    const u = PEOPLE.find((x) => x.id === userId)!;
    return !person || (phone ? u.phone === phone : person.includes("@") ? u.email === person.toLowerCase() : has(u.name, person));
  };
  return payments(at)
    .filter((p) => p.bookingId && who(p.userId) && (!event || (isUuid(event) ? p.eventId === event : has(p.eventTitle!, event))))
    .map(bookingOf)
    .slice(0, 100);
}

// GET /galaxy/money/payments?status=&host=&event=&q=&page= (payments/galaxy.ts): `q` an exact Razorpay order or payment id.
export function paymentsSample(at: number, query: Query = {}) {
  const { page, limit, offset } = pageOf(query.page);
  const { status, host, event } = query, q = query.q?.trim();
  const rows = payments(at).filter(
    (p) =>
      (!status || !(PAYMENT_STATUSES as readonly string[]).includes(status) || p.status === status) &&
      (!host || !isUuid(host) || p.hostId === host) &&
      (!event || !isUuid(event) || p.eventId === event) &&
      (!q || p.razorpayOrderId === q || p.razorpayPaymentId === q),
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
              id: e.id, slug: e.slug, title: e.title, status: e.status, startsAt: e.starts === null ? null : ago(at, -e.starts), city: h.city,
              createdAt: ago(at, e.created), host: { id: h.id, name: h.name },
              sold: PAYMENTS.filter((p) => p.eventId === e.id && p.status === "paid").reduce((n, p) => n + p.quantity, 0),
            };
          });
  return { events: rows.slice(offset, offset + limit), total: rows.length, page, pageSize: limit } satisfies StaffEvents;
}

// Help threads, newest first, each `hours` since its last message and after its person signed up. Made-up words about
// tickets, refunds and hosting; 704 is Tara's, after her refund (payment 3) settled.
const SUPPORT: { id: string; userId: string; app: SupportApp; status: StaffSupportRow["status"]; hours: number; preview: string }[] = [
  { id: uuid(701), userId: uuid(101), app: "orbit", status: "open", hours: 2, preview: "The QR on my ticket won't open in the app. Can you send it again?" },
  { id: uuid(702), userId: uuid(106), app: "station", status: "open", hours: 5, preview: "Can I hold a court every Sunday morning for a regular game?" },
  { id: uuid(703), userId: uuid(104), app: "launch", status: "answered", hours: 9, preview: "How do I add a second ticket type before I publish my event?" },
  { id: uuid(704), userId: uuid(103), app: "orbit", status: "closed", hours: 40, preview: "My refund for Lantern Jam Night hasn't reached my account yet." },
];
const PREVIEW = 140; // support.ts cuts the last message to this
// As maskContact (roles/access.ts) masks a contact; not imported, since access.ts imports this file.
const mask = (c: string) => (c.startsWith("+") ? `+91 ••••••${c.slice(-4)}` : c.includes("@") ? `${c[0]}•••@${c.split("@")[1]}` : c);

// GET /galaxy/support?status=&q= (support.ts): no q, up to 200 in one status (open unless given); with q (3+), up to 20
// of the people found by exact phone or email or by name, in every status unless one is given. Contacts masked.
export function supportSample(at: number, query: Query = {}) {
  const { status } = query, q = query.q?.trim();
  if (status !== undefined && !(SUPPORT_STATUSES as readonly string[]).includes(status)) return { threads: [] }; // the real one's 400
  if (q !== undefined && q.length < 3) return { threads: [] }; // the real one's 400
  const phone = q ? phoneOf(q) : null;
  const threads: StaffSupportRow[] = SUPPORT.flatMap((t) => {
    const u = PEOPLE.find((x) => x.id === t.userId)!;
    const found = q === undefined ? t.status === (status ?? "open") : (!status || t.status === status) && (phone ? u.phone === phone : q.includes("@") ? u.email === q.toLowerCase() : has(u.name, q));
    if (!found) return [];
    const person = { id: u.id, name: u.name, phone: u.phone && mask(u.phone), email: u.email && mask(u.email) };
    return [{ id: t.id, app: t.app, status: t.status, updatedAt: ago(at, t.hours), preview: t.preview.slice(0, PREVIEW), person }];
  });
  return { threads: threads.slice(0, q === undefined ? 200 : 20) };
}

// By method and the route's pattern as registered ("GET /galaxy/dashboard"; hono/route routePath), each given the
// request's query. A Map, so no key reaches Object's own properties. Home reads the Dashboard; Insights the Analytics;
// Search reads People, Hosts, Events, Bookings, Payments and Support.
export const SAMPLES: ReadonlyMap<string, (at: number, query?: Query) => unknown> = new Map<string, (at: number, query?: Query) => unknown>([
  ["GET /galaxy/dashboard", dashboardSample],
  ["GET /galaxy/analytics", analyticsSample],
  ["GET /galaxy/people", peopleSample],
  ["GET /galaxy/hosts", hostsSample],
  ["GET /galaxy/events", eventsSample],
  ["GET /galaxy/bookings", bookingsSample],
  ["GET /galaxy/money/payments", paymentsSample],
  ["GET /galaxy/support", supportSample],
]);
