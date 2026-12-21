import { and, asc, count, eq, gt, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { JoinWaitlist, MAX_WAITLISTS, type MyWaitlist, WAITLIST_CAP, WAITLIST_MAX, WAITLIST_MAX_AGED, type WaitlistJoined } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, events, eventWaitlist, hosts, ticketTypes } from "./db/schema.ts";
import { seatsTaken } from "./bookings.ts";
import { openable } from "./events/public.ts";
import { type SaleTier, salesClosed, seatFree, soldOut, waitlistShut } from "./events/rules.ts";
import { fail, invalid, isUuid, type Notify, parse, signedIn, type Env, type Tx } from "./http.ts";
import { reachOf } from "./notifications.ts";
import { mine } from "./saves.ts";

// The waitlist for full events (plan NB26; owner, 17 Dec 2026: every default accepted). A person joins a sold-out event's
// waitlist with how many tickets they want; when a seat frees, everyone on it hears once and the first to pay gets the
// seat. Nothing in booking, paying, refunds or payouts changes: seats are counted as the public read counts them.
// Play slots never use this waitlist; theirs is "Hear if it frees up" (slots/alerts.ts).
// ponytail: no rate limits here; they join the other writes when the API gets its per-account limits.

type Deps = { db: Db; secret: string; now?: () => number };

// Each ticket type of these events with its seats left, as the seat rule (events/rules.ts) reads them.
export async function saleTiers(q: Db | Tx, eventIds: string[]): Promise<Map<string, SaleTier[]>> {
  const out = new Map<string, SaleTier[]>(eventIds.map((id) => [id, []]));
  if (!eventIds.length) return out;
  const tiers = await q.select().from(ticketTypes).where(inArray(ticketTypes.eventId, eventIds));
  const sold = await seatsTaken(q, tiers.map((t) => t.id));
  for (const t of tiers) out.get(t.eventId)!.push({ left: t.quantity === null ? null : t.quantity - (sold.get(t.id) ?? 0), salesStartAt: t.salesStartAt, salesEndAt: t.salesEndAt });
  return out;
}

type No = { no: [400 | 404 | 409, string, string] };
const NO = {
  notFound: [404, "notFound", "There's nothing here."],
  cancelled: [409, "cancelled", "This event has been cancelled."],
  ended: [409, "ended", "This event has started."],
  closed: [409, "closed", "Booking has closed."],
  notFull: [409, "notFull", "Tickets are on sale. Book now."],
  booked: [409, "booked", "You already have a ticket"],
  tooOften: [409, "tooOften", `You're on ${MAX_WAITLISTS} waitlists already. Leave one first.`],
  full: [409, "full", "This waitlist is full."],
} satisfies Record<string, No["no"]>;
const no = (k: keyof typeof NO): No => ({ no: NO[k] });

