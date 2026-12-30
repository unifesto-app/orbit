import { and, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  CheckAccount, type EventEarnings, type FailedWebhook, type HostFees, NewPayout, PAYMENT_STATUSES, type PaymentDetail, type PaymentList, type PaymentRow,
  MoneyReason, PayoutPaid, type Payouts, PAYOUTS_MAX, readPhone, type RefundQueue, type RefundRow, SetFees, type StaffBooking, type StaffBookings, type StaffPayoutAccount, StaffRefund,
  type VenueEarnings, type StaffPage, type HostMoney, ACCOUNTS_MAX, BOOKINGS_MAX, REFUNDS_MAX, WEBHOOKS_MAX,
} from "@orbit/contract";
import { alias } from "drizzle-orm/pg-core";
import type { Deps } from "../auth/routes.ts";
import type { Db } from "../db/index.ts";
import { auditLog, bookings, coupons, doorSales, events, failedWebhooks, hosts, payments, payoutAccounts, payouts, refunds, stationClaims, stations, ticketTypes, users } from "../db/schema.ts";
import { askedPage, fail, invalid, isUuid, KEY_USED, keyed, listPage, PAGE_SIZE, parse, signedIn, taken, type Tx } from "../http.ts";
import { realHost } from "../auth/review.ts";
import { endClaims, holdParent, seatBack } from "../seats.ts";
import { checkHeld, ownerAsked } from "../hosts/owner.ts";
import { agreementOf } from "../sign/routes.ts";
import { adminsOf, changeable, holdersOf, isOwn, onHost, ownBooking, ownHost, requirePage, type StaffEnv, tell } from "../roles/access.ts";
import { holds } from "../roles/rules.ts";
import { lockHold } from "../slots/hold.ts";
import { askedBack, CLAIM, refundPaid, sendRefund } from "./routes.ts";
import { saleMoney, type SaleTerms } from "./sale.ts";

// Galaxy's Money pages (Money flow, "Galaxy"; X2), for holders of Money: payments with their frozen terms and a refund,
// the refunds queue and the failed ones, payouts with their UTRs, each host's fee plan, and webhooks refused. Every
// change is in the audit log and emailed to every holder of Money.

type Pay = typeof payments.$inferSelect;
type Ref = typeof refunds.$inferSelect;

// The names only: callers pass their whole joined row, whose `p` would otherwise ride along as a second copy.
// What the buyer typed on an open order stays out: a fest group's names (APP18), the team's, and answers to the host's
// questions (EVENT18). Orbit's staff never see them. A coupon's code and what it took off (EVENT19) only with one;
// who made the Door's QR it was paid on (EVENT15) only on those, never the QR's own id or link.
const paymentRow = (
  { names: _names, teamName: _team, answers: _answers, couponId: _coupon, doorSaleId, couponOffPaise, ...p }: Pay,
  { userName, hostName, eventTitle, couponCode, doorBy }: { userName: string | null; hostName: string; eventTitle: string | null; couponCode: string | null; doorBy: string | null },
): PaymentRow => ({
  ...p, ...(couponCode && { couponCode, couponOffPaise }), ...(doorSaleId && { doorBy }), userName, hostName, eventTitle, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
});
const refundRow = (r: Ref, byName: string | null): RefundRow => ({
  id: r.id, paymentId: r.paymentId, razorpayPaymentId: r.razorpayPaymentId, amountPaise: r.amountPaise, reason: r.reason, kind: r.kind,
  status: r.status, razorpayRefundId: r.razorpayRefundId, attempts: r.attempts, nextAttemptAt: r.nextAttemptAt?.toISOString() ?? null,
  byName, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
});
// Refunds that failed: the refunds queue's second list, and the Dashboard's waiting count.
export const REFUNDS_FAILED = eq(refunds.status, "failed");
const refundsWhere = async (db: Db, where: SQL) =>
  (await db.select({ r: refunds, by: users.name }).from(refunds).leftJoin(users, eq(users.id, refunds.by)).where(where).orderBy(desc(refunds.createdAt)).limit(REFUNDS_MAX)).map(
    (x) => refundRow(x.r, x.by),
  );

export const DAY = 24 * 3600_000;
export const IST = 330 * 60_000;
export const WAIT = 3 * DAY; // after an event's or a slot's end, before its money can be asked for (Money decision 10)
const WEEK = 7 * DAY; // between a Venue's asks (Play)
export const indiaMidnight = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST;
export const indiaDay = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// What came back on each sale (refundsOf) and what the host earns on it (saleMoney). Only refunds of the sale's own
// Razorpay payment count (a paid-twice refund is the buyer's own money), summed per payment.
export async function refundsOf(db: Db | Tx, paymentIds: string[]): Promise<Map<string, { n: number; cancel: boolean }>> {
  if (!paymentIds.length) return new Map();
  const rows = await db
    .select({ id: refunds.paymentId, n: sql<number>`sum(${refunds.amountPaise})::int`, cancel: sql<boolean>`bool_or(${refunds.kind} = 'request')` })
    .from(refunds)
    .innerJoin(payments, and(eq(payments.id, refunds.paymentId), eq(payments.razorpayPaymentId, refunds.razorpayPaymentId)))
    .where(inArray(refunds.paymentId, paymentIds))
    .groupBy(refunds.paymentId);
  return new Map(rows.map(({ id, ...r }) => [id, r]));
}
// saleMoney (sale.ts): one sale's earnings.
export { saleMoney };

// B50 (owner, 9 Dec; host agreement v1 5(b)): what a cancel charges the host over the sales it sends the rest of back
// (`paid`, each with what came back on it so far, refundsOf). Every paise it sends back comes off the host's earnings:
// beyond the earnings each refund undoes (saleMoney's rule), the host bears what Orbit still had on the sale, its buyer
// fee and commission, on either plan, with the fee on top or included. Whole paise, as saleMoney's are. The cancel
// writes it on the event (`cancelling`) and the stats preview shows the same sum, so nothing is charged on read.
export function cancelCharge(paid: (SaleTerms & Pick<Pay, "id" | "amountPaise">)[], back: Map<string, { n: number; cancel: boolean }>) {
  let charge = 0;
  for (const p of paid) {
    const r = back.get(p.id) ?? { n: 0, cancel: false };
    const left = p.amountPaise - r.n;
    // Never more than Orbit's fee and commission on the sale (a still-paid sale has no buyer's own refund, so it never is).
    if (left > 0) charge += Math.min(p.buyerFeePaise + p.commissionPaise, left - (saleMoney(p, r).earnings - saleMoney(p, { ...r, n: r.n + left }).earnings));
  }
  return charge;
}

