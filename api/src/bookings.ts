import { randomBytes, randomInt } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { BookRequest, CODE_ALPHABET, CODE_LENGTH, type LinkedTicket, type MyTickets, oldEnough, type Question, questionsFor, type Ticket, TicketAnswers, TicketLink, TicketNames, tooYoungSays } from "@orbit/contract";
import type { Store } from "./auth/store.ts";
import { sha256 } from "./auth/tokens.ts";
import { freeCoupon } from "./coupons.ts";
import type { Db } from "./db/index.ts";
import { announcements, bookings, doorSales, events, hosts, payments, refundRequests, ticketTypes, users } from "./db/schema.ts";
import { doorOn, takeDoor } from "./door.ts";
import { cards, openable } from "./events/public.ts";
import { bucketOf, fail, invalid, ipOf, isUuid, parse, type Notify, signedIn, taken, type Env } from "./http.ts";
import { mine } from "./saves.ts";
import { notAllowed, objectionable } from "./words.ts";
import { ANSWERS, answersFor } from "./questions.ts";
import { backOf, ticketAsk } from "./payments/refund-requests.ts";
import { refundsOf } from "./payments/galaxy.ts";
import { CHANGE_REFUND_FOR } from "./events/rules.ts";
import { doorClosed } from "./roles/rules.ts";
import { isTeam, nameTaken, onTeam, runsIt, sizeOf, TAKEN, teamsOf } from "./teams.ts";
import { claimable, endSeats, firstName, friendsIn, holdParent, namesFor, priceOf, seatBack } from "./seats.ts";

// Free registration and the ticket it gives (Orbit flows: Booking and tickets; P10.1, P12.1, P12.2). Signed in, and a
// person only ever reads or cancels their own (anyone else's is a 404); the one read without sign-in is by the ticket's
// own link (P12.4). Paid tiers are paid for (payments/routes.ts).
// Tokens (qr, code, link) are never logged.

type Deps = { db: Db; store: Store; notify: Notify; secret: string; now?: () => number; festNames?: boolean };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = typeof bookings.$inferSelect;

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
// To an app from before APP23, which has nowhere to type it.
export const NAME_IT = "Name your team to book this. If you can't, update Orbit.";
// POST /public/ticket's limits, a minute. One link's reads: its page reads every 20 seconds on the day, so a ticket for 10
// open on 10 phones is 30. One address's 404s: a venue's Wi-Fi, with an event called off while its tickets are open.
const MIN = 60_000;
const READS = 120;
const MISSES = 300;
const COUNT_WAIT = 500; // ms for the store to count, usually 1: its client tries for over a minute when Redis is down
// 32 characters (24 random bytes, URL-safe): fits the app's QR encoder and a link. Slot tickets use both (slots/hold.ts).
export const token = () => randomBytes(24).toString("base64url");
export const code = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
// What was typed or scanned at a door or a counter: the 32-character QR as is, or the 8-character code without spaces
// or dashes. Null when it can't be either.
export const ticketIn = (text: string): { qr: string } | { code: string } | null => {
  const t = text.trim();
  if (/^[A-Za-z0-9_-]{32}$/.test(t)) return { qr: t };
  const code = t.replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(code) ? { code } : null;
};
const CODE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
export const NO_TICKET = "No ticket matches this. Check the code and try again.";
const india = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Confirmed seats per ticket type, for `left` and the oversell check.
export async function seatsTaken(db: Db | Tx, tierIds: string[]): Promise<Map<string, number>> {
  if (!tierIds.length) return new Map();
  const rows = await db
    .select({ id: bookings.ticketTypeId, n: sql<number>`sum(${bookings.quantity})::int` })
    .from(bookings)
    .where(and(inArray(bookings.ticketTypeId, tierIds), eq(bookings.status, "confirmed")))
    .groupBy(bookings.ticketTypeId);
  return new Map(rows.map((r) => [r.id, r.n]));
}

