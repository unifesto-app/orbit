import { and, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type ClaimOffer, oldEnough, TicketLink, tooYoungSays } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, events, ticketTypes, users } from "./db/schema.ts";
import { ticketsOf, token, tokens } from "./bookings.ts";
import { cards } from "./events/public.ts";
import { fail, invalid, isUuid, type Env, type Notify, parse, signedIn, type Tx } from "./http.ts";
import { mine } from "./saves.ts";
import { onTeam, runsIt } from "./teams.ts";
import { claimable, firstName, holdParent, priceOf, seatBack } from "./seats.ts";

// Claim links and passing a ticket on (Booking doc: Groups, Pass a ticket on; APP16). A holder's link
// (heyorbit.in/claim/<link>) gives whoever opens it and signs in a ticket of their own: a seat off a booking for several,
// which then admits one fewer, or the whole of a free ticket for one. Seats nobody claims stay with the booker. The link
// is never logged: it goes in a body, and the web's access log masks the page's path (deploy/Caddyfile).
// Notices go once the change commits: written inside, they'd wait on the other person's row, which that person's own
// tap may hold while it waits on this booking.
// ponytail: the host can't turn passing on off yet (the doc's "when the host allows it"); an event setting when one asks.

type Deps = { db: Db; notify: Notify; secret: string; now?: () => number };
type Row = typeof bookings.$inferSelect;
type Ev = typeof events.$inferSelect;

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const GONE = "This link isn't open any more. If you claimed it, the ticket is in your Tickets."; // its answer may have been lost
const over = (e: Pick<Ev, "status" | "endsAt">, now: number) => e.status !== "published" || !e.endsAt || e.endsAt.getTime() <= now;