// Each event's numbers, and each venue's slot money (one pot per venue, `eventId` null), worked out here once (Money
// flow, "Your earnings"), sale by sale with saleMoney. Paid out and requested payouts come off what's available, and
// so does a slot's money until 3 days after the slot ends (WAIT; `waitingPaise`, the last of it ready by `opensBy`): its
// player can cancel it until it starts, and the venue's money is paid after the slot is played.
// ponytail: reads every sale asked for; per-event totals kept as rows when there are tens of thousands.
export type Only = { eventIds: string[] } | { venue: string };
// `days`: a venue's earnings by the India midnight its slot starts on (Play Partner's Money chart). An event's cancel
// charge (B50) is the one its cancel wrote, taken once off the event's earnings: events cancelled before B50 have none.
type Tally = EventEarnings & {
  bookings: number; waitingPaise: number; opensBy: number; days: Map<number, number>; chargePaise: number; cancelledAs: "host" | "orbit" | null; couponPaise: number; tickets: number;
};
async function tally(db: Db | Tx, only: Only | undefined, at: Date): Promise<Tally[]> {
  if (only && "eventIds" in only && !only.eventIds.length) return [];
  const scope = !only ? undefined : "eventIds" in only ? inArray(payments.eventId, only.eventIds) : and(eq(payments.kind, "slot"), eq(payments.hostId, only.venue));
  const sold = await db
    .select({
      p: payments, title: events.title, charge: events.cancelChargePaise, cancelledAs: events.cancelledAs, hostName: hosts.name,
      endsAt: stationClaims.endsAt, startsAt: stationClaims.startsAt,
    })
    .from(payments)
    .leftJoin(events, eq(events.id, payments.eventId))
    .leftJoin(stationClaims, eq(stationClaims.id, payments.claimId))
    .innerJoin(hosts, eq(hosts.id, payments.hostId))
    .where(and(or(isNotNull(payments.bookingId), eq(payments.slotBooked, true)), scope));
  const back = await refundsOf(db, sold.map((s) => s.p.id));
  const outs = await db
    .select({ eventId: payouts.eventId, hostId: payouts.hostId, status: payouts.status, n: sql<number>`sum(${payouts.amountPaise})::int` })
    .from(payouts)
    .where(!only ? undefined : "eventIds" in only ? inArray(payouts.eventId, only.eventIds) : and(isNull(payouts.eventId), eq(payouts.hostId, only.venue)))
    .groupBy(payouts.eventId, payouts.hostId, payouts.status);
  const keyOf = (eventId: string | null, hostId: string) => eventId ?? `venue:${hostId}`;
  const by = new Map<string, Tally>();
  for (const { p, title, charge, cancelledAs, hostName, endsAt, startsAt } of sold) {
    const key = keyOf(p.eventId, p.hostId);
    const e = by.get(key) ?? {
      eventId: p.eventId, eventTitle: title, hostId: p.hostId, hostName, bookings: 0, waitingPaise: 0, opensBy: 0, days: new Map(),
      salesPaise: 0, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, earningsPaise: 0, paidOutPaise: 0, requestedPaise: 0, availablePaise: 0,
      chargePaise: charge ?? 0, cancelledAs: cancelledAs ?? null, couponPaise: 0, tickets: 0,
    };
    const { price, undone, commission, included, earnings } = saleMoney(p, back.get(p.id));
    e.bookings += 1;
    e.salesPaise += price;
    e.couponPaise += p.couponOffPaise * p.quantity;
    e.tickets += p.quantity;
    e.commissionPaise += commission;
    e.includedPaise += included;
    e.refundedPaise += undone;
    e.earningsPaise += earnings;
    const day = startsAt && indiaMidnight(startsAt.getTime());
    if (day) e.days.set(day, (e.days.get(day) ?? 0) + earnings);
    const opens = p.slotBooked && endsAt ? endsAt.getTime() + WAIT : 0;
    if (opens > at.getTime()) {
      e.waitingPaise += earnings;
      if (earnings > 0) e.opensBy = Math.max(e.opensBy, opens); // a sale undone whole doesn't hold the date
    }
    by.set(key, e);
  }
  for (const o of outs) {
    const e = by.get(keyOf(o.eventId, o.hostId));
    if (!e) continue;
    if (o.status === "paid") e.paidOutPaise += o.n;
    if (o.status === "requested") e.requestedPaise += o.n;
  }
  for (const e of by.values()) {
    e.earningsPaise -= e.chargePaise;
    e.availablePaise = e.earningsPaise - e.paidOutPaise - e.requestedPaise - e.waitingPaise;
  }
  return [...by.values()];
}
export const earningsOf = async (db: Db | Tx, only: Only | undefined, at: Date): Promise<EventEarnings[]> =>
  (await tally(db, only, at)).map(({ bookings: _b, waitingPaise: _w, opensBy: _o, days: _d, couponPaise, tickets, ...e }) => ({ ...e, ...(couponPaise && { couponPaise, tickets }) }));

// A Venue's slot money (X4): earningsOf's venue pot, with when it can be asked for (`opensAt`, `nextAskAt`). Payouts
// with no event are this money's. Available goes below 0 when refunds come after an ask, as earningsOf's; the apps
// show 0.
export const venueEarningsOf = async (db: Db | Tx, hostId: string, now: number): Promise<VenueEarnings> => (await venuePot(db, hostId, now)).earnings;

