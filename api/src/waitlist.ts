import { and, count, desc, eq, gt, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { JoinWaitlist, type MyWaitlist, type WaitlistJoined } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, events, eventWaitlist, hosts } from "./db/schema.ts";
import { cards, openable } from "./events/public.ts";
import { salesNow } from "./events/rules.ts";
import { fail, isUuid, parse, signedIn, type Env, type Tx } from "./http.ts";
import { reachOf } from "./notifications.ts";
import { mine } from "./saves.ts";

// The waitlist of a sold-out event (NB26; owner accepted all, 17 Dec 2026): every event has one, no host switch. When a
// seat frees, everyone on it hears once and the first to pay gets it: no hold, no place in a queue.

type Deps = { db: Db; secret: string; now?: () => number };

// ponytail: guesses, against one account on every list and one list telling a whole city.
export const MAX_WAITING = 5;
export const WAITLIST_FULL = 1_000;

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
// Still waiting: the event is ahead and on. The sweep deletes the rest within a minute.
const waiting = (userId: string, now: number) => and(eq(eventWaitlist.userId, userId), eq(events.status, "published"), gt(events.startsAt, new Date(now)));

export function waitlistRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);

  // PUT /me/waitlist/:eventId {quantity}: joining again changes how many, and isn't held to either cap. The person's row
  // is held throughout (mine), so two joins at once can't both pass their own cap.
  app.put("/me/waitlist/:eventId", auth, async (c) => {
    const id = c.req.param("eventId");
    if (!isUuid(id)) return nothing(c);
    const b = await parse(c, JoinWaitlist);
    if (!b) return fail(c, 400, "badCount", "Pick how many, from 1 to 10.");
    const u = c.var.user;
    const no = (error: string, message: string) => fail(c, 409, error, message);
    const done = await mine(db, c, u.id, async (tx) => {
      const [e] = await tx
        .select({ status: events.status, startsAt: events.startsAt, minAge: events.minAge })
        .from(events)
        .innerJoin(hosts, eq(hosts.id, events.hostId))
        .where(and(eq(events.id, id), openable));
      if (!e) return nothing(c);
      if (e.status === "cancelled") return no("cancelled", "This event has been cancelled.");
      if (!e.startsAt || e.startsAt.getTime() <= now()) return no("ended", "This event has started.");
      const [card] = await cards(tx, { where: eq(events.id, id), order: [] });
      const sales = salesNow(card!.tiers, now());
      if (sales === "closed") return no("closed", "Booking has closed");
      if (sales !== "full") return no("notFull", sales === "free" ? "Tickets are on sale. Book now." : "It isn't sold out: more tickets go on sale later.");
      const [has] = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.userId, u.id), eq(bookings.eventId, id), eq(bookings.status, "confirmed"))).limit(1);
      if (has) return no("booked", "You already have a ticket");
      const most = e.minAge ? 1 : Math.max(...card!.tiers.filter((t) => !t.salesEndAt || Date.parse(t.salesEndAt) > now()).map((t) => t.perPersonLimit));
      if (b.quantity > most) return fail(c, 400, "badCount", most === 1 ? "This event is 1 ticket each." : `You can ask for up to ${most}.`);
      const [had] = await tx.select({ id: eventWaitlist.id }).from(eventWaitlist).where(and(eq(eventWaitlist.userId, u.id), eq(eventWaitlist.eventId, id)));
      if (!had) {
        const [open] = await tx.select({ n: count() }).from(eventWaitlist).innerJoin(events, eq(events.id, eventWaitlist.eventId)).where(waiting(u.id, now()));
        if (open!.n >= MAX_WAITING) return no("tooOften", `You're on ${MAX_WAITING} waitlists already. Leave one first.`);
        // One join at a time per event, so the count holds. An advisory lock, not the event's row, whose lock order is
        // seatCheck's (bookings.ts).
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`waitlist:${id}`}))`);
        const [on] = await tx.select({ n: count() }).from(eventWaitlist).where(eq(eventWaitlist.eventId, id));
        if (on!.n >= WAITLIST_FULL) return no("full", "This waitlist is full.");
      }
      // It's full right now, so a row told of an earlier seat is armed again, as the sweep would.
      await tx
        .insert(eventWaitlist)
        .values({ userId: u.id, eventId: id, quantity: b.quantity, createdAt: new Date(now()) })
        .onConflictDoUpdate({ target: [eventWaitlist.userId, eventWaitlist.eventId], set: { quantity: b.quantity, armed: true } });
      const body: WaitlistJoined = { quantity: b.quantity, reach: await reachOf(tx, u, "waitlistSeatsFree", new Date(now())) };
      return body;
    });
    return done instanceof Response ? done : c.json(done);
  });

  // DELETE /me/waitlist/:eventId: off it, whether or not they were on it.
  app.delete("/me/waitlist/:eventId", auth, async (c) => {
    const id = c.req.param("eventId");
    if (isUuid(id)) await db.delete(eventWaitlist).where(and(eq(eventWaitlist.userId, c.var.user.id), eq(eventWaitlist.eventId, id)));
    return c.body(null, 204);
  });

  app.get("/me/waitlist", auth, async (c) => {
    const body: MyWaitlist = {
      waitlist: await db
        .select({ eventId: eventWaitlist.eventId, quantity: eventWaitlist.quantity })
        .from(eventWaitlist)
        .innerJoin(events, eq(events.id, eventWaitlist.eventId))
        .where(waiting(c.var.user.id, now()))
        .orderBy(desc(eventWaitlist.createdAt)),
    };
    return c.json(body);
  });

  return app;
}