export function claimsRoutes({ db, notify, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const cap = bodyLimit({ maxSize: 1024, onError: (c) => invalid(c) });
  const at = () => new Date(now());
  const one = async (row: Row) => (await ticketsOf(db, [row], now()))[0]!;
  const tell = (n: Parameters<Notify>[0]) => notify(n).catch(() => console.error(`[claims] not told: ${n.kind}`));
  const nameOf = async (q: Db | Tx, id: string) => (await q.select({ name: users.name }).from(users).where(eq(users.id, id)))[0]?.name ?? null;
  const eventOf = async (q: Db | Tx, id: string) => (await q.select().from(events).where(eq(events.id, id)))[0]!;
  // A booking of the person's own, held with its event.
  const own = async (c: Context<Env>, tx: Tx) => {
    const id = c.req.param("id") ?? "";
    if (!isUuid(id)) return null;
    const [seen] = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id)));
    return seen ? { row: await holdParent(tx, id) } : null;
  };

  // POST /me/tickets/:id/claim-link: the ticket with its link open; one already open is kept.
  app.post("/me/tickets/:id/claim-link", auth, async (c) => {
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const b = await own(c, tx);
      if (!b) return nothing(c);
      if (!b.row) return fail(c, 409, "notNow", "This ticket is cancelled.");
      if (over(await eventOf(tx, b.row.eventId), now())) return fail(c, 409, "ended", "This event is over.");
      if (b.row.claimLink) return b.row;
      const price = await priceOf(tx, b.row);
      if (b.row.names.length) return fail(c, 409, "named", "Everyone on this ticket is named, so it has no link to share.");
      if (!claimable(b.row, price))
        return b.row.teamName ? fail(c, 409, "teamSeat", "A team's seat can't be passed on.") : b.row.admitted > 0 ? fail(c, 409, "checkedIn", "This ticket has been used, so it can't be passed on.") : fail(c, 409, "notFree", b.row.couponId ? "A ticket from a code can't be passed on." : "A paid ticket can't be passed on.");
      return (await tx.update(bookings).set({ claimLink: token() }).where(eq(bookings.id, b.row.id)).returning())[0]!;
    });
    return done instanceof Response ? done : c.json(await one(done));
  });

  // DELETE /me/tickets/:id/claim-link: the link stops working; seats already claimed stay claimed.
  app.delete("/me/tickets/:id/claim-link", auth, async (c) => {
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const b = await own(c, tx);
      if (!b) return nothing(c);
      if (!b.row) return fail(c, 409, "notNow", "This ticket is cancelled.");
      return (await tx.update(bookings).set({ claimLink: null }).where(eq(bookings.id, b.row.id)).returning())[0]!;
    });
    return done instanceof Response ? done : c.json(await one(done));
  });

  // POST /me/tickets/:id/claims/:seat/take-back: a claimed seat nobody has used comes back to the booker, and the link
  // stops, so the same person can't claim it again.
  app.post("/me/tickets/:id/claims/:seat/take-back", auth, async (c) => {
    const seat = c.req.param("seat");
    if (!isUuid(seat)) return nothing(c);
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const b = await own(c, tx);
      if (!b) return nothing(c);
      if (!b.row) return fail(c, 409, "notNow", "This ticket is cancelled.");
      const [s] = await tx.select().from(bookings).where(and(eq(bookings.id, seat), eq(bookings.parentId, b.row.id), eq(bookings.status, "confirmed"))).for("update");
      if (!s) return nothing(c);
      if (s.admitted > 0) return fail(c, 409, "checkedIn", "They've checked in, so this seat can't be taken back.");
      const e = await eventOf(tx, s.eventId);
      if (over(e, now())) return fail(c, 409, "ended", "This event is over.");
      await seatBack(tx, b.row, s.id, at(), true);
      return { id: b.row.id, seat: s, title: e.title };
    });
    if (done instanceof Response) return done;
    await tell({ to: { userId: done.seat.userId }, kind: "seatTakenBack", data: { eventId: done.seat.eventId, title: done.title }, key: `seat:${done.seat.id}` });
    return c.json(await one((await db.select().from(bookings).where(eq(bookings.id, done.id)))[0]!));
  });

  // What a link gives now, unlocked: null once it's closed, used up, or its event is over.
  const openLink = async (link: string) => {
    const [r] = await db
      .select({ b: bookings, e: events, tier: { name: ticketTypes.name, pricePaise: ticketTypes.pricePaise } })
      .from(bookings)
      .innerJoin(events, eq(events.id, bookings.eventId))
      .innerJoin(ticketTypes, eq(ticketTypes.id, bookings.ticketTypeId))
      .where(eq(bookings.claimLink, link));
    return r && !over(r.e, now()) && claimable(r.b, r.tier.pricePaise) ? r : null;
  };

  // POST /public/claim {link}: what the link gives, before signing in, for heyorbit.in/claim/<link> and the app. The
  // holder's first name only.
  app.post("/public/claim", cap, async (c) => {
    c.header("cache-control", "no-store");
    const b = await parse(c, TicketLink);
    const r = b && (await openLink(b.link));
    if (!r) return fail(c, 404, "notFound", GONE);
    const [event] = await cards(db, { where: eq(events.id, r.e.id), order: [] });
    const out: ClaimOffer = { from: firstName(await nameOf(db, r.b.userId)), whole: r.b.quantity === 1, ticketType: { name: r.tier.name }, minAge: r.e.minAge, event: event!, team: r.b.teamName };
    return c.json(out);
  });

  // POST /me/claims {link}: a ticket of the person's own. The checks of booking that ticket (Booking doc): one booking of
  // the type (of the event, at 18+ and 21+), and the event's age. Locks: the person (mine), the event, then the booking, under which the seats still to
  // claim are counted, so two people on the last one never both get it.
  app.post("/me/claims", cap, auth, async (c) => {
    const b = await parse(c, TicketLink);
    if (!b) return fail(c, 404, "notFound", GONE);
    const userId = c.var.user.id;
    const done = await mine(db, c, userId, async (tx) => {
      const gone = () => fail(c, 404, "notFound", GONE);
      const [seen] = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.claimLink, b.link));
      const from = seen && (await holdParent(tx, seen.id));
      if (!from || from.claimLink !== b.link) return gone();
      const e = await eventOf(tx, from.eventId);
      if (over(e, now()) || !claimable(from, await priceOf(tx, from))) return gone();
      if (from.userId === userId) return fail(c, 409, "yours", "This is your own link. Send it to a friend.");
      const held = await tx.select().from(bookings).where(and(eq(bookings.userId, userId), eq(bookings.eventId, from.eventId), eq(bookings.status, "confirmed")));
      const had = held.find((h) => h.parentId === from.id);
      if (had) return { seat: had, to: null, whole: false, title: e.title }; // claimed already, its answer lost
      if (held.some((h) => e.minAge || h.ticketTypeId === from.ticketTypeId)) return fail(c, 409, "booked", "You already have a ticket for this.");
      if (from.teamName) {
        if (await runsIt(tx, e.id, userId, now())) return fail(c, 409, "runsIt", "You're running this hackathon, so you can't be on a team.");
        if (await onTeam(tx, e.id, userId)) return fail(c, 409, "onTeam", "You're already on a team here. Leave it first to join this one.");
      }
      if (e.minAge) {
        const [u] = await tx.select({ dob: users.dob }).from(users).where(eq(users.id, userId));
        if (!oldEnough(u!.dob, e.minAge, now())) return fail(c, 403, "tooYoung", tooYoungSays(e.minAge));
      }
      const whole = from.quantity === 1;
      // Booked when the booking was, and from where, so the host's sales by day and source don't move with a claim.
      const [seat] = await tx
        .insert(bookings)
        .values({
          userId, eventId: from.eventId, ticketTypeId: from.ticketTypeId, quantity: 1, source: from.source, ...tokens(), createdAt: from.createdAt,
          couponId: from.couponId, // its use of the code goes with the seat (EVENT19)
          teamName: from.teamName, parentId: whole ? from.parentId : from.id, // a claimed seat passed on can still go back to the booker
        })
        .returning();
      const next = { ...from, quantity: from.quantity - 1 };
      await tx
        .update(bookings)
        .set(
          whole
            ? { status: "cancelled", cancelledAt: at(), link: null, claimLink: null, passedTo: seat!.id, answers: [] } // the new holder gives their own (EVENT18)
            : { quantity: next.quantity, ...(next.quantity > 1 && claimable(next, 0) ? {} : { claimLink: null }) }, // never on to the booker's own seat
        )
        .where(eq(bookings.id, from.id));
      const booker = whole && from.parentId ? (await tx.select({ userId: bookings.userId }).from(bookings).where(and(eq(bookings.id, from.parentId), eq(bookings.status, "confirmed"))))[0] : undefined;
      return { seat: seat!, to: from.userId, booker: booker?.userId, whole, title: e.title };
    });
    if (done instanceof Response) return done;
    if (!done.to) return c.json(await one(done.seat));
    const n = { data: { eventId: done.seat.eventId, title: done.title, name: await nameOf(db, userId) }, key: `seat:${done.seat.id}` };
    await tell({ to: { userId: done.to }, kind: done.whole ? "ticketPassed" : "seatClaimed", ...n });
    // A friend's seat passed on again: its booker sees a new name.
    if (done.booker && done.booker !== userId) await tell({ to: { userId: done.booker }, kind: "seatClaimed", ...n });
    return c.json(await one(done.seat), 201);
  });

  return app;
}