export function waitlistRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  // Every write holds the person's row (saves.ts's mine), so it can't land after a deletion's scrub, and two joins at
  // once can't both pass the 5.
  const held = <R,>(c: Context, run: (tx: Tx) => Promise<R>) => mine(db, c, c.var.user.id, run);

  // GET /me/waitlist: your own rows, oldest first; nothing filtered, as the app syncs it.
  app.get("/me/waitlist", auth, async (c) => {
    const rows = await db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, c.var.user.id)).orderBy(asc(eventWaitlist.createdAt), asc(eventWaitlist.eventId));
    const body: MyWaitlist = { spots: rows.map((r) => ({ eventId: r.eventId, quantity: r.quantity, joinedAt: r.createdAt.toISOString(), alertedAt: r.alertedAt?.toISOString() ?? null })) };
    return c.json(body);
  });

  // PUT /me/waitlist/:eventId {quantity}: an upsert (plan NB26 WL1). Only while the event is sold out, before sales close
  // and before it starts, and not with a ticket already. Joining again changes the count (200) and isn't held to the
  // caps: 5 open waitlists a person, 1,000 people an event. `reach` says how the alert would find them.
  app.put("/me/waitlist/:eventId", auth, async (c) => {
    const id = c.req.param("eventId");
    if (!isUuid(id)) return fail(c, ...NO.notFound);
    const b = await parse(c, JoinWaitlist);
    if (!b) return invalid(c);
    const u = c.var.user.id;
    const at = new Date(now());
    const done = await held(c, async (tx) => {
      // An event you can't open is a 404, as saves answer, so a guessed id says nothing.
      const [e] = await tx
        .select({ id: events.id, status: events.status, startsAt: events.startsAt, minAge: events.minAge })
        .from(events)
        .innerJoin(hosts, eq(hosts.id, events.hostId))
        .where(and(eq(events.id, id), openable));
      if (!e) return no("notFound");
      // 1 to 10, only 1 on an 18+ or 21+ event (as Booking d14 will book it).
      const most = e.minAge ? WAITLIST_MAX_AGED : WAITLIST_MAX;
      if (b.quantity < 1 || b.quantity > most) return { no: [400, "badCount", e.minAge ? `Only 1 ticket on an ${e.minAge}+ event.` : `Pick 1 to ${most} tickets.`] } satisfies No;
      const shut = waitlistShut(e, (await saleTiers(tx, [e.id])).get(e.id)!, at.getTime());
      if (shut) return no(shut);
      const [ticket] = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.userId, u), eq(bookings.eventId, e.id), eq(bookings.status, "confirmed"))).limit(1);
      if (ticket) return no("booked");
      const [had] = await tx.select({ id: eventWaitlist.id }).from(eventWaitlist).where(and(eq(eventWaitlist.userId, u), eq(eventWaitlist.eventId, e.id)));
      if (!had) {
        // Open: on an event still ahead and not cancelled (the sweep takes the rest off within a minute).
        const [open] = await tx
          .select({ n: count() })
          .from(eventWaitlist)
          .innerJoin(events, eq(events.id, eventWaitlist.eventId))
          .where(and(eq(eventWaitlist.userId, u), eq(events.status, "published"), gt(events.startsAt, at)));
        if (open!.n >= MAX_WAITLISTS) return no("tooOften");
        // ponytail: two people joining at 999 can both pass by one; harmless at 1,000.
        const [on] = await tx.select({ n: count() }).from(eventWaitlist).where(eq(eventWaitlist.eventId, e.id));
        if (on!.n >= WAITLIST_CAP) return no("full");
      }
      const [row] = await tx
        .insert(eventWaitlist)
        .values({ userId: u, eventId: e.id, quantity: b.quantity, createdAt: at })
        .onConflictDoUpdate({ target: [eventWaitlist.userId, eventWaitlist.eventId], set: { quantity: b.quantity } })
        .returning({ quantity: eventWaitlist.quantity, made: sql<boolean>`xmax = 0` });
      return row!;
    });
    if (done instanceof Response) return done;
    if ("no" in done) return fail(c, ...done.no);
    const out: WaitlistJoined = { quantity: done.quantity, reach: await reachOf(db, u, "waitlistSeatsFree", at) };
    return c.json(out, done.made ? 201 : 200);
  });

  // DELETE /me/waitlist/:eventId: off the list; 204 whether or not they were on it.
  app.delete("/me/waitlist/:eventId", auth, async (c) => {
    const id = c.req.param("eventId");
    return held(c, async (tx) => {
      if (isUuid(id)) await tx.delete(eventWaitlist).where(and(eq(eventWaitlist.userId, c.var.user.id), eq(eventWaitlist.eventId, id)));
      return c.body(null, 204);
    });
  });

  return app;
}

// Who's waiting on an event and how many tickets they want: the host's stats (events/stats.ts).
export async function waitlistOf(q: Db | Tx, eventId: string) {
  const [r] = await q
    .select({ people: count(), tickets: sql<number>`coalesce(sum(${eventWaitlist.quantity}), 0)::int` })
    .from(eventWaitlist)
    .where(eq(eventWaitlist.eventId, eventId));
  return { people: r!.people, tickets: r!.tickets };
}