// What book() and paying check, under book()'s locks: the caller holds the person (mine), and this takes the event and
// its host shared (so a host's cancel or ticket edit, or the owner's pause or archive, waits for it, and it for them:
// one that lands first is re-checked against `openable`), then the ticket type, under which the
// confirmed seats are counted: never oversold. The event comes before its host here, while the host's event routes take
// the host first: safe only because both take the host shared; taking it any stronger on either side would deadlock.
// `paid`: the tier must have a price: the caller is paying, or books it free with a coupon (book() is for free ones else). Settling a payment runs it
// again, so a seat taken while someone paid is caught there.
// `door` (EVENT15): on a QR made at the event's door, which goes on after online sales end, until check-in closes.
export type Refusal = { error: string; status: 400 | 403 | 404 | 409; message: string; extra?: object };
export async function seatCheck(
  tx: Tx,
  i: { userId: string; eventId: string; ticketTypeId: string; quantity: number; paid: boolean; door?: boolean },
  now: number,
): Promise<Refusal | { e: { id: string; hostId: string; category: string | null; minAge: number | null; questions: Question[] }; tier: typeof ticketTypes.$inferSelect; team: boolean }> {
  const no = (status: Refusal["status"], error: string, message: string, extra?: object): Refusal => ({ status, error, message, extra });
  const [e] = await tx
    .select({ id: events.id, hostId: events.hostId, status: events.status, endsAt: events.endsAt, category: events.category, minAge: events.minAge, details: events.details, questions: events.questions })
    .from(events)
    .innerJoin(hosts, eq(hosts.id, events.hostId))
    .where(and(eq(events.id, i.eventId), openable))
    .for("share", { of: [events, hosts] });
  if (!e) return no(404, "notFound", "There's nothing here.");
  if (e.status === "cancelled") return no(409, "cancelled", "This event has been cancelled.");
  if (!e.endsAt || (i.door ? doorClosed(e, now) : e.endsAt.getTime() <= now)) return no(409, "ended", "This event has ended.");
  const [tier] = await tx.select().from(ticketTypes).where(and(eq(ticketTypes.id, i.ticketTypeId), eq(ticketTypes.eventId, e.id))).for("update");
  if (!tier) return no(404, "notFound", "There's nothing here.");
  if (!i.paid && tier.pricePaise > 0) return no(409, "paidLater", "Paying in the app is coming soon."); // the code builds before X3 read
  if (i.paid && tier.pricePaise === 0) return no(400, "free", "This ticket is free. Book it instead.");
  if (tier.salesStartAt && tier.salesStartAt.getTime() > now) return no(409, "notOpen", `Booking opens ${india(tier.salesStartAt)}`);
  if (!i.door && tier.salesEndAt && tier.salesEndAt.getTime() <= now) return no(409, "closed", "Booking has closed");
  // 18+ and 21+ (Booking d14, APP17): old enough by the date of birth on the account, and one ticket each, so nobody comes
  // in on someone else's: one of each type is caught below. An event given an age while someone pays is caught here again, and the money goes back.
  // A hackathon's team ticket (APP23): one booking is one team of the event's size, and one team a person. At 18+ and 21+
  // too, as each teammate claims their own seat, under their own age check, and the lead's admits the lead alone.
  const team = isTeam(e, tier);
  if (team) {
    const { min, max } = sizeOf(e.details);
    if (i.quantity < min || i.quantity > max) return no(409, "teamSize", min === max ? `A team here is ${min}.` : `A team here is ${min} to ${max} people.`);
    if (await runsIt(tx, e.id, i.userId, now)) return no(409, "runsIt", "You're running this hackathon, so you can't be on a team.");
  }
  if (e.minAge) {
    const [u] = await tx.select({ dob: users.dob }).from(users).where(eq(users.id, i.userId));
    if (!oldEnough(u?.dob, e.minAge, now)) return no(403, "tooYoung", tooYoungSays(e.minAge));
    if (i.quantity > 1 && !team) return no(409, "tooMany", "This event is 1 ticket each.");
  }
  if (!team && i.quantity > tier.perPersonLimit) return no(409, "tooMany", `You can book up to ${tier.perPersonLimit} of these at a time.`);
  const [have] = await tx
    .select({ id: bookings.id, parentId: bookings.parentId, teamName: bookings.teamName })
    .from(bookings)
    .where(and(eq(bookings.userId, i.userId), e.minAge ? eq(bookings.eventId, e.id) : eq(bookings.ticketTypeId, tier.id), eq(bookings.status, "confirmed")));
  // On a team by a teammate's link, or by another ticket type: not a second go at the same booking, which "booked" says.
  if (team && ((have?.parentId && have.teamName) || (!have && (await onTeam(tx, e.id, i.userId))))) return no(409, "onTeam", "You're already on a team here.");
  if (have) return no(409, "booked", "You already have a ticket for this.");
  if (tier.quantity !== null) {
    const left = tier.quantity - ((await seatsTaken(tx, [tier.id])).get(tier.id) ?? 0);
    if (left < i.quantity) return no(409, "fewLeft", left <= 0 ? "Sold out" : `Only ${left} left`, { left: Math.max(left, 0) });
  }
  return { e: { id: e.id, hostId: e.hostId, category: e.category, minAge: e.minAge, questions: e.questions }, tier, team };
}

