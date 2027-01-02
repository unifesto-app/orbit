import { and, asc, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type DoorPage, type DoorSale, type DoorTickets, feeTerms, NewDoorSale, questionsFor, TicketLink } from "@orbit/contract";
import type { Store } from "./auth/store.ts";
import { seatsTaken, token } from "./bookings.ts";
import { atDoor, doorOf, doorShut, REFUSED } from "./checkin.ts";
import type { Db } from "./db/index.ts";
import { bookings, doorSales, events, hosts, payments, ticketTypes, users } from "./db/schema.ts";
import { DOOR_OPEN_FOR, DOOR_PAY_FOR, over, stateFor } from "./door.ts";
import { cards, openable } from "./events/public.ts";
import { fail, invalid, isUuid, maybeSignedIn, type Notify, parse, signedIn } from "./http.ts";
import { scrub } from "./instrument.ts";
import type { Razorpay } from "./payments/razorpay.ts";
import { breakdownOf, reasonOf, settleAndSend } from "./payments/routes.ts";
import type { StaffEnv } from "./roles/access.ts";
import { doorClosed } from "./roles/rules.ts";
import { askNames, firstName } from "./seats.ts";
import { isTeam } from "./teams.ts";

// The Door's side of a walk-in paying on their own phone (EVENT15; door.ts), and what the QR's page reads.

type Deps = { db: Db; store: Store; notify: Notify; secret: string; razorpay?: Razorpay; now?: () => number; festNames?: boolean };
type Row = typeof doorSales.$inferSelect;

const HOUR = 3600_000;
const AN_HOUR = 60; // QRs a person makes
const ASK_AFTER = 20_000; // an order's age before the Door's read asks Razorpay about it
const ASK_EVERY = 10_000;
const ASK_UNTIL = DOOR_PAY_FOR + 5 * 60_000; // from when the QR was made; the poller goes on
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