// Play Partner's Money (B3): the venue's earnings, the last 30 India days of them (oldest first, today last, empty days
// as 0; a sale goes on the day its slot starts), and the cash its counter took for walk-ins this India week. The cash
// is the venue's own: it never enters earnings or payouts.
export async function venueMoneyOf(db: Db | Tx, hostId: string, now: number) {
  const { earnings, days } = await venuePot(db, hostId, now);
  const today = indiaMidnight(now);
  const from = today - ((new Date(today + IST).getUTCDay() + 6) % 7) * DAY; // this India week's Monday
  const [c] = await db
    .select({ n: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${stationClaims.cashPaise}), 0)::int` })
    .from(stationClaims)
    .innerJoin(stations, eq(stations.id, stationClaims.stationId))
    .where(and(eq(stations.hostId, hostId), isNotNull(stationClaims.cashPaise), gte(stationClaims.startsAt, new Date(from)), lte(stationClaims.startsAt, new Date(now))));
  return {
    ...earnings,
    days: Array.from({ length: 30 }, (_, i) => {
      const d = today - (29 - i) * DAY;
      return { day: new Date(d + IST).toISOString().slice(0, 10), earningsPaise: days.get(d) ?? 0 };
    }),
    cash: { from: new Date(from).toISOString(), walkIns: c!.n, totalPaise: c!.total },
  } satisfies HostMoney["venue"];
}

async function venuePot(db: Db | Tx, hostId: string, now: number): Promise<{ earnings: VenueEarnings; days: Map<number, number> }> {
  const [t] = await tally(db, { venue: hostId }, new Date(now));
  const [h] = t ? [{ name: t.hostName }] : await db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, hostId));
  const [o] = await db
    .select({ last: sql<Date | null>`max(${payouts.createdAt})` })
    .from(payouts)
    .where(and(eq(payouts.hostId, hostId), isNull(payouts.eventId), eq(payouts.fromHost, true), ne(payouts.status, "cancelled")));
  const last = o?.last ? new Date(o.last).getTime() : 0;
  // From the start of the day a week after the host's last ask; a cancelled one, or one staff made, doesn't count.
  const next = last ? indiaMidnight(last + WEEK) : 0;
  const earnings: VenueEarnings = {
    hostId, hostName: h?.name ?? "", bookings: t?.bookings ?? 0,
    salesPaise: t?.salesPaise ?? 0, commissionPaise: t?.commissionPaise ?? 0, includedPaise: t?.includedPaise ?? 0, refundedPaise: t?.refundedPaise ?? 0,
    earningsPaise: t?.earningsPaise ?? 0, paidOutPaise: t?.paidOutPaise ?? 0, requestedPaise: t?.requestedPaise ?? 0, waitingPaise: t?.waitingPaise ?? 0,
    opensAt: t?.opensBy ? new Date(t.opensBy).toISOString() : null, availablePaise: t?.availablePaise ?? 0, nextAskAt: next > now ? new Date(next).toISOString() : null,
  };
  return { earnings, days: t?.days ?? new Map<number, number>() };
}

// What an ask can take from: an event's money, a Venue's slot money (`eventId` null), or an event host's ready events.
type Pot = { eventId: string | null; availablePaise: number };

// A host's events 3 days past their end (WAIT), and `also` (an event asked for) whenever it ends, in id order; `lock`:
// their rows, so every ask queues on them in one order (askPayout).
const endedOf = (db: Db | Tx, hostId: string, now: number, lock: boolean, also?: string) => {
  const q = db
    .select({ id: events.id, endsAt: events.endsAt })
    .from(events)
    .where(and(eq(events.hostId, hostId), or(lte(events.endsAt, new Date(now - WAIT)), also ? eq(events.id, also) : undefined)))
    .orderBy(events.id);
  return lock ? q.for("update") : q;
};

// An event host's events one ask can take from (B8): ended 3 days ago (WAIT) and with no ask open, oldest end first,
// each with what's available (none: no sales). askPayout holds their rows first, so two asks never take the same money.
// ponytail: tallies every sale of the host's ready events on each read; per-event totals as rows when hosts have hundreds.
export async function readyEvents(db: Db | Tx, hostId: string, now: number): Promise<(Pot & { eventId: string })[]> {
  const ended = await endedOf(db, hostId, now, false);
  if (!ended.length) return [];
  const open = await db.selectDistinct({ id: payouts.eventId }).from(payouts).where(and(inArray(payouts.eventId, ended.map((e) => e.id)), eq(payouts.status, "requested")));
  const free = ended.filter((e) => !open.some((o) => o.id === e.id));
  const money = new Map((await earningsOf(db, { eventIds: free.map((e) => e.id) }, new Date(now))).map((e) => [e.eventId!, e.availablePaise]));
  return free
    .filter((e) => money.has(e.id))
    .sort((x, y) => x.endsAt!.getTime() - y.endsAt!.getTime() || (x.id < y.id ? -1 : 1))
    .map((e) => ({ eventId: e.id, availablePaise: money.get(e.id)! }));
}

// What one ask can take from these pots. Each counts from 0: an event below 0 is refunds after it was paid, which the
// host sees as nothing to ask for, not a debt. A cancel's charge is the one debt (B50): booksOf, and askPayout's room.
export const askable = (pots: Pot[]) => pots.reduce((s, p) => s + Math.max(0, p.availablePaise), 0);

// B50: what each host owes Orbit for its cancels, and the money that covers it, from its events' numbers (earningsOf,
// with their ends) and any Venue slot money (`eventId` null, venueEarningsOf). `owedPaise`: what charges took its events
// below 0 (an event's own refunds after it was paid stay no debt, as askable counts them); `coverPaise`: the money that
// could be asked for, each pot from 0: events 3 days past the end (WAIT), asked for or not, slot money's ready part,
// and `also` (the event staff are paying early). Owing nets against later earnings by staying there: no ask takes the
// cover below what's owed (askPayout), so the money held back stays available, never paid out, and keeps covering it.
// `owed`: each charged event's part of owedPaise, by id (holdOf).
type Book = { owedPaise: number; coverPaise: number; owed: Record<string, number> };
type BookRow = { hostId: string; eventId: string | null; availablePaise: number; chargePaise?: number; endsAt: Date | null };
export function booksOf(rows: BookRow[], now: number, also?: string) {
  const books = new Map<string, Book>();
  for (const e of rows) {
    const b = books.get(e.hostId) ?? { owedPaise: 0, coverPaise: 0, owed: {} };
    const owed = e.availablePaise < 0 ? Math.min(e.chargePaise ?? 0, -e.availablePaise) : 0;
    if (owed > 0 && e.eventId) b.owed[e.eventId] = owed;
    if (e.availablePaise < 0) b.owedPaise += owed;
    else if (e.eventId === null || e.eventId === also || (e.endsAt && e.endsAt.getTime() + WAIT <= now)) b.coverPaise += e.availablePaise;
    books.set(e.hostId, b);
  }
  return books;
}
// One host's rows for booksOf, read now (askPayout's room and its hold). A cancel landing while an ask is made isn't
// waited for: its charge is then owed, and comes off what's ready next.
async function bookRows(db: Db | Tx, hostId: string, now: number): Promise<BookRow[]> {
  const mine = await db.select({ id: events.id, endsAt: events.endsAt }).from(events).where(eq(events.hostId, hostId));
  const ends = new Map(mine.map((e) => [e.id, e.endsAt]));
  const rows: BookRow[] = (await earningsOf(db, { eventIds: mine.map((e) => e.id) }, new Date(now))).map((e) => ({ ...e, endsAt: ends.get(e.eventId!) ?? null }));
  rows.push({ ...(await venueEarningsOf(db, hostId, now)), eventId: null, endsAt: null });
  return rows;
}

// API29: what an ask newly holds back for its host's cancel charges. The hold is state, not a ledger: H = min(owed,
// cover) (booksOf, with no `also`, as GET /hosts/:id/money reads it) stays until the charge is earned back, so every
// later ask sees it again. The rise is how much H is past what asks have accounted for so far (`prev`, the last standing
// ask's `snapshot.paise`; none: 0). An ask records the part of it it left behind on its own pots (`left`: their ready
// money less its amount), so an ask that took its pots in full records nothing and the one that was short records it;
// GET's preview (no `left`) is the whole rise. `snapshot`: what's accounted for after this ask, min(H, prev) plus what it
// recorded, and each charged event's owed: as it is now once the ask recorded the whole rise, else still `prev`'s, so
// what's left unrecorded is named by the ask that records it. `heldFor`: the events whose owed rose since `prev`, the
// largest rise first, then, when those rises don't make up what's recorded (cover caught up with an old debt), the
// others still owed, the largest first. `rows`: one host's.
// ponytail: payouts from before API29 have no snapshot, so the first short ask after the deploy shows the whole standing
// hold once; a hold that falls (a charge earned back) and rises again between two asks under-reports; an older ask's
// hold is lost if it is cancelled under a newer standing ask; upgrade: subtract it from later snapshots; an ask for a
// typed amount less than ready can record "less" for a hold that sits in money it left by choice (never false, as the
// hold is there; typed amounts only). The amounts are always the API's; only which part is new is a reading.
type Hold = NonNullable<Payout["hold"]>;
export function holdOf(rows: BookRow[], now: number, prev: Hold | null, left = Infinity) {
  const k = [...booksOf(rows, now).values()][0] ?? { owedPaise: 0, coverPaise: 0, owed: {} };
  const paise = Math.min(k.owedPaise, k.coverPaise);
  const rise = Math.max(0, paise - (prev?.paise ?? 0));
  const heldPaise = Math.min(left, rise);
  const ids = Object.keys(k.owed);
  const largest = (by: (id: string) => number) => ids.filter((id) => by(id) > 0).sort((x, y) => by(y) - by(x) || (x < y ? -1 : 1));
  const riseOf = (id: string) => k.owed[id]! - (prev?.owed[id] ?? 0);
  const rose = largest(riseOf);
  const rest = heldPaise > rose.reduce((n, id) => n + riseOf(id), 0) ? largest((id) => (rose.includes(id) ? 0 : k.owed[id]!)) : [];
  const snapshot: Hold = { paise: Math.min(paise, prev?.paise ?? 0) + heldPaise, owed: heldPaise < rise ? (prev?.owed ?? {}) : k.owed };
  return { snapshot, heldPaise, heldFor: heldPaise ? [...rose, ...rest] : [] };
}
// The hold as the host's latest ask still standing kept it (holdOf's `prev`), staff's or the host's. None: null.
export const lastHold = async (db: Db | Tx, hostId: string): Promise<Hold | null> =>
  (
    await db
      .select({ hold: payouts.hold })
      .from(payouts)
      .where(and(eq(payouts.hostId, hostId), ne(payouts.status, "cancelled"), isNotNull(payouts.hold)))
      .orderBy(desc(payouts.createdAt))
      .limit(1)
  )[0]?.hold ?? null;

// The amount over the pots in their order, each giving up to what it has: one payout per pot it takes from, adding up
// to the amount in whole paise. None when the amount is more than askable.
export function spread(pots: Pot[], amountPaise: number): Pot[] | null {
  if (amountPaise > askable(pots)) return null;
  const out: Pot[] = [];
  let rest = amountPaise;
  for (const p of pots) {
    const take = Math.min(rest, Math.max(0, p.availablePaise));
    if (take > 0) out.push({ eventId: p.eventId, availablePaise: take });
    rest -= take;
  }
  return out;
}

type No = { no: [400 | 404 | 409, string, string, object?] };
type Payout = typeof payouts.$inferSelect;
// Older apps have no screen for the agreement, and show this message as it is.
export const AGREEMENT_NEEDED: [409, string, string] = [409, "agreementNeeded", "Payouts wait until this host's owner signs Orbit's host agreement, from the Money tab in Event Partner or Play Partner. Don't see it there? Update the app."];
const OWNER_ASKED: [409, string, string] = [409, "ownerAsked", "An Admin has asked Orbit to be this host's owner. Payouts wait until that's settled."];
// A payout asked for: an event's (`eventId`), a Venue's slot money (`hostId` alone), or a host Admin's one ask across an
// event host's ready events (`hostId` alone, B8), one payout per event, oldest first. Serialised by row locks, so two
// asks never both take what's available: an event's ask by the event's, slot money by its host's, and one across events
// by each ready event's. Staff (Galaxy) may ask any time for up to what's available. A host's Admin (`fromHost`, with the host's id) asks only for its
// own, while the host is live or paused, once the account is verified: for an event 3 days after its scheduled end and
// while no other ask for it is open, across events for those (Q2: no weekly limit), and for slot money at most once a
// week. Either way, never past what leaves the host's cancel charges covered (B50, booksOf). Answers the payouts made,
// in the pots' order. A repeat of the form's key (API28), found under the locks before the pots are read, answers the
// first ask's payouts as they are now (`again`), or keyUsed when it was for another event, host or amount. Once staff
// have cancelled every payout it made, the key is let go and this is a new ask (API33): what it took is back, so the
// client's target is the same as before, and a repeat would answer a dead ask with nothing asked.
export async function askPayout(
  tx: Tx, b: { eventId?: string; hostId?: string; amountPaise: number; reason?: string; key?: string }, who: { id: string; fromHost: boolean }, now: number,
): Promise<Payout[] | No | { again: Payout[] }> {
  const at = new Date(now);
  // Every ask takes its host's row first (an event's host never changes, so it's read before). Slot money (staff's ask
  // with no event, or a Venue Admin's): its pot is the host's, so the host's lock, no key update, queues it behind every
  // other ask on the host, and it locks no event. Every other ask takes the host shared, as its event routes and a
  // booking's seat check do (the seat check takes the event first, so anything stronger here, or a slot ask then taking
  // events, would deadlock with it), then the host's ready events and the event asked for in one pass, in id order
  // (endedOf), so no two asks both take money held for a cancel's charge (B50). Read again under the lock: archiving,
  // which waits on open asks, may have landed since the route looked.
  const [seen] = b.eventId ? await tx.select({ hostId: events.hostId }).from(events).where(eq(events.id, b.eventId)) : [{ hostId: b.hostId! }];
  if (!seen || (b.hostId && seen.hostId !== b.hostId)) return { no: [404, "notFound", "There's nothing here."] };
  const hostId = seen.hostId;
  const slots = !b.eventId && (!who.fromHost || (await tx.select({ kind: hosts.kind }).from(hosts).where(eq(hosts.id, hostId)))[0]?.kind === "venue");
  const [h] = await tx.select().from(hosts).where(eq(hosts.id, hostId)).for(slots ? "no key update" : "share");
  if (!h) return { no: [404, "notFound", "There's nothing here."] };
  if (who.fromHost && !changeable(h)) return { no: [409, "hostClosed", "This host can't ask for payouts right now."] };
  if (!slots) await endedOf(tx, hostId, now, true, b.eventId);
  if (b.key) {
    const [o] = await tx.select().from(payouts).where(and(eq(payouts.askedBy, who.id), eq(payouts.idemKey, b.key)));
    if (o) {
      // The key is on the ask's first payout; its others were made with it, so share its asker, host and created_at.
      // ponytail: another ask by the same person on the host in the same millisecond lends its keyless rows too (one with
      // no key, the rows after the first of another keyed ask across events, or a cancelled ask's rows whose key was let
      // go, below): the total then differs, so keyUsed, never a second payout; an ask id on every row if that ever matters.
      const rest = await tx
        .select({ o: payouts })
        .from(payouts)
        .leftJoin(events, eq(events.id, payouts.eventId))
        .where(and(eq(payouts.askedBy, who.id), eq(payouts.hostId, o.hostId), eq(payouts.createdAt, o.createdAt), isNull(payouts.idemKey)))
        .orderBy(events.endsAt, events.id);
      // Its scope: the event asked for, or else the host's slot money or its ready events (one event's ask on the host
      // looks like one across events that took one: answered, never paid twice).
      const all = [o, ...rest.map((r) => r.o)];
      const scope = b.eventId ? all.length === 1 && o.eventId === b.eventId : o.hostId === hostId && (o.eventId === null) === slots;
      const same = scope && all.reduce((n, x) => n + x.amountPaise, 0) === b.amountPaise;
      if (!same) return { no: KEY_USED };
      if (all.some((x) => x.status !== "cancelled")) return { again: all };
      await tx.update(payouts).set({ idemKey: null }).where(eq(payouts.id, o.id)); // a cancel never comes back
    }
  }
  // EVENT27: nobody asks, staff neither, while an Admin's ask to be the owner is open. That ask takes the host's lock too, so
  // it's either seen here or finds this payout made.
  if (await ownerAsked(tx, hostId)) return { no: OWNER_ASKED };
  // The route looked before the lock; the owner whose signature counts is the one there is now. Plain reads, no lock.
  if (who.fromHost && !(await agreementOf(tx, h)).current) return { no: AGREEMENT_NEEDED };
  let pots: Pot[];
  if (b.eventId) {
    const [e] = await tx.select({ id: events.id, hostId: events.hostId, endsAt: events.endsAt }).from(events).where(eq(events.id, b.eventId)); // held above
    if (!e) return { no: [404, "notFound", "There's nothing here."] };
    if (who.fromHost && (!e.endsAt || e.endsAt.getTime() + WAIT > now))
      return { no: [409, "notYet", e.endsAt ? `Payouts for this event open on ${indiaDay(e.endsAt.getTime() + WAIT)}.` : "Payouts open 3 days after the event ends."] };
    if (who.fromHost) {
      const [open] = await tx.select({ id: payouts.id }).from(payouts).where(and(eq(payouts.eventId, e.id), eq(payouts.status, "requested"))).limit(1);
      if (open) return { no: [409, "askOpen", "You've already asked for this event's money. Orbit pays that first."] };
    }
    pots = [{ eventId: e.id, availablePaise: (await earningsOf(tx, { eventIds: [e.id] }, at))[0]?.availablePaise ?? 0 }];
  } else if (slots) {
    const v = await venueEarningsOf(tx, hostId, now);
    if (who.fromHost && v.nextAskAt) return { no: [409, "weekly", `You can ask once a week. Your next ask is from ${indiaDay(Date.parse(v.nextAskAt))}.`] };
    pots = [{ eventId: null, availablePaise: v.availablePaise }];
  } else {
    pots = await readyEvents(tx, hostId, now);
  }
  if (who.fromHost) {
    const [a] = await tx.select({ state: payoutAccounts.state }).from(payoutAccounts).where(eq(payoutAccounts.hostId, hostId));
    if (a?.state !== "verified") return { no: [409, "accountNotVerified", a ? "Orbit pays once your bank account is verified." : "Add where you get paid first."] };
  }
  // B50: no ask leaves less than the host owes for its cancels (booksOf): what covers it is its ready money and slot
  // money, and the event asked for (staff may pay one early; a host's own is ready).
  const rows = await bookRows(tx, hostId, now);
  const k = booksOf(rows, now, b.eventId).get(hostId) ?? { owedPaise: 0, coverPaise: 0 };
  const most = Math.max(0, Math.min(askable(pots), k.coverPaise - k.owedPaise));
  if (!b.eventId && !slots && !most)
    return {
      no: [409, "nothingReady", askable(pots)
        ? "What's ready goes to what you owe Orbit for a cancel or a date change, so there's nothing to ask for yet."
        : "Nothing is ready to ask for. An event's money is ready 3 days after it ends; one already asked for is paid first."],
    };
  if (b.amountPaise > most) return { no: [400, "tooMuch", `At most ₹${(most / 100).toFixed(2)} is available${b.eventId ? " for this event" : ""}.`, { availablePaise: most }] };
  const parts = spread(pots, b.amountPaise)!; // up to askable(pots), which `most` is at most
  // API29: what this ask newly holds back, against the last standing ask's hold, read under the same locks (holdOf): at
  // most what it left behind on its own pots, read as the room above reads them, the hold not taken off.
  // ponytail: asks on a host with no event 3 days past its end (staff paying two events early at once) take no lock in
  // common, so both can record the same rise; a host lock taken by every ask if that's ever seen.
  const { snapshot, heldPaise, heldFor } = holdOf(rows, now, await lastHold(tx, hostId), Math.max(0, askable(pots) - b.amountPaise));
  // The key on the first payout alone (PayoutAsked.id): its index is one per asker and key. The hold on the last, the one
  // `spread` left short: staff cancelling it take the hold out of the baseline, so the next ask on its event records it
  // again; cancelling a row taken in full leaves it standing, and a full ask again records nothing.
  const last = parts.length - 1;
  return tx
    .insert(payouts)
    .values(parts.map((p, i) => ({ hostId, eventId: p.eventId, amountPaise: p.availablePaise, reason: b.reason ?? null, askedBy: who.id, fromHost: who.fromHost, by: who.id, at, createdAt: at, ...(i ? {} : { idemKey: b.key }), ...(i === last ? { heldPaise, heldFor, hold: snapshot } : {}) })))
    .returning();
}

export function moneyRoutes({ db, secret, notify, razorpay: rz, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const staff = (p: StaffPage) => [signedIn(db, secret, now), requirePage(db, now, p)] as const;
  const cap = bodyLimit({ maxSize: 8 * 1024, onError: (c) => invalid(c) });
  const at = () => new Date(now());
  // The audit row with the change, and the email after to every holder of the page it was done on.
  const logged = (tx: Tx, actorId: string, action: string, reason: string, data: Record<string, unknown>, targetHost?: string) =>
    tx.insert(auditLog).values({ actorId, action, reason, data, targetHost, at: at() });
  const tellMoney = async (page: StaffPage, action: string, reason: string, by: string) =>
    tell(notify, await holdersOf(db, [page], at()), "staffRiskyAction", { action, reason, by });

  const maker = alias(users, "maker");
  const named = (q = db) =>
    q
      .select({ p: payments, userName: users.name, hostName: hosts.name, eventTitle: events.title, couponCode: coupons.code, doorBy: maker.name })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.userId))
      .innerJoin(hosts, eq(hosts.id, payments.hostId))
      .leftJoin(events, eq(events.id, payments.eventId))
      .leftJoin(coupons, eq(coupons.id, payments.couponId))
      .leftJoin(doorSales, eq(doorSales.id, payments.doorSaleId))
      .leftJoin(maker, eq(maker.id, doorSales.madeBy));

  const like = (q: string) => `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;

  // GET /galaxy/money/payments?status=&host=&event=&q=&page=: newest first. `q`: a Razorpay order or payment id, the
  // payment's own id or its booking's, or (2+ characters) any part of the event's title or the host's name. Never the
  // buyer's name: q rides in Galaxy's address.
  app.get("/galaxy/money/payments", ...staff("payments"), async (c) => {
    const { page, limit, offset } = listPage(c);
    const status = c.req.query("status"), host = c.req.query("host"), event = c.req.query("event"), q = c.req.query("q")?.trim();
    const where = and(
      status && (PAYMENT_STATUSES as readonly string[]).includes(status) ? eq(payments.status, status as Pay["status"]) : undefined,
      host && isUuid(host) ? eq(payments.hostId, host) : undefined,
      event && isUuid(event) ? eq(payments.eventId, event) : undefined,
      q
        ? or(
            eq(payments.razorpayOrderId, q),
            eq(payments.razorpayPaymentId, q),
            ...(isUuid(q) ? [eq(payments.id, q), eq(payments.bookingId, q)] : []),
            ...(q.length >= 2
              ? [
                  inArray(payments.eventId, db.select({ id: events.id }).from(events).where(ilike(events.title, like(q)))),
                  inArray(payments.hostId, db.select({ id: hosts.id }).from(hosts).where(ilike(hosts.name, like(q)))),
                ]
              : []),
          )
        : undefined,
    );
    const rows = await named().where(where).orderBy(desc(payments.createdAt), desc(payments.id)).limit(limit).offset(offset);
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(payments).where(where)) as [{ n: number }];
    const out: PaymentList = { payments: rows.map((r) => paymentRow(r.p, r)), total: n, page, pageSize: PAGE_SIZE };
    return c.json(out);
  });

  // GET /galaxy/money/payments/:id: one payment, its refunds and what can still go back.
  app.get("/galaxy/money/payments/:id", ...staff("payments"), async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const [r] = await named().where(eq(payments.id, id));
    if (!r) return fail(c, 404, "notFound", "There's nothing here.");
    const rs = await refundsWhere(db, eq(refunds.paymentId, id));
    const out: PaymentDetail = {
      payment: paymentRow(r.p, r),
      refunds: rs,
      refundablePaise: r.p.status === "paid" ? r.p.amountPaise - (await askedBack(db, r.p)) : 0,
    };
    return c.json(out);
  });

  // POST /galaxy/money/payments/:id/refund {amountPaise, reason}: up to what was paid less what's already asked back.
  // A part refund keeps the booking; one that takes back all that's left cancels it (the payment is then refundPending).
  // Locks: the booking, then the payment, as event cancel, account deletion and Galaxy's booking cancel take them (a
  // paid payment's booking never changes, so reading it unlocked first is safe). A slot's payment taken back whole frees
  // its slot (the claim refunded, so it stops counting and the scanner refuses it); the hold's locks (person first) come
  // before the paid payment's, as account deletion takes them. One already checked in stays as it is. A repeat of the
  // form's key (API28) is looked for under those locks, before the payment's status (all of it back has made it
  // refundPending): the first refund as it is now with `repeat: true`, 200, with nothing sent or told again. Never their
  // own payment (isOwn).
  app.post("/galaxy/money/payments/:id/refund", cap, ...staff("payments"), async (c) => {
    if (!rz) return fail(c, 503, "paymentsOff", "Razorpay isn't set up on this server.");
    const id = c.req.param("id");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const b = await parse(c, StaffRefund);
    if (!b) return invalid(c);
    const [mine] = await db.select({ hostId: payments.hostId, userId: payments.userId }).from(payments).where(eq(payments.id, id));
    if (mine && (await isOwn(db, c.var.user, mine.userId))) return ownBooking(c);
    if (mine && (await onHost(db, mine.hostId, c.var.user, now()))) return ownHost(c);
    const actorId = c.var.actor.id;
    const made = await keyed(b.key, () => db.transaction(async (tx) => {
      const [seen] = await tx.select({ bookingId: payments.bookingId, claimId: payments.claimId, status: payments.status }).from(payments).where(eq(payments.id, id));
      // Only a paid one is refunded here (settle, on an unpaid one, locks the payment before the hold).
      if (seen?.claimId && seen.status === "paid") await lockHold(tx, seen.claimId);
      if (seen?.bookingId) await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.id, seen.bookingId)).for("update");
      const [p] = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
      if (!p) return fail(c, 404, "notFound", "There's nothing here.");
      if (b.key) {
        const [was] = await tx.select().from(refunds).where(and(eq(refunds.by, actorId), eq(refunds.idemKey, b.key)));
        if (was) return was.paymentId === p.id && was.amountPaise === b.amountPaise ? { again: was.id } : fail(c, ...KEY_USED);
      }
      if (p.status !== "paid" || !p.razorpayPaymentId) return fail(c, 409, "notPaid", "Only a paid payment can be refunded here.");
      const left = p.amountPaise - (await askedBack(tx, p));
      if (b.amountPaise > left) return fail(c, 400, "tooMuch", `At most ₹${(left / 100).toFixed(2)} can go back on this payment.`, { leftPaise: left });
      if (b.amountPaise === left) {
        await tx.update(payments).set({ status: "refundPending", updatedAt: at() }).where(eq(payments.id, p.id));
        if (p.bookingId) {
          await tx.update(bookings).set({ status: "cancelled", cancelledAt: at(), link: null }).where(and(eq(bookings.id, p.bookingId), eq(bookings.status, "confirmed")));
          await endClaims(tx, notify, p.bookingId, at()); // the seats friends claimed off it go with the money
        }
        if (p.claimId)
          await tx.update(stationClaims).set({ status: "refunded", updatedAt: at() }).where(and(eq(stationClaims.id, p.claimId), eq(stationClaims.status, "paid")));
      }
      const [r] = await tx
        .insert(refunds)
        .values({
          paymentId: p.id, razorpayPaymentId: p.razorpayPaymentId, amountPaise: b.amountPaise, reason: b.reason, kind: "staff", by: actorId, idemKey: b.key,
          nextAttemptAt: new Date(now() + 15 * 60_000), createdAt: at(), updatedAt: at(), // this request sends it; the poller after 15 minutes
        })
        .returning({ id: refunds.id });
      await logged(tx, actorId, "money.refund", b.reason, { paymentId: p.id, refundId: r!.id, amountPaise: b.amountPaise, cancelled: b.amountPaise === left ? (p.bookingId ?? p.claimId) : null }, p.hostId);
      return r!.id;
    }));
    if (made instanceof Response) return made;
    if (typeof made !== "string") return c.json({ ...(await refundsWhere(db, eq(refunds.id, made.again)))[0]!, repeat: true });
    await sendRefund(db, rz, notify, made, now(), true);
    await tellMoney("payments", "money.refund", b.reason, actorId);
    const [r] = await refundsWhere(db, eq(refunds.id, made));
    return c.json(r, 201);
  });

  // GET /galaxy/money/refunds: still on their way (asked or sent), and failed ones; failed ones out of retries wait here.
  app.get("/galaxy/money/refunds", ...staff("refunds"), async (c) => {
    const out: RefundQueue = {
      open: await refundsWhere(db, inArray(refunds.status, ["requested", "sent"])),
      failed: await refundsWhere(db, REFUNDS_FAILED),
    };
    return c.json(out);
  });

  // POST /galaxy/money/refunds/:id/retry {reason}: a failed refund, sent again now (found again if Razorpay has it). Never
  // one of their own payment's.
  app.post("/galaxy/money/refunds/:id/retry", cap, ...staff("refunds"), async (c) => {
    if (!rz) return fail(c, 503, "paymentsOff", "Razorpay isn't set up on this server.");
    const id = c.req.param("id");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const b = await parse(c, MoneyReason);
    if (!b) return invalid(c);
    const [mine] = await db.select({ hostId: payments.hostId, userId: payments.userId }).from(refunds).innerJoin(payments, eq(payments.id, refunds.paymentId)).where(eq(refunds.id, id));
    if (mine && (await isOwn(db, c.var.user, mine.userId))) return ownBooking(c);
    if (mine && (await onHost(db, mine.hostId, c.var.user, now()))) return ownHost(c);
    // Still failed, only due now: sendRefund's claim takes it, and seeing Razorpay's failed one sends anew. Not while a
    // send holds it (its claim puts the next try at most CLAIM ahead), so a second press is a 409, not a second refund;
    // an hourly retry further off is brought forward.
    const r = await db.transaction(async (tx) => {
      const [r] = await tx
        .update(refunds)
        .set({ nextAttemptAt: at(), updatedAt: at() })
        .where(
          and(
            eq(refunds.id, id),
            eq(refunds.status, "failed"),
            or(isNull(refunds.nextAttemptAt), lte(refunds.nextAttemptAt, at()), gt(refunds.nextAttemptAt, new Date(now() + CLAIM))),
          ),
        )
        .returning({ id: refunds.id });
      if (r) await logged(tx, c.var.actor.id, "money.refund.retry", b.reason, { refundId: id });
      return r;
    });
    if (!r) {
      const [had] = await db.select({ id: refunds.id }).from(refunds).where(eq(refunds.id, id));
      return had ? fail(c, 409, "notFailed", "Only a failed refund not being sent right now can be sent again.") : fail(c, 404, "notFound", "There's nothing here.");
    }
    await sendRefund(db, rz, notify, id, now());
    await tellMoney("refunds", "money.refund.retry", b.reason, c.var.actor.id);
    return c.json((await refundsWhere(db, eq(refunds.id, id)))[0]);
  });

  // GET /galaxy/money/payouts: the newest PAYOUTS_MAX payouts (slot money has no event), with who asked, each event's
  // earnings and each Venue's slot money.
  app.get("/galaxy/money/payouts", ...staff("payouts"), async (c) => {
    const asker = alias(users, "asker");
    const rows = await db
      .select({ o: payouts, hostName: hosts.name, eventTitle: events.title, byName: users.name, askedByName: asker.name })
      .from(payouts)
      .innerJoin(hosts, eq(hosts.id, payouts.hostId))
      .leftJoin(events, eq(events.id, payouts.eventId))
      .leftJoin(users, eq(users.id, payouts.by))
      .leftJoin(asker, eq(asker.id, payouts.askedBy))
      .orderBy(desc(payouts.createdAt))
      .limit(PAYOUTS_MAX);
    // ponytail: one venueEarningsOf per Venue with slot sales; a grouped query when there are hundreds of venues.
    const venueIds = await db.selectDistinct({ id: payments.hostId }).from(payments).where(eq(payments.slotBooked, true));
    const venues: VenueEarnings[] = [];
    for (const v of venueIds) venues.push(await venueEarningsOf(db, v.id, now()));
    const earnings = (await earningsOf(db, undefined, at())).filter((e) => e.eventId); // venues: below
    // What each host owes for its cancels past its ready money (B50), as its own Money shows it.
    const ids = earnings.map((e) => e.eventId!);
    const ends = new Map((ids.length ? await db.select({ id: events.id, endsAt: events.endsAt }).from(events).where(inArray(events.id, ids)) : []).map((e) => [e.id, e.endsAt]));
    const books = booksOf([...earnings.map((e) => ({ ...e, endsAt: ends.get(e.eventId!) ?? null })), ...venues.map((v) => ({ ...v, eventId: null, endsAt: null }))], now());
    const out: Payouts = {
      payouts: rows.map(({ o, hostName, eventTitle, byName, askedByName }) => ({
        id: o.id, hostId: o.hostId, hostName, eventId: o.eventId, eventTitle, amountPaise: o.amountPaise, status: o.status, utr: o.utr, reason: o.reason,
        fromHost: o.fromHost, askedByName, byName, createdAt: o.createdAt.toISOString(), at: o.at.toISOString(),
      })),
      earnings,
      venues: venues.filter((v) => v.bookings > 0),
      accounts: Object.fromEntries((await db.select({ hostId: payoutAccounts.hostId, state: payoutAccounts.state }).from(payoutAccounts)).map((a) => [a.hostId, a.state])),
      owes: Object.fromEntries([...books].filter(([, k]) => k.owedPaise > k.coverPaise).map(([hostId, k]) => [hostId, k.owedPaise - k.coverPaise])),
    };
    return c.json(out);
  });

  // POST /galaxy/money/payouts {eventId | hostId, amountPaise, reason, key?}: up to what the event, or the Venue's slot
  // money, has available (askPayout). A repeat of the key answers the first's id with `repeat: true`, 200, with no audit
  // row or email.
  app.post("/galaxy/money/payouts", cap, ...staff("payouts"), async (c) => {
    const b = await parse(c, NewPayout);
    if (!b) return invalid(c);
    const [e] = b.eventId && isUuid(b.eventId) ? await db.select({ hostId: events.hostId }).from(events).where(eq(events.id, b.eventId)) : [];
    const hostOf = b.eventId ? e?.hostId : b.hostId;
    if (hostOf && (await onHost(db, hostOf, c.var.user, now()))) return ownHost(c);
    const actorId = c.var.actor.id;
    const done = await keyed(b.key, () => db.transaction(async (tx) => {
      const made = await askPayout(tx, b, { id: actorId, fromHost: false }, now());
      if ("no" in made) return fail(c, ...made.no);
      if ("again" in made) return made;
      const o = made[0]!; // staff's is one event's, or one Venue's slot money
      await logged(tx, actorId, "money.payout.create", b.reason, { payoutId: o.id, eventId: o.eventId, amountPaise: b.amountPaise }, o.hostId);
      return o;
    }));
    if (done instanceof Response) return done;
    if ("again" in done) return c.json({ id: done.again[0]!.id, repeat: true });
    await tellMoney("payouts", "money.payout.create", b.reason, actorId);
    return c.json({ id: done.id }, 201);
  });

  // A requested payout moved on by `set`, under its event's lock, or its host's for slot money, as askPayout takes, then
  // its own. Paid only to a verified account, and only while what it's from still covers it: refunds since the ask can
  // take available below 0. A cancel since the ask doesn't stop it (B50, MoneyOwes "asked this morning"): that money is
  // on its way, and the charge is owed, shown in `owes`, off what opens next. Not paid while an Admin's ask to be the host's
  // owner is open (EVENT27), a plain read: an event's payout holds its event, and a booking takes the event before the host,
  // so a host lock here could deadlock. An ask landing at this very moment comes after the transfer it would have held.
  const settlePayout = (id: string, actorId: string, action: string, reason: string, set: Partial<typeof payouts.$inferInsert>) =>
    db.transaction(async (tx) => {
      const [from] = await tx.select({ eventId: payouts.eventId, hostId: payouts.hostId }).from(payouts).where(eq(payouts.id, id));
      if (!from) return "notFound" as const;
      if (from.eventId) await tx.select({ id: events.id }).from(events).where(eq(events.id, from.eventId)).for("update");
      else await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, from.hostId)).for("no key update");
      const [o] = await tx.select().from(payouts).where(eq(payouts.id, id)).for("update");
      if (!o) return "notFound" as const;
      if (o.status !== "requested") return "notOpen" as const;
      if (set.status === "paid") {
        if (await ownerAsked(tx, o.hostId)) return "ownerAsked" as const;
        const [a] = await tx.select({ state: payoutAccounts.state }).from(payoutAccounts).where(eq(payoutAccounts.hostId, o.hostId)).for("share");
        if (a?.state !== "verified") return "unverified" as const;
        // This payout is already off available as requested; paid moves it, so available stays as it is now.
        const left = o.eventId
          ? ((await earningsOf(tx, { eventIds: [o.eventId] }, at()))[0]?.availablePaise ?? -o.amountPaise)
          : (await venueEarningsOf(tx, o.hostId, now())).availablePaise;
        if (left < 0) return "short" as const;
      }
      await tx.update(payouts).set({ ...set, by: actorId, at: at() }).where(eq(payouts.id, id));
      await logged(tx, actorId, action, reason, { payoutId: id, ...set }, o.hostId);
      return o;
    });

  // POST /galaxy/money/payouts/:id/paid {utr, reason?}: transferred; the UTR is never reused.
  app.post("/galaxy/money/payouts/:id/paid", cap, ...staff("payouts"), async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const b = await parse(c, PayoutPaid);
    if (!b) return fail(c, 400, "invalid", "A UTR is 6 to 40 letters and digits.");
    const reason = b.reason || `UTR ${b.utr}`;
    const [mine] = await db.select({ hostId: payouts.hostId }).from(payouts).where(eq(payouts.id, id));
    if (mine && (await onHost(db, mine.hostId, c.var.user, now()))) return ownHost(c);
    let o;
    try {
      o = await settlePayout(id, c.var.actor.id, "money.payout.paid", reason, { status: "paid", utr: b.utr.toUpperCase() }); // one UTR, however it's typed
    } catch (e) {
      if (taken(e)) return fail(c, 409, "utrUsed", "That UTR is already on another payout.");
      throw e;
    }
    if (o === "notFound") return fail(c, 404, "notFound", "There's nothing here.");
    if (o === "notOpen") return fail(c, 409, "notOpen", "Only a requested payout can be marked paid.");
    if (o === "ownerAsked") return fail(c, ...OWNER_ASKED);
    if (o === "unverified") return fail(c, 409, "accountNotVerified", "This host's bank account isn't verified. Check it on Accounts first.");
    if (o === "short") return fail(c, 409, "short", "Refunds since this ask leave less than its amount. Cancel it and pay what's available.");
    await tell(notify, await adminsOf(db, o.hostId), "payoutPaid", { hostId: o.hostId, amountPaise: o.amountPaise, utr: b.utr.toUpperCase() });
    await tellMoney("payouts", "money.payout.paid", reason, c.var.actor.id);
    return c.json({ ok: true });
  });

  // POST /galaxy/money/payouts/:id/cancel {reason}: the host's Admins see the reason.
  app.post("/galaxy/money/payouts/:id/cancel", cap, ...staff("payouts"), async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const b = await parse(c, MoneyReason);
    if (!b) return invalid(c);
    const [mine] = await db.select({ hostId: payouts.hostId }).from(payouts).where(eq(payouts.id, id));
    if (mine && (await onHost(db, mine.hostId, c.var.user, now()))) return ownHost(c);
    const o = await settlePayout(id, c.var.actor.id, "money.payout.cancel", b.reason, { status: "cancelled", reason: b.reason });
    if (o === "notFound") return fail(c, 404, "notFound", "There's nothing here.");
    if (o === "notOpen") return fail(c, 409, "notOpen", "Only a requested payout can be cancelled.");
    if (typeof o === "string") throw new Error(o); // only paid checks the account and the amount
    await tell(notify, await adminsOf(db, o.hostId), "payoutCancelled", { hostId: o.hostId, amountPaise: o.amountPaise, reason: b.reason });
    await tellMoney("payouts", "money.payout.cancel", b.reason, c.var.actor.id);
    return c.json({ ok: true });
  });

  // GET /galaxy/money/payout-accounts: where each host is paid, in full (Money holders check them by hand against a
  // cancelled cheque or statement), those still to check first.
  app.get("/galaxy/money/payout-accounts", ...staff("payout-accounts"), async (c) => {
    const rows = await db
      .select({ a: payoutAccounts, hostName: hosts.name, checkedByName: users.name })
      .from(payoutAccounts)
      .innerJoin(hosts, eq(hosts.id, payoutAccounts.hostId))
      .leftJoin(users, eq(users.id, payoutAccounts.checkedBy))
      .orderBy(sql`${payoutAccounts.state} <> 'checking'`, desc(payoutAccounts.updatedAt))
      .limit(ACCOUNTS_MAX);
    const out: StaffPayoutAccount[] = rows.map(({ a, hostName, checkedByName }) => ({
      hostId: a.hostId, hostName, kind: a.kind, holder: a.holder, accountNumber: a.accountNumber, ifsc: a.ifsc, upi: a.upi, bankName: a.bankName,
      state: a.state, reason: a.reason, checkedByName, checkedAt: a.checkedAt?.toISOString() ?? null, updatedAt: a.updatedAt.toISOString(),
    }));
    // Full account details seen: who looked, and whose (hosts, never the numbers), as bookings.search.
    await db.insert(auditLog).values({ actorId: c.var.actor.id, action: "money.accounts.view", data: { hosts: out.map((a) => a.hostId) }, at: at() });
    return c.json(out);
  });

  // POST /galaxy/money/payout-accounts/:hostId/verify | reject {reason, seen}: only the details staff saw (`seen`, the
  // account's updatedAt); a replacement since then is checked afresh. The host's Admins hear; nothing of the number is
  // logged.
  for (const action of ["verify", "reject"] as const)
    app.post(`/galaxy/money/payout-accounts/:hostId/${action}`, cap, ...staff("payout-accounts"), async (c) => {
      const id = c.req.param("hostId");
      if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
      const b = await parse(c, CheckAccount);
      if (!b) return invalid(c);
      if (await onHost(db, id, c.var.user, now())) return ownHost(c);
      const actorId = c.var.actor.id;
      const state = action === "verify" ? "verified" : "rejected";
      const done = await db.transaction(async (tx) => {
        // The host, then its account, as a change of the account takes them: an ask to be its owner, or a change of owner, is
        // seen here or comes after (EVENT27).
        const [h] = await tx.select().from(hosts).where(eq(hosts.id, id)).for("share");
        const [a] = await tx.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, id)).for("update");
        if (!a) return fail(c, 404, "notFound", "There's nothing here.");
        if (a.updatedAt.getTime() !== Date.parse(b.seen)) return fail(c, 409, "changed", "The host changed this account since you opened it. Look at it again.");
        if (a.state === state) return fail(c, 409, "already", `This account is already ${state}.`);
        const held = action === "verify" ? await checkHeld(tx, h!, a.updatedAt, now()) : null;
        if (held) return fail(c, ...held);
        await tx
          .update(payoutAccounts)
          .set({ state, reason: action === "reject" ? b.reason : null, checkedBy: actorId, checkedAt: at() })
          .where(eq(payoutAccounts.hostId, id));
        await logged(tx, actorId, `money.account.${action}`, b.reason, { kind: a.kind, state }, id);
        return a;
      });
      if (done instanceof Response) return done;
      const [h] = await db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, id));
      await tell(notify, await adminsOf(db, id), "bankChecked", { hostId: id, hostName: h!.name, state, reason: action === "reject" ? b.reason : null });
      await tellMoney("payout-accounts", `money.account.${action}`, b.reason, actorId);
      return c.json({ ok: true });
    });

  // GET /galaxy/money/fees?q=&page=: hosts by name with their fee plan, and how many are on each plan (`plans`: every real
  // host, whatever `q` or the page).
  app.get("/galaxy/money/fees", ...staff("fees"), async (c) => {
    const { page, limit, offset } = listPage(c);
    const q = c.req.query("q")?.trim();
    const where = q ? ilike(hosts.name, `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`) : realHost(hosts.id);
    const rows = await db.select({ id: hosts.id, name: hosts.name, plan: hosts.feePlan, feeIncluded: hosts.feeIncluded }).from(hosts).where(where).orderBy(hosts.name).limit(limit).offset(offset);
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(hosts).where(where)) as [{ n: number }];
    const on = await db.select({ plan: hosts.feePlan, n: sql<number>`count(*)::int` }).from(hosts).where(realHost(hosts.id)).groupBy(hosts.feePlan);
    const plans = { "3+2": 0, "5+0": 0, ...Object.fromEntries(on.map((r) => [r.plan, r.n])) };
    const out: HostFees = { hosts: rows, total: n, page, pageSize: PAGE_SIZE, plans };
    return c.json(out);
  });

  // PUT /galaxy/money/fees/:hostId {plan, feeIncluded, reason}: for sales from now on; past payments keep their terms.
  app.put("/galaxy/money/fees/:hostId", cap, ...staff("fees"), async (c) => {
    const id = c.req.param("hostId");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const b = await parse(c, SetFees);
    if (!b) return invalid(c);
    if (await onHost(db, id, c.var.user, now())) return ownHost(c);
    const actorId = c.var.actor.id;
    const h = await db.transaction(async (tx) => {
      const [h] = await tx.update(hosts).set({ feePlan: b.plan, feeIncluded: b.feeIncluded, updatedAt: at() }).where(eq(hosts.id, id)).returning({ id: hosts.id, name: hosts.name });
      if (h) await logged(tx, actorId, "money.fees", b.reason, { plan: b.plan, feeIncluded: b.feeIncluded }, h.id);
      return h;
    });
    if (!h) return fail(c, 404, "notFound", "There's nothing here.");
    await tell(notify, await adminsOf(db, h.id), "feeChange", { hostId: h.id, hostName: h.name, plan: b.plan, feeIncluded: b.feeIncluded });
    await tellMoney("fees", "money.fees", b.reason, actorId);
    return c.json({ ok: true });
  });

  // GET /galaxy/money/failed-webhooks: the last 200 refused.
  app.get("/galaxy/money/failed-webhooks", ...staff("failed-webhooks"), async (c) => {
    const rows = await db.select().from(failedWebhooks).orderBy(desc(failedWebhooks.receivedAt)).limit(WEBHOOKS_MAX);
    const out: FailedWebhook[] = rows.map((r) => ({ id: r.id, receivedAt: r.receivedAt.toISOString(), reason: r.reason, excerpt: r.excerpt }));
    return c.json(out);
  });

  // ---------- Bookings and tickets (X3), for holders of Money too: a cancel can send money back ----------
  // GET /galaxy/bookings?person=&event=&page=: bookings of a person (exact phone or email, else by name; 3 characters at
  // least) and/or of an event (its id, or by title) or the one with that id, newest first, each with its ticket and
  // payment; with neither, all. 50 a page, with the total; with no page (the HQ app), the newest 100, as an array.
  // Logged by ids only.
  // ponytail: no index on bookings.created_at alone, so the unfiltered list sorts the table; add one if it grows large.
  // Finding a person also needs Users, as Users' own search does; by event, Bookings is enough. No entry code: staff
  // never need the gate's credential.
  app.get("/galaxy/bookings", ...staff("bookings"), async (c) => {
    const person = c.req.query("person")?.trim() ?? "", event = c.req.query("event")?.trim() ?? "";
    if ((person && person.length < 3) || (event && event.length < 3)) return fail(c, 400, "invalid", "Type at least 3 characters of a person or an event.");
    if (person && !holds(c.var.actor, "users")) return fail(c, 403, "needsPeople", "Finding bookings by person needs Users. Search by event instead.");
    const phone = person ? readPhone(person) : null;
    const by = !person ? null : typeof phone === "string" && phone !== "abroad" ? "phone" : person.includes("@") ? "email" : "name";
    const who =
      by === "phone" ? eq(users.phone, phone as string) : by === "email" ? eq(users.email, person.toLowerCase()) : by === "name" ? ilike(users.name, like(person)) : undefined;
    // Neither condition joins anything, so the count reads bookings alone.
    const theirs = (w: SQL) => inArray(bookings.userId, db.select({ id: users.id }).from(users).where(w));
    const what = !event
      ? undefined
      : isUuid(event)
        ? or(eq(bookings.eventId, event), eq(bookings.id, event))
        : inArray(bookings.eventId, db.select({ id: events.id }).from(events).where(ilike(events.title, like(event))));
    const where = who || what ? and(who && theirs(who), what) : theirs(isNull(users.review));
    const paged = askedPage(c);
    const rows = await db
      .select({
        b: bookings, userName: users.name, eventTitle: events.title, hostId: hosts.id, hostName: hosts.name, ticketTypeName: ticketTypes.name,
        pricePaise: sql<number>`case when ${bookings.couponId} is null then ${ticketTypes.pricePaise} else 0 end`, couponCode: coupons.code, pay: { id: payments.id, status: payments.status, amountPaise: payments.amountPaise, quantity: payments.quantity },
      })
      .from(bookings)
      .innerJoin(users, eq(users.id, bookings.userId))
      .innerJoin(events, eq(events.id, bookings.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .innerJoin(ticketTypes, eq(ticketTypes.id, bookings.ticketTypeId))
      .leftJoin(payments, eq(payments.bookingId, bookings.id)) // one at most: settle gives each booking it makes to one payment
      .leftJoin(coupons, sql`${coupons.id} = coalesce(${bookings.couponId}, ${payments.couponId})`)
      .where(where)
      .orderBy(desc(bookings.createdAt), desc(bookings.id))
      .limit(paged?.limit ?? BOOKINGS_MAX)
      .offset(paged?.offset ?? 0);
    await db.insert(auditLog).values({ actorId: c.var.actor.id, action: "bookings.search", data: { by, event: !!event, results: rows.map((r) => r.b.id) }, at: at() });
    const out: StaffBooking[] = rows.map(({ b, pay, couponCode, ...r }) => ({
      id: b.id, status: b.status, quantity: b.quantity, createdAt: b.createdAt.toISOString(), cancelledAt: b.cancelledAt?.toISOString() ?? null,
      userId: b.userId, eventId: b.eventId, ...r, payment: pay?.id ? pay : null, ...(b.parentId && { claimed: true as const }), ...(couponCode && { couponCode }),
    }));
    if (!paged) return c.json(out);
    const [total] = await db.select({ n: count() }).from(bookings).where(where);
    return c.json({ bookings: out, total: total!.n, page: paged.page, pageSize: paged.limit } satisfies StaffBookings);
  });

  // POST /galaxy/bookings/:id/cancel {reason}: a confirmed booking is cancelled, its seats free; a paid one goes back in
  // full, fee included, through refundPaid in the same transaction, sent once it commits (the poller sends any that
  // didn't go). Locks: the holder, then the booking, then its payment (refundPaid), as mine() and account deletion take
  // them (a booking's holder never changes, so reading it unlocked first is safe). Razorpay off: a free one still goes.
  // Never their own booking. A friend's claimed seat goes back to the booking it came off, unless it's been used (seats.ts).
  // ponytail: no notice to the holder yet (bookingCancelled has no wording); they hear of the refund when it lands.
  // ponytail: a second payment landing on this booking's order at the same moment (paid twice: settle locks the payment,
  // then nothing else) can deadlock with this, as with a holder's cancel or account deletion; Postgres aborts one with
  // 40P01, no money moves wrongly, and pressing Cancel again works. Lock the payment first everywhere if it's ever seen.
  app.post("/galaxy/bookings/:id/cancel", cap, ...staff("bookings"), async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return fail(c, 404, "notFound", "There's nothing here.");
    const b = await parse(c, MoneyReason);
    if (!b) return invalid(c);
    const [mine] = await db.select({ hostId: events.hostId, userId: bookings.userId }).from(bookings).innerJoin(events, eq(events.id, bookings.eventId)).where(eq(bookings.id, id));
    if (mine && (await isOwn(db, c.var.user, mine.userId))) return ownBooking(c);
    if (mine && (await onHost(db, mine.hostId, c.var.user, now()))) return ownHost(c);
    const actorId = c.var.actor.id;
    const done = await db.transaction(async (tx) => {
      const [seen] = await tx.select({ userId: bookings.userId, parentId: bookings.parentId }).from(bookings).where(eq(bookings.id, id));
      if (!seen) return fail(c, 404, "notFound", "There's nothing here.");
      await tx.select({ id: users.id }).from(users).where(eq(users.id, seen.userId)).for("update");
      const parent = seen.parentId ? await holdParent(tx, seen.parentId) : null;
      const [bk] = await tx.select().from(bookings).where(eq(bookings.id, id)).for("update");
      if (!bk) return fail(c, 404, "notFound", "There's nothing here.");
      if (bk.status !== "confirmed") return fail(c, 409, "notConfirmed", "This booking is already cancelled.");
      if (!rz) {
        const [paid] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.bookingId, id), eq(payments.status, "paid")));
        if (paid) return fail(c, 503, "paymentsOff", "Razorpay isn't set up on this server, so a paid booking can't be refunded.");
      }
      if (parent && !bk.admitted) await seatBack(tx, parent, id, at());
      else await tx.update(bookings).set({ status: "cancelled", cancelledAt: at(), link: null }).where(eq(bookings.id, id));
      const back = await refundPaid(tx, eq(payments.bookingId, id), b.reason, at());
      if (back.length || bk.teamName) await endClaims(tx, notify, id, at()); // the seats friends claimed off it go with the money, and a team's with its lead
      const [e] = await tx.select({ hostId: events.hostId }).from(events).where(eq(events.id, bk.eventId));
      await tx.insert(auditLog).values({ actorId, action: "bookings.cancel", reason: b.reason, targetUser: bk.userId, targetHost: e!.hostId, data: { bookingId: id, refundIds: back }, at: at() });
      return back;
    });
    if (done instanceof Response) return done;
    // After the answer; a refund that doesn't go is the poller's after 15 minutes.
    if (rz && done.length)
      void Promise.all(done.map((r) => sendRefund(db, rz, notify, r, now(), true))).catch(() => console.error("[refunds] after booking cancel", done.join(",")));
    await tellMoney("bookings", "bookings.cancel", b.reason, actorId);
    return c.json({ ok: true, refunded: done.length > 0 });
  });

  return app;
}