// A confirmed booking's random tokens: a QR, the 8-character code and the link.
export const tokens = () => ({ qr: token(), code: code(), link: token() });

// The holder's view of bookings: each with its event card (cancelled and off-the-air events too: it's their ticket),
// only while confirmed the tokens and the event's online link, and their refund ask if they made one. `changeRefund`:
// what POST /me/tickets/:id/change-refund would send back now, when it would take it (EVENT17; keep the two alike).
export async function ticketsOf(db: Db, rows: Row[], now: number): Promise<Ticket[]> {
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.eventId))];
  const byId = new Map((await cards(db, { where: inArray(events.id, ids), order: [] })).map((e) => [e.id, e]));
  const evs = new Map(
    (await db.select({ id: events.id, link: events.onlineLink, status: events.status, startsAt: events.startsAt, movedAt: events.movedAt, details: events.details }).from(events).where(inArray(events.id, ids))).map((e) => [e.id, e]),
  );
  const teams = await teamsOf(db, rows, new Map([...evs].map(([id, e]) => [id, sizeOf(e.details)])));
  const links = new Map([...evs].map(([id, e]) => [id, e.link]));
  // Seats friends claimed off these, each with who has it; the booking each of these came off, while it stands; and who a
  // passed-on one went to (claims.ts).
  const claims = await db
    .select({ id: bookings.id, parentId: bookings.parentId, admitted: bookings.admitted, name: users.name })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(and(inArray(bookings.parentId, rows.map((r) => r.id)), eq(bookings.status, "confirmed")))
    .orderBy(asc(users.name), asc(bookings.id));
  const others = rows.flatMap((r) => [r.parentId, r.passedTo]).filter((x): x is string => !!x);
  const whose = new Map(
    others.length
      ? (await db.select({ id: bookings.id, status: bookings.status, name: users.name }).from(bookings).innerJoin(users, eq(users.id, bookings.userId)).where(inArray(bookings.id, others))).map((o) => [o.id, o])
      : [],
  );
  const untilOf = (r: Row) => {
    const e = evs.get(r.eventId)!;
    if (r.status !== "confirmed" || r.admitted > 0 || claims.some((k) => k.parentId === r.id && k.admitted > 0) || e.status !== "published" || !e.movedAt || !e.startsAt) return null;
    const until = Math.min(e.movedAt.getTime() + CHANGE_REFUND_FOR, e.startsAt.getTime());
    return now < until ? { until, movedAt: e.movedAt.getTime() } : null;
  };
  const paid = await db.select().from(payments).where(and(inArray(payments.bookingId, rows.map((r) => r.id)), isNotNull(payments.razorpayPaymentId)));
  const back = await refundsOf(db, paid.map((p) => p.id));
  const payOf = new Map(paid.map((p) => [p.bookingId, p]));
  const changeRefund = (r: Row): Ticket["changeRefund"] => {
    const w = untilOf(r);
    const p = payOf.get(r.id);
    if (!w || p?.status !== "paid" || p.createdAt.getTime() >= w.movedAt) return null;
    const amountPaise = p.amountPaise - (back.get(p.id)?.n ?? 0);
    return amountPaise > 0 ? { until: new Date(w.until).toISOString(), amountPaise } : null;
  };
  const paidFor = (p?: (typeof paid)[number]): Ticket["paid"] =>
    p ? { amountPaise: p.amountPaise, feePaise: p.buyerFeePaise, backPaise: Math.max(0, backOf(p, back.get(p.id)?.n ?? 0)) } : null;
  const tiers = new Map(
    (await db.select({ id: ticketTypes.id, name: ticketTypes.name, pricePaise: ticketTypes.pricePaise }).from(ticketTypes).where(inArray(ticketTypes.id, rows.map((r) => r.ticketTypeId)))).map((t) => [t.id, t]),
  );
  const asks = new Map((await db.select().from(refundRequests).where(inArray(refundRequests.bookingId, rows.map((r) => r.id)))).map((a) => [a.bookingId, a]));
  return rows.map((r) => {
    const live = r.status === "confirmed";
    return {
      id: r.id, status: r.status, quantity: r.teamName ? 1 : r.quantity, admitted: r.admitted, checkedInAt: r.checkedInAt?.toISOString() ?? null,
      qr: live ? r.qr : null, code: live ? r.code : null, link: live ? r.link : null,
      createdAt: r.createdAt.toISOString(), cancelledAt: r.cancelledAt?.toISOString() ?? null,
      ticketType: { ...tiers.get(r.ticketTypeId)!, ...(r.couponId && { pricePaise: 0 }) }, event: byId.get(r.eventId)!, onlineLink: live ? (links.get(r.eventId) ?? null) : null,
      refundAsk: asks.has(r.id) ? ticketAsk(asks.get(r.id)!, r.status) : null,
      changeRefund: changeRefund(r),
      paid: paidFor(payOf.get(r.id)),
      claims: claims.filter((k) => k.parentId === r.id).map((k) => ({ id: k.id, name: k.name, admitted: k.admitted })),
      claimable: Date.parse(byId.get(r.eventId)!.endsAt) > now && evs.get(r.eventId)!.status === "published" ? claimable(r, tiers.get(r.ticketTypeId)!.pricePaise) : 0,
      claimLink: live ? r.claimLink : null,
      from: live && r.parentId && whose.get(r.parentId)?.status === "confirmed" ? { name: firstName(whose.get(r.parentId)!.name) } : null, // the first name only, as the link says it
      passedTo: r.passedTo ? { name: whose.get(r.passedTo)?.name ?? null } : null,
      names: live ? r.names : [],
      ...(!r.parentId && { answers: live ? r.answers : [] }), // left out on a claimed seat, which is never asked, even once its booker has gone and `from` with them
      team: teams.get(r.id) ?? null,
    };
  });
}