const DAY = 86_400_000;
const IST = 330 * 60_000; // India time, fixed UTC+5:30

// They now hold a ticket for the row's event (any type, confirmed).
const holds = sql`exists (select 1 from ${bookings} where ${bookings.userId} = ${eventWaitlist.userId} and ${bookings.eventId} = ${eventWaitlist.eventId} and ${bookings.status} = 'confirmed')`;

/**
 * The waitlist's sweep (plan NB26 WL2), every minute beside the slot alerts (server.ts). No hook on the paths that free a
 * seat (a holder's cancel of a free ticket, an approved refund ask, a staff refund or booking cancel, account deletion)
 * or add one (a host's seats or ticket type): it reads the seat rule (events/rules.ts) again each minute.
 * - Off the list: rows of events that have started or been cancelled, and of people who now hold a ticket.
 * - Seats free on a ticket type on sale: each armed row not alerted for the event this India day is alerted once,
 *   everyone at once (no count). Its conditional update (still armed) sends it once, so two sweeps at once send one,
 *   and the notify key (the event and the India day) makes a second send a no-op anyway.
 * - Full again: every row is armed again, so the next freeing alerts. Seats staying free never alert twice.
 * No alert for a cancelled event, one that has started, closed sales, or an event that can't be opened. One alert
 * failing is logged and never stops the rest (it's tried again next minute).
 */
export async function sweepWaitlist(db: Db, notify: Notify, now: number) {
  const at = new Date(now);
  await db.delete(eventWaitlist).where(inArray(eventWaitlist.eventId, db.select({ id: events.id }).from(events).where(or(eq(events.status, "cancelled"), lte(events.startsAt, at)))));
  await db.delete(eventWaitlist).where(holds);
  const waited = await db
    .select({ id: events.id, slug: events.slug, title: events.title, status: events.status, startsAt: events.startsAt })
    .from(events)
    .innerJoin(hosts, eq(hosts.id, events.hostId))
    .where(and(inArray(events.id, db.selectDistinct({ id: eventWaitlist.eventId }).from(eventWaitlist)), openable));
  if (!waited.length) return;
  const tiers = await saleTiers(db, waited.map((e) => e.id));
  const today = Math.floor((now + IST) / DAY) * DAY - IST; // this India day's midnight
  const day = new Date(today + IST).toISOString().slice(0, 10);
  const notToday = or(isNull(eventWaitlist.alertedAt), lt(eventWaitlist.alertedAt, new Date(today)));
  for (const e of waited) {
    const sale = tiers.get(e.id)!;
    if (e.status !== "published" || !e.startsAt || e.startsAt <= at || salesClosed(sale, now)) continue;
    if (soldOut(sale, now)) {
      await db.update(eventWaitlist).set({ armed: true }).where(and(eq(eventWaitlist.eventId, e.id), eq(eventWaitlist.armed, false)));
      continue;
    }
    if (!seatFree(sale, now)) continue;
    const due = await db.select({ id: eventWaitlist.id, userId: eventWaitlist.userId }).from(eventWaitlist).where(and(eq(eventWaitlist.eventId, e.id), eq(eventWaitlist.armed, true), notToday));
    for (const w of due) {
      try {
        await db.transaction(async (tx) => {
          const [sent] = await tx
            .update(eventWaitlist)
            .set({ armed: false, alertedAt: at })
            .where(and(eq(eventWaitlist.id, w.id), eq(eventWaitlist.armed, true), notToday, sql`not ${holds}`))
            .returning({ id: eventWaitlist.id });
          if (!sent) return;
          // The slug opens Book in the app and on the web; the id is the event's for the record.
          await notify({ to: { userId: w.userId }, kind: "waitlistSeatsFree", data: { eventId: e.id, slug: e.slug, title: e.title }, key: `${e.id}:${day}` }, tx);
        });
      } catch (err) {
        console.error(`[waitlist] ${w.id}`, err);
      }
    }
  }
}
