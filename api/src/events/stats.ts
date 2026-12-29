import { and, asc, count, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { type EventStats, type HostStats, LOVE_TAGS, type LoveTag, type SalesMoment } from "@orbit/contract";
import type { Deps } from "../auth/routes.ts";
import type { Db } from "../db/index.ts";
import { announcements, bookings, eventLoves, events, eventWaitlist, follows, payments, saves, ticketTypes, users } from "../db/schema.ts";
import { type Env, fail, signedIn } from "../http.ts";
import { cancelCharge, DAY, earningsOf, IST, indiaMidnight, refundsOf, saleMoney } from "../payments/galaxy.ts";
import { eventAs, teamOf } from "../roles/access.ts";
import { doorClosed, LEAD_TOO } from "../roles/rules.ts";
import { counted } from "../saves.ts";
import { canLove, LOVED_FLOOR } from "./public.ts";

// A host's and an event's numbers for its Admins (Console: Home and the event's page), worked out on the server.
// Days are India days, keyed "YYYY-MM-DD". Tickets are confirmed bookings on the day booked (a later cancel drops
// out of that day), the same set as EventRow.sold. Earnings are each ticket sale's (saleMoney) on the day its ticket was
// given, so a refund lowers the day sold on, never the day refunded. Slot money isn't here: it's venueEarningsOf's.

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const keyOf = (t: number) => new Date(t + IST).toISOString().slice(0, 10);
export const dayOf = sql<string>`(${bookings.createdAt} at time zone 'Asia/Kolkata')::date::text`;
const hourOf = sql<number>`extract(hour from ${bookings.createdAt} at time zone 'Asia/Kolkata')::int`;
const SPAN = 84; // 12 weeks of days back from today, today included

// ponytail: reads every ticket sale of the last 84 days per call; keep daily totals as rows when a host sells tens of thousands.
export async function hostStats(db: Db, hostId: string, now: number): Promise<HostStats> {
  const today = indiaMidnight(now);
  const from = new Date(today - (SPAN - 1) * DAY), to = new Date(today + DAY);
  const tickets = new Array<number>(SPAN).fill(0), earned = new Array<number>(SPAN).fill(0); // by days ago, 0 = today
  const ago = (key: string) => Math.round((today - (Date.parse(key) - IST)) / DAY);
  const sold = await db
    .select({ day: dayOf, hour: hourOf, n: sql<number>`sum(${bookings.quantity})::int` })
    .from(bookings)
    .innerJoin(events, eq(events.id, bookings.eventId))
    .where(and(eq(events.hostId, hostId), eq(bookings.status, "confirmed"), gte(bookings.createdAt, from), lt(bookings.createdAt, to)))
    .groupBy(dayOf, hourOf);
  const hours = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const r of sold) {
    const k = ago(r.day);
    tickets[k]! += r.n;
    if (k < 28) hours[(new Date(r.day).getUTCDay() + 6) % 7]![r.hour]! += r.n; // the day's own weekday, Monday first
  }
  // Ticket sales that gave a ticket (tally's rule), on the day the booking was made.
  const sales = await db
    .select({ p: payments, at: bookings.createdAt })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(and(eq(payments.kind, "ticket"), eq(payments.hostId, hostId), isNotNull(payments.bookingId), gte(bookings.createdAt, from), lt(bookings.createdAt, to)));
  const back = await refundsOf(db, sales.map((s) => s.p.id));
  for (const { p, at } of sales) earned[Math.floor((today - indiaMidnight(at.getTime())) / DAY)]! += saleMoney(p, back.get(p.id)).earnings;

  const sum = (a: number[], i: number, j: number) => a.slice(i, j).reduce((x, n) => x + n, 0);
  const both = (i: number, j: number) => ({ tickets: sum(tickets, i, j), earningsPaise: sum(earned, i, j) });
  const weekFrom = new Date(today - 6 * DAY).toISOString();
  const [f] = await db
    .select({ n: sql<number>`count(*)::int`, fresh: sql<number>`(count(*) filter (where ${follows.createdAt} >= ${weekFrom}::timestamptz))::int` })
    .from(follows)
    .where(eq(follows.hostId, hostId));
  const [s] = await db
    .select({ n: sql<number>`count(*)::int`, fresh: sql<number>`(count(*) filter (where ${saves.savedAt} >= ${weekFrom}::timestamptz))::int` })
    .from(saves)
    .innerJoin(events, eq(events.id, saves.eventId))
    .innerJoin(users, eq(users.id, saves.userId))
    .where(and(eq(events.hostId, hostId), counted(new Date(now))));
  return {
    week: both(0, 7),
    lastWeek: both(7, 14),
    days: Array.from({ length: 30 }, (_, i) => 29 - i).map((k) => ({ day: keyOf(today - k * DAY), tickets: tickets[k]!, earningsPaise: earned[k]! })),
    lastDays: both(30, 60),
    hours,
    weeks: Array.from({ length: 12 }, (_, i) => 11 - i).map((w) => ({ from: keyOf(today - (7 * w + 6) * DAY), earningsPaise: sum(earned, 7 * w, 7 * w + 7) })),
    followers: f!.n, newFollowers: f!.fresh,
    saves: s!.n, newSaves: s!.fresh,
  };
}

type Ev = Pick<typeof events.$inferSelect, "id" | "status" | "publishedAt" | "endsAt">;