export function doorRoutes({ db, store, notify, secret, razorpay: rz, now = Date.now, festNames }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const door = doorOf(db, now);

  // The newest order on a QR: the one its walk-in is paying.
  const orderOn = async (id: string) => (await db.select().from(payments).where(eq(payments.doorSaleId, id)).orderBy(desc(payments.createdAt)).limit(1))[0];

  // A QR as the Door reads it. Read without locks: one settling meanwhile reads right at the next read.
  // Null once it went with its ticket type.
  const saleOut = async (id: string): Promise<DoorSale | null> => {
    const [r] = await db
      .select({ s: doorSales, e: events, h: hosts, tier: ticketTypes, payer: users.name })
      .from(doorSales)
      .innerJoin(events, eq(events.id, doorSales.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .innerJoin(ticketTypes, eq(ticketTypes.id, doorSales.ticketTypeId))
      .leftJoin(users, eq(users.id, doorSales.userId))
      .where(eq(doorSales.id, id));
    if (!r) return null;
    const { s, e, h, tier } = r;
    const p = await orderOn(s.id);
    const [b] = s.bookingId ? await db.select().from(bookings).where(eq(bookings.id, s.bookingId)) : [];
    const base = {
      id: s.id, link: s.link, ticketType: { id: tier.id, name: tier.name }, quantity: s.quantity,
      breakdown: p ? breakdownOf(p) : tier.pricePaise ? breakdownOf(feeTerms(tier.pricePaise, s.quantity, h.feePlan, h.feeIncluded)) : null,
    };
    const payer = firstName(r.payer);
    if (b?.status === "confirmed") return { ...base, state: "paid", guest: atDoor(b, r.payer) };
    // Its money went back: no seat, too late, or the ticket was cancelled since.
    if (p && (p.status === "refundPending" || p.status === "refunded")) return { ...base, state: "refunded", payer, reason: await reasonOf(db, p.id) };
    if (b || over(s, now(), DOOR_PAY_FOR) || (!s.userId && (e.status !== "published" || h.status !== "live" || doorClosed(e, now())))) return { ...base, state: "ended" };
    if (!s.userId) return { ...base, state: "waiting" };
    return { ...base, state: p?.status === "failed" ? "failed" : "paying", payer };
  };

  const answer = async (c: Context, id: string, status: 200 | 201 = 200) => {
    const out = await saleOut(id);
    return out ? c.json(out, status) : nothing(c);
  };

  // GET /hosts/:hostId/events/:eventId/door-tickets: what a walk-in can take. A type whose online sales have ended is in; one
  // not on sale yet, or a hackathon team's, isn't.
  app.get("/hosts/:hostId/events/:eventId/door-tickets", auth, async (c) => {
    const t = await door(c, c.req.param("eventId"), false);
    if (t instanceof Response) return t;
    const { event: e, host: h } = t;
    const tiers = (await db.select().from(ticketTypes).where(eq(ticketTypes.eventId, e.id)).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt)))
      .filter((k) => !isTeam(e, k) && (!k.salesStartAt || k.salesStartAt.getTime() <= now()));
    const sold = await seatsTaken(db, tiers.map((k) => k.id));
    const out: DoorTickets = {
      tickets: tiers.map((k) => ({
        id: k.id, name: k.name, pricePaise: k.pricePaise, max: e.minAge ? 1 : k.perPersonLimit,
        left: k.quantity === null ? null : Math.max(0, k.quantity - (sold.get(k.id) ?? 0)),
      })),
      feePlan: h.feePlan, feeIncluded: h.feeIncluded, minAge: e.minAge,
    };
    return c.json(out);
  });

  // POST /hosts/:hostId/events/:eventId/door-sales {ticketTypeId, quantity}: a QR. Seats other walk-ins are paying for count
  // here, so two QRs for the last seat aren't made; online buyers can still get there first.
  app.post("/hosts/:hostId/events/:eventId/door-sales", auth, async (c) => {
    const b = await parse(c, NewDoorSale);
    if (!b) return invalid(c);
    const t = await door(c, c.req.param("eventId"), true);
    if (t instanceof Response) return t;
    const userId = c.var.user.id;
    const made = await db.transaction(async (tx) => {
      // The row names who made it. Taken here, before the event: their own booking or pay holds them (mine) as it waits for it.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("key share");
      const [r] = await tx.select({ e: events, h: hosts }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(eq(events.id, t.event.id)).for("share", { of: [events, hosts] });
      if (!r) return nothing(c);
      const { e, h } = r;
      if (e.status === "cancelled") return fail(c, 409, "cancelled", "This event has been cancelled.");
      if (e.status !== "published") return fail(c, 409, "notPublished", "This event isn't published yet.");
      if (h.status !== "live") return fail(c, 409, "hostClosed", "This host isn't taking bookings right now.");
      const shut = doorShut(e, now());
      if (shut) return fail(c, 409, shut, REFUSED[shut]);
      const [tier] = await tx.select().from(ticketTypes).where(and(eq(ticketTypes.id, b.ticketTypeId), eq(ticketTypes.eventId, e.id))).for("update");
      if (!tier) return nothing(c);
      if (isTeam(e, tier)) return fail(c, 409, "teamTicket", "Team tickets aren't sold at the door.");
      if (tier.salesStartAt && tier.salesStartAt.getTime() > now()) return fail(c, 409, "notOpen", "This ticket isn't on sale yet.");
      if (e.minAge && b.quantity > 1) return fail(c, 409, "tooMany", "This event is 1 ticket each.");
      if (b.quantity > tier.perPersonLimit) return fail(c, 409, "tooMany", `Up to ${tier.perPersonLimit} of these at a time.`);
      if (tier.quantity !== null) {
        const left = tier.quantity - ((await seatsTaken(tx, [tier.id])).get(tier.id) ?? 0);
        if (left < b.quantity) return fail(c, 409, "fewLeft", left <= 0 ? "Sold out" : `Only ${left} left`, { left: Math.max(left, 0) });
        const [others] = await tx
          .select({ n: sql<number>`coalesce(sum(${doorSales.quantity}), 0)::int` })
          .from(doorSales)
          .where(
            and(
              eq(doorSales.ticketTypeId, tier.id), isNull(doorSales.closedAt), isNull(doorSales.bookingId),
              or(
                and(isNull(doorSales.userId), gt(doorSales.createdAt, new Date(now() - DOOR_OPEN_FOR))),
                // Taken: only while their newest order for this ticket is on it (not since moved to another QR) and hasn't gone back.
                and(
                  isNotNull(doorSales.userId), gt(doorSales.createdAt, new Date(now() - DOOR_PAY_FOR)),
                  sql`(select p.door_sale_id = ${doorSales.id} and p.status not in ('refundPending', 'refunded') from payments p
                    where p.event_id = ${doorSales.eventId} and p.ticket_type_id = ${doorSales.ticketTypeId} and p.user_id = ${doorSales.userId} order by p.created_at desc limit 1)`,
                ),
              ),
            ),
          );
        const free = left - others!.n;
        if (free < b.quantity)
          return fail(c, 409, "beingPaid", free > 0 ? `Only ${free} left. Others are being paid for.` : left === 1 ? "The last one is being paid for." : `The last ${left} are being paid for.`, { left: Math.max(free, 0) });
      }
      // Last, so a refusal isn't counted; one count, so many at once can't pass it.
      if ((await store.incr(`doorsale:${userId}`, HOUR)) > AN_HOUR) return fail(c, 429, "tooMany", "Too many QRs. Try again in an hour.");
      const [s] = await tx
        .insert(doorSales)
        .values({ eventId: e.id, ticketTypeId: tier.id, quantity: b.quantity, link: token(), madeBy: userId, createdAt: new Date(now()) })
        .returning({ id: doorSales.id });
      return s!.id;
    });
    return made instanceof Response ? made : answer(c, made, 201);
  });

  // The QR in the path, for someone who works its event's door.
  const own = async (c: Context<StaffEnv>, write: boolean) => {
    const id = c.req.param("id") ?? "";
    const [s] = isUuid(id) ? await db.select().from(doorSales).where(eq(doorSales.id, id)) : [];
    if (!s) return nothing(c);
    const t = await door(c, s.eventId, write);
    return t instanceof Response ? t : s;
  };

  // A lost webhook would leave the walk-in standing there till the poller, so the Door's read asks Razorpay itself, across
  // all its phones once in ASK_EVERY, and settles as the webhook would. It never fails the read.
  const ask = async (s: Row) => {
    if (!rz || !s.userId || s.bookingId || now() >= s.createdAt.getTime() + ASK_UNTIL) return;
    try {
      const p = await orderOn(s.id);
      if (!p || !["created", "failed", "expired"].includes(p.status) || now() - p.createdAt.getTime() <= ASK_AFTER) return;
      if ((await store.incr(`doorask:${s.id}`, ASK_EVERY)) > 1) return;
      const got = (await rz.orderPayments(p.razorpayOrderId, 5_000)).find((x) => x.status === "captured");
      if (got) await settleAndSend(db, rz, notify, p.razorpayOrderId, got, now());
    } catch (e) {
      console.error("[door]", s.id, scrub((e as Error).message)); // a failed query's text has its params
    }
  };

  // GET /hosts/:hostId/door-sales/:id: how it's going, read every 2 seconds while the QR is up.
  app.get("/hosts/:hostId/door-sales/:id", auth, async (c) => {
    const s = await own(c, false);
    if (s instanceof Response) return s;
    await ask(s);
    return answer(c, s.id);
  });

  // DELETE /hosts/:hostId/door-sales/:id: nobody can take it any more. Once someone has, it's theirs: nothing changes.
  app.delete("/hosts/:hostId/door-sales/:id", auth, async (c) => {
    const s = await own(c, true);
    if (s instanceof Response) return s;
    // One statement, which waits for a Pay holding the row, then looks at it again.
    await db.update(doorSales).set({ closedAt: new Date(now()) }).where(and(eq(doorSales.id, s.id), isNull(doorSales.userId), isNull(doorSales.closedAt)));
    return answer(c, s.id);
  });

  // POST /public/door {link}: what the QR's page shows, before signing in too. An unknown link is a 404, as is one of an
  // event that can't be opened.
  // ponytail: no rate limit; a link is 192 random bits, so asking at random finds nothing. Add POST /public/ticket's if reads get heavy.
  app.post("/public/door", bodyLimit({ maxSize: 1024, onError: (c) => invalid(c) }), maybeSignedIn(db, secret, now), async (c) => {
    c.header("cache-control", "no-store");
    const b = await parse(c, TicketLink);
    if (!b) return nothing(c);
    const [r] = await db
      .select({ s: doorSales, e: events, h: hosts, tier: ticketTypes })
      .from(doorSales)
      .innerJoin(events, eq(events.id, doorSales.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .innerJoin(ticketTypes, eq(ticketTypes.id, doorSales.ticketTypeId))
      .where(and(eq(doorSales.link, b.link), openable));
    const [event] = r ? await cards(db, { where: eq(events.id, r.e.id), order: [] }) : [];
    if (!r || !event) return nothing(c);
    const { s, e, h, tier } = r;
    const state = stateFor(s, c.var.user?.id, now());
    const out: DoorPage = {
      state: state === "open" && (e.status !== "published" || doorClosed(e, now())) ? "ended" : state,
      ...(state === "paid" && { bookingId: s.bookingId! }),
      event, ticketType: { id: tier.id, name: tier.name }, quantity: s.quantity,
      breakdown: tier.pricePaise ? breakdownOf(feeTerms(tier.pricePaise, s.quantity, h.feePlan, h.feeIncluded)) : null,
      questions: questionsFor(e.questions, tier.id).filter((q) => q.must),
      minAge: e.minAge, askNames: s.quantity > 1 && askNames(festNames, e, event.tiers.length),
    };
    return c.json(out);
  });

  return app;
}