export function bookingsRoutes({ db, store, notify, secret, now = Date.now, festNames }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());

  // POST /events/:id/book {ticketTypeId, quantity}: booked in Orbit's app, so `source` is "orbit" (d16: a client can't
  // set its own attribution; host and other sources come with their own routes). A free seat is taken at once, no hold
  // (holds are for paid checkout). Locks, in this order: the person (mine), then seatCheck's event and its host (shared;
  // see seatCheck on why the host after the event is safe), then the ticket type.
  // With a `coupon` (EVENT19): a priced type the code makes free, after /pay said so, on the same checks; its locks go on
  // to the event's coupons (freeCoupon). An order of theirs still open for it is expired once that commits: money that
  // lands on it all the same goes back whole, as they're booked (settle).
  // With a `door` (EVENT15): a free ticket on the Door's QR, which this takes and books in one go; the QR is the last lock.
  app.post("/events/:id/book", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const b = await parse(c, BookRequest);
    if (!b) return invalid(c);
    if (b.names?.some(objectionable) || (b.teamName && objectionable(b.teamName)) || b.answers?.some((a) => objectionable(a.answer))) return notAllowed(c);
    const userId = c.var.user.id;
    for (let tries = 0; ; tries++) {
      try {
        const done = await mine(db, c, userId, async (tx) => {
          const door = b.door ? await doorOn(tx, b.door, { eventId: id, userId, ...b }, now()) : undefined;
          if (door === null) return nothing(c);
          if (door && "error" in door) return fail(c, 409, door.error, door.message);
          const ok = await seatCheck(tx, { userId, eventId: id, ticketTypeId: b.ticketTypeId, quantity: b.quantity, paid: !!b.coupon, door: !!door }, now());
          if ("error" in ok && ok.error === "free") return fail(c, 400, "free", "This ticket is free, so it takes no code. Book it without one.");
          if ("error" in ok) return fail(c, ok.status, ok.error, ok.message, ok.extra);
          const { e, tier } = ok;
          if (ok.team && !b.teamName) return fail(c, 409, "teamName", NAME_IT);
          if (ok.team && (await nameTaken(tx, e.id, b.teamName!))) return fail(c, 409, "teamTaken", TAKEN);
          const answers = answersFor(e.questions, tier.id, b.answers ?? (door && []));
          if (!answers) return fail(c, 409, "answers", ANSWERS);
          const coupon = b.coupon ? await freeCoupon(tx, store, e.id, b.coupon, { userId, tier, quantity: b.quantity }, now()) : null;
          if (coupon && "error" in coupon) return fail(c, coupon.status ?? 409, coupon.error, coupon.message, { left: coupon.left });
          const names = await namesFor(tx, festNames, e, b.names);
          const used = door && (await takeDoor(tx, door.id, userId, now()));
          if (used) return fail(c, 409, used.error, used.message);
          const [row] = await tx
            .insert(bookings)
            .values({ userId, eventId: e.id, ticketTypeId: tier.id, quantity: b.quantity, source: "orbit", ...tokens(), names, teamName: ok.team ? b.teamName : null, answers, couponId: coupon?.id, createdAt: at() })
            .returning();
          if (door) await tx.update(doorSales).set({ bookingId: row!.id }).where(eq(doorSales.id, door.id));
          return row!;
        });
        if (done instanceof Response) return done;
        // Out of the person's lock, as settle holds a payment before them. Missed, the poller expires it.
        if (done.couponId)
          await db
            .update(payments)
            .set({ status: "expired", updatedAt: at() })
            .where(and(eq(payments.userId, userId), eq(payments.ticketTypeId, done.ticketTypeId), eq(payments.status, "created")))
            .catch(() => console.error("[book] open order not expired"));
        return c.json((await ticketsOf(db, [done], now()))[0]!, 201);
      } catch (e) {
        // A random token met another booking's: again with fresh ones. (The one-live-per-type index can't be what
        // fired: the person's row is locked and checked above.)
        if (taken(e) && tries < 2) continue;
        throw e;
      }
    }
  });

  // GET /me/tickets: upcoming until the event ends, soonest first; past (ended, or cancelled at any time) newest first.
  // ponytail: no paging; a page when someone has hundreds.
  app.get("/me/tickets", auth, async (c) => {
    const rows = await db
      .select({ b: bookings, startsAt: events.startsAt, endsAt: events.endsAt })
      .from(bookings)
      .innerJoin(events, eq(events.id, bookings.eventId))
      .where(eq(bookings.userId, c.var.user.id))
      .orderBy(asc(events.startsAt), asc(bookings.createdAt));
    const upcoming = rows.filter((r) => r.b.status === "confirmed" && r.endsAt!.getTime() > now());
    const past = rows.filter((r) => !upcoming.includes(r)).reverse();
    const out: MyTickets = { upcoming: await ticketsOf(db, upcoming.map((r) => r.b), now()), past: await ticketsOf(db, past.map((r) => r.b), now()) };
    return c.json(out);
  });

  const own = async (c: Context<Env>) => {
    const id = c.req.param("id") ?? "";
    if (!isUuid(id)) return null;
    const [row] = await db.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id)));
    return row ?? null;
  };

  // GET /me/tickets/:id: one of yours.
  app.get("/me/tickets/:id", auth, async (c) => {
    const row = await own(c);
    return row ? c.json((await ticketsOf(db, [row], now()))[0]!) : nothing(c);
  });

  // POST /me/tickets/:id/cancel: a free booking, by its holder, before the event starts. The seats free at once and they
  // can book again; the link changes (here: goes). Seats friends claimed off it stay theirs, but on a hackathon team they end with it. A claimed seat, paid or free,
  // goes back to the booking it came off while that stands, and its booker hears (claims.ts).
  app.post("/me/tickets/:id/cancel", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    let back: { to: string; title: string } | null = null;
    let ended: Parameters<Notify>[0][] = [];
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const [seen] = await tx.select({ parentId: bookings.parentId }).from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id)));
      const parent = seen?.parentId ? await holdParent(tx, seen.parentId) : null; // before the seat (seats.ts)
      const [row] = await tx.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id))).for("update");
      if (!row) return nothing(c);
      if (row.status !== "confirmed") return fail(c, 409, "notNow", "This ticket is already cancelled.");
      if (row.admitted > 0) return fail(c, 409, "checkedIn", "You've checked in, so this ticket can't be cancelled.");
      const [e] = await tx.select({ startsAt: events.startsAt, title: events.title }).from(events).where(eq(events.id, row.eventId));
      if (!e!.startsAt || e!.startsAt.getTime() <= now()) return fail(c, 409, "started", "The event has started, so this ticket can't be cancelled.");
      if (parent) {
        await seatBack(tx, parent, row.id, at());
        back = { to: parent.userId, title: e!.title };
        return (await tx.select().from(bookings).where(eq(bookings.id, row.id)))[0]!;
      }
      // A paid ticket's holder asks for a refund instead (payments/refund-requests.ts).
      if ((await priceOf(tx, row)) > 0) return fail(c, 409, "notFree", "A paid ticket is refunded, not cancelled.");
      // A team's lead (APP23): the team goes with it, unless someone on it is already in.
      if (row.teamName) {
        if (await friendsIn(tx, row.id)) return fail(c, 409, "checkedIn", "Someone on your team has checked in, so it can't be cancelled.");
        ended = await endSeats(tx, row.id, at()); // told once it commits, so a teammate leaving at the same moment never waits on this
      }
      // ponytail: qr and code stay on the row (unique, so never reused); the scan slice must check status, not just find
      // the token, so a cancelled ticket's QR is refused at the gate.
      const [out] = await tx.update(bookings).set({ status: "cancelled", cancelledAt: at(), link: null, claimLink: null }).where(eq(bookings.id, row.id)).returning();
      return out!;
    });
    if (done instanceof Response) return done;
    for (const n of ended) await notify(n).catch(() => console.error("[teams] not told: seatTakenBack"));
    const seat = back as { to: string; title: string } | null; // set inside the callback, which TypeScript doesn't follow
    if (seat) {
      const [me] = await db.select({ name: users.name }).from(users).where(eq(users.id, c.var.user.id));
      await notify({ to: { userId: seat.to }, kind: "seatUnclaimed", data: { eventId: done.eventId, title: seat.title, name: me?.name ?? null }, key: `seatBack:${done.id}` })
        .catch(() => console.error("[claims] not told: seatUnclaimed"));
    }
    return c.json((await ticketsOf(db, [done], now()))[0]!);
  });

  // PUT /me/tickets/:id/names {names}: who a fest's booker is bringing (Booking d19), until the start and before anyone on
  // it is in. As many as before renames them; fewer, on a free booking, frees those seats. Never more: that's booking.
  app.put("/me/tickets/:id/names", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const b = await parse(c, TicketNames);
    if (!b) return invalid(c);
    if (b.names.some(objectionable)) return notAllowed(c);
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const [row] = await tx.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id))).for("update");
      if (!row) return nothing(c);
      if (row.status !== "confirmed") return fail(c, 409, "notNow", "This ticket is cancelled.");
      if (row.admitted > 0) return fail(c, 409, "checkedIn", "You've checked in, so the names can't change.");
      const [e] = await tx.select({ startsAt: events.startsAt }).from(events).where(eq(events.id, row.eventId));
      if (!e!.startsAt || e!.startsAt.getTime() <= now()) return fail(c, 409, "started", "The event has started, so the names can't change.");
      if (b.names.length > row.names.length) return fail(c, 409, "tooMany", "You can't add people to a ticket you've booked.");
      if (b.names.length < row.names.length && (await priceOf(tx, row)) > 0) return fail(c, 409, "notFree", "A paid seat can't be removed. You can change the name.");
      return (await tx.update(bookings).set({ names: b.names, quantity: row.quantity - (row.names.length - b.names.length) }).where(eq(bookings.id, row.id)).returning())[0]!;
    });
    return done instanceof Response ? done : c.json((await ticketsOf(db, [done], now()))[0]!);
  });

  // PUT /me/tickets/:id/answers {answers}: what the booker told the host (EVENT18), all of it again, until the start. An
  // answer to a question no longer asked stays. A seat claimed off a booking was never asked. Locks: the person, the event
  // (shared, so the questions hold still), then the booking.
  app.put("/me/tickets/:id/answers", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const b = await parse(c, TicketAnswers);
    if (!b) return invalid(c);
    if (b.answers.some((a) => objectionable(a.answer))) return notAllowed(c);
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const [seen] = await tx.select({ parentId: bookings.parentId }).from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id)));
      if (!seen) return nothing(c);
      if (seen.parentId) return fail(c, 409, "notAsked", "The host's questions are for whoever booked.");
      const row = await holdParent(tx, id);
      if (!row) return fail(c, 409, "notNow", "This ticket is cancelled.");
      const [e] = await tx.select({ startsAt: events.startsAt, questions: events.questions }).from(events).where(eq(events.id, row.eventId));
      if (!e!.startsAt || e!.startsAt.getTime() <= now()) return fail(c, 409, "started", "The event has started, so your answers can't change.");
      const answers = answersFor(e!.questions, row.ticketTypeId, b.answers);
      if (!answers) return fail(c, 409, "answers", ANSWERS);
      const asked = questionsFor(e!.questions, row.ticketTypeId);
      const kept = row.answers.filter((a) => !asked.some((q) => q.id === a.q));
      return (await tx.update(bookings).set({ answers: [...kept, ...answers] }).where(eq(bookings.id, row.id)).returning())[0]!;
    });
    return done instanceof Response ? done : c.json((await ticketsOf(db, [done], now()))[0]!);
  });

  // POST /public/ticket {link}: a confirmed ticket by its link, for the heyorbit.in/t/<link> page (contract
  // TicketLink). No sign-in: the link is the ticket. Its booking and holder stay out; what was paid and the host's
  // newest word to holders come in (one not-checked-in message only while nobody on it is in, as it was sent).
  // Its limits answer 429, never 404, which takes a good ticket off the page showing it. A link's reads are counted once
  // it's found, by its hash: a made-up one never fills the store, and one that has stopped is a 404 however often it was
  // read. An address's 404s are counted, never its good reads, as a whole venue may share one. Not counted in time is not
  // limited: someone may be at the door.
  const over = (key: string, most: number) =>
    Promise.race([store.incr(key, MIN).then((n) => n > most, () => false), new Promise<false>((r) => setTimeout(r, COUNT_WAIT, false))]);
  const slowDown = (c: Context) => fail(c, 429, "tooMany", "Too many tries. Wait a minute.");
  const none = async (c: Context) => {
    c.header("cache-control", "no-store");
    return (await over(`ticket:none:${bucketOf(ipOf(c))}`, MISSES)) ? slowDown(c) : nothing(c);
  };
  app.post("/public/ticket", bodyLimit({ maxSize: 1024, onError: none }), async (c) => {
    c.header("cache-control", "no-store");
    const b = await parse(c, TicketLink);
    if (!b) return none(c);
    const [row] = await db.select().from(bookings).where(and(eq(bookings.link, b.link), eq(bookings.status, "confirmed")));
    if (!row) return none(c);
    if (await over(`ticket:read:${sha256(b.link)}`, READS)) return slowDown(c);
    const [tk] = await ticketsOf(db, [row], now());
    const [paid] = await db.select({ n: payments.amountPaise }).from(payments).where(eq(payments.bookingId, row.id)).limit(1);
    const [says] = await db
      .select({ text: announcements.text, at: announcements.createdAt })
      .from(announcements)
      .where(and(eq(announcements.eventId, row.eventId), row.admitted > 0 ? eq(announcements.audience, "everyone") : undefined))
      .orderBy(desc(announcements.createdAt))
      .limit(1);
    const out: LinkedTicket = {
      quantity: tk!.quantity, teamName: row.teamName, teamOpen: tk!.team?.open, admitted: tk!.admitted, qr: tk!.qr!, code: tk!.code!,
      ticketType: { name: tk!.ticketType.name, pricePaise: tk!.ticketType.pricePaise },
      event: tk!.event, onlineLink: tk!.onlineLink, paidPaise: paid?.n ?? null,
      hostSays: says ? { text: says.text, at: says.at.toISOString() } : null,
    };
    return c.json(out);
  });

  return app;
}