// API35: Loved it as the host's totals, by the public totals' people rule (canLove) for both numbers, so people <= of; a
// private or link-only event counts here too. Every account checked in, once however many bookings it has, with its love if
// any. Only once the door has closed: until then the host can undo one person's check-in and read their answer from what
// drops out. So the event's lead, whose seat ends with the door, never sees it. Only aggregates leave the
// database; a stored tag no longer in LOVE_TAGS isn't asked for.
async function lovedOf(db: Db, event: Ev, now: number): Promise<EventStats["loved"]> {
  if (event.status !== "published" || !doorClosed(event, now)) return null;
  const tags = LOVE_TAGS.map((t) => sql`count(*) filter (where ${t.id} = any(${eventLoves.tags}))::int as ${sql.identifier(t.id)}`);
  const [r] = (await db.execute(sql`select count(*)::int as "of", count(${eventLoves.userId})::int as people, ${sql.join(tags, sql`, `)}
      from ${events} join ${users} on ${canLove(new Date(now).toISOString())}
        left join ${eventLoves} on ${eventLoves.eventId} = ${events.id} and ${eventLoves.userId} = ${users.id}
      where ${events.id} = ${event.id}`)) as unknown as (Record<LoveTag, number> & { of: number; people: number })[];
  const { of, people, ...by } = r!;
  return people >= LOVED_FLOOR ? { people, of, tags: by } : null;
}

export async function eventStats(db: Db, event: Ev, now: number): Promise<EventStats> {
  const confirmed = and(eq(bookings.eventId, event.id), eq(bookings.status, "confirmed"));
  const perDay = await db.select({ day: dayOf, n: sql<number>`sum(${bookings.quantity})::int` }).from(bookings).where(confirmed).groupBy(dayOf);
  const n = new Map(perDay.map((r) => [r.day, r.n]));
  // From sales opening (published, or the first booking if earlier) to today, or to the end once it has ended.
  const first = [...n.keys()].sort()[0];
  const opened = Math.min(event.publishedAt?.getTime() ?? Infinity, first ? Date.parse(first) - IST : Infinity);
  const last = indiaMidnight(event.endsAt && event.endsAt.getTime() <= now ? event.endsAt.getTime() : now);
  const days: EventStats["days"] = [];
  if (opened !== Infinity) for (let d = indiaMidnight(opened); d <= last; d += DAY) days.push({ day: keyOf(d), tickets: n.get(keyOf(d)) ?? 0 });

  const per = await db
    .select({ id: bookings.ticketTypeId, n: sql<number>`sum(${bookings.quantity})::int` })
    .from(bookings)
    .where(confirmed)
    .groupBy(bookings.ticketTypeId);
  const byType = new Map(per.map((r) => [r.id, r.n]));
  const typeRows = await db.select().from(ticketTypes).where(eq(ticketTypes.eventId, event.id)).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt));
  const types = typeRows.map((t) => ({ id: t.id, name: t.name, sold: byType.get(t.id) ?? 0, quantity: t.quantity }));

  const sent = await db.select({ at: announcements.createdAt }).from(announcements).where(eq(announcements.eventId, event.id));
  const moments: SalesMoment[] = [
    ...sent.map((a) => ({ at: a.at.toISOString(), kind: "update" as const })),
    ...typeRows.flatMap((t) => (t.salesEndAt && t.salesEndAt.getTime() <= now ? [{ at: t.salesEndAt.toISOString(), kind: "ended" as const, name: t.name }] : [])),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  // What a cancel sends back now (refundPaid): each paid payment less what's been asked back on it (askedBack's rule,
  // which refundsOf shares). A partial refund leaves a payment paid: as in saleMoney, it counts against the price first
  // and the rest against the fee on top, so prices + fees = back.
  const paidRows = await db.select().from(payments).where(and(eq(payments.eventId, event.id), eq(payments.status, "paid")));
  const asked = await refundsOf(db, paidRows.map((p) => p.id));
  const paid = { tickets: 0, pricesPaise: 0, buyerFeesPaise: 0, backPaise: 0 };
  for (const p of paidRows) {
    const n = asked.get(p.id)?.n ?? 0, price = p.unitPricePaise * p.quantity;
    const back = Math.max(0, p.amountPaise - n), prices = price - Math.min(n, price);
    paid.tickets += p.quantity;
    paid.pricesPaise += prices;
    paid.buyerFeesPaise += back - prices;
    paid.backPaise += back;
  }
  // B50: what the cancel would charge the host and leave it, worked out as the cancel then writes it (cancelCharge).
  const earningsPaise = (await earningsOf(db, { eventIds: [event.id] }, new Date(now)))[0]?.earningsPaise ?? 0;
  const money = { earningsPaise, chargePaise: cancelCharge(paidRows, asked), earningsAfterPaise: earningsPaise - paid.backPaise };
  const [w] = await db.select({ people: count(), tickets: sql<number>`coalesce(sum(${eventWaitlist.quantity}), 0)::int` }).from(eventWaitlist).where(eq(eventWaitlist.eventId, event.id));
  return { days, moments, types, paid: { ...paid, ...money }, waitlist: w!, loved: await lovedOf(db, event, now) };
}

export function statsRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);

  // GET /hosts/:id/stats: the host's Admins, as its money.
  app.get("/hosts/:id/stats", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    return t?.mine.role === "admin" ? c.json(await hostStats(db, t.host.id, now())) : nothing(c);
  });

  // GET /events/:id/stats: its host's Admins and its Event lead (B11), whose page draws its sales a day and tickets.
  app.get("/events/:id/stats", auth, async (c) => {
    const t = await eventAs(db, c.req.param("id"), c.var.user.id, now(), LEAD_TOO);
    return t ? c.json(await eventStats(db, t.event, now())) : nothing(c);
  });

  return app;
}
