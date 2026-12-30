import { and, asc, count, desc, eq, isNotNull, isNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ApproveRefund, AskRefund, askStatus, type BookingStatus, type ChangeRefunded, hostUntil, MoneyReason, type RefundAsk, type RefundAsks, type TicketRefundAsk } from "@orbit/contract";
import type { Deps } from "../auth/routes.ts";
import type { Db } from "../db/index.ts";
import { auditLog, bookings, events, hosts, payments, refundRequests, teamRoles, ticketTypes, users } from "../db/schema.ts";
import { askedPage, fail, invalid, isUuid, type Notify, parse, signedIn, type Tx } from "../http.ts";
import { adminsOf, holdersOf, isOwn, onHost, ownBooking, ownHost, requirePage, type StaffEnv, teamOf, tell } from "../roles/access.ts";
import { endClaims, friendsIn } from "../seats.ts";
import { CHANGE_REFUND_FOR, stageOf } from "../events/rules.ts";
import { mine } from "../saves.ts";
import { cancelCharge, refundsOf, saleMoney } from "./galaxy.ts";
import { askedBack, autoRefund, sendRefund } from "./routes.ts";

// Refund asks (B9; Money flow, Refunds; P14.1, H13.2, H13.3). A ticket's buyer asks for its price back, with a reason,
// before the event starts and before anyone on it is in. The host's Admins answer until the event's cut-off (6 hours to a
// week before the start, EVENT21) or 3 days after the ask, whichever comes first (the contract's hostUntil), and while
// the host is live or paused; then Orbit's staff, in Galaxy's Refunds. Whose call it is is worked out on every read and under the answer's locks, so no job moves it. Approved,
// the booking is cancelled (its seats free) and the price comes back through the refund engine as a "request" refund,
// so the host earns nothing on the sale (saleMoney); the buyer fee stays Orbit's. The buyer hears either way, and the
// host's Admins hear of each ask.

// Whose call an open ask is at `now`: the host's Admins until hostUntil while the host can act (live or paused), else
// Orbit's, so a suspended host's asks go to Orbit at once. `hours`: the event's refundCutoffHours.
export const decides = (a: { createdAt: Date; startsAt: Date; hours: number; hostStatus: string }, now: number): "host" | "orbit" =>
  now < hostUntil(a.createdAt, a.startsAt, a.hours).getTime() && (a.hostStatus === "live" || a.hostStatus === "paused") ? "host" : "orbit";

// The same rule as a condition, for Orbit's queue: joined to the ask's event and host. `now` is the caller's, as decides
// takes it, and both spans are in hours, so they're absolute time in any time zone.
export const ORBITS = (now: number) =>
  or(
    notInArray(hosts.status, ["live", "paused"]),
    lte(
      sql`least(${refundRequests.createdAt} + interval '72 hours', ${events.startsAt} - make_interval(hours => ${events.refundCutoffHours}))`,
      sql`${new Date(now).toISOString()}::timestamptz`,
    ),
  );

// Asks nobody has answered whose ticket still stands (askStatus "open"), for counts: joined to their bookings.
export const OPEN_ASK = and(eq(refundRequests.status, "open"), eq(bookings.status, "confirmed"));

// What a buyer's own ask sends back: what they paid less the buyer fee, less everything already asked back on it. With
// the fee on top that's the price; with the fee in the price, the price less the fee in it, as a player's slot cancel.
// `asked`: askedBack, or refundsOf's sum for it (the same refunds).
export const backOf = (p: typeof payments.$inferSelect, asked: number) => p.amountPaise - p.buyerFeePaise - asked;

const india = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const off = (c: Context) => fail(c, 503, "paymentsOff", "Refunds aren't working right now. Try again later.");

// The holder's view of their ask (Ticket.refundAsk).
type Ask = typeof refundRequests.$inferSelect;
export const ticketAsk = (r: Ask, booking: BookingStatus): TicketRefundAsk => ({
  status: askStatus(r.status, booking), amountPaise: r.amountPaise, answer: r.answer, createdAt: r.createdAt.toISOString(), decidedAt: r.decidedAt?.toISOString() ?? null,
});

// Asks as the host's Admins and Galaxy read them, newest first unless `oldest`. An open one's amount is
// worked out afresh (a staff refund since the ask leaves less); an answered one's is what it was answered with.
// ponytail: a host's are 500 at most, no paging; a page when a host has more.
async function asksWhere(db: Db, where: SQL | undefined, now: number, { oldest = false, limit = 500, offset = 0 } = {}): Promise<RefundAsk[]> {
  const order = oldest ? asc : desc;
  const rows = await db
    .select({
      r: refundRequests, p: payments, booking: { status: bookings.status }, eventTitle: events.title, startsAt: events.startsAt, hours: events.refundCutoffHours,
      hostId: hosts.id, hostName: hosts.name, hostStatus: hosts.status, buyerName: users.name, ticketTypeName: ticketTypes.name,
    })
    .from(refundRequests)
    .innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
    .innerJoin(payments, eq(payments.id, refundRequests.paymentId))
    .innerJoin(events, eq(events.id, refundRequests.eventId))
    .innerJoin(hosts, eq(hosts.id, events.hostId))
    .innerJoin(users, eq(users.id, bookings.userId))
    .innerJoin(ticketTypes, eq(ticketTypes.id, bookings.ticketTypeId))
    .where(where)
    .orderBy(order(refundRequests.createdAt), order(refundRequests.id))
    .limit(limit)
    .offset(offset);
  const back = await refundsOf(db, rows.map((x) => x.p.id));
  return rows.map(({ r, p, booking, startsAt, hours, hostStatus, ...x }) => {
    const status = askStatus(r.status, booking.status);
    const starts = startsAt!; // asked only of a published event, which has its start
    return {
      id: r.id, bookingId: r.bookingId, eventId: r.eventId, eventTitle: x.eventTitle, startsAt: starts.toISOString(), hostId: x.hostId, hostName: x.hostName,
      buyerName: x.buyerName, ticketTypeName: x.ticketTypeName, quantity: p.quantity, paidPaise: p.amountPaise,
      amountPaise: status === "open" ? Math.max(0, backOf(p, back.get(p.id)?.n ?? 0)) : r.amountPaise,
      earningsPaise: saleMoney(p, back.get(p.id)).earnings, buyerFeePaise: p.buyerFeePaise,
      refundedBeforePaise: Math.max(0, (back.get(p.id)?.n ?? 0) - (status === "approved" ? r.amountPaise : 0)), reason: r.reason, status,
      decides: status === "open" ? decides({ createdAt: r.createdAt, startsAt: starts, hours, hostStatus }, now) : null,
      hostUntil: hostUntil(r.createdAt, starts, hours).toISOString(), answer: r.answer, decidedAs: r.decidedAs, decidedAt: r.decidedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

// Galaxy's queue: open asks that are Orbit's to answer now, oldest first: a page of them, or the first 500.
const orbitAsks = (db: Db, now: number, page?: { limit: number; offset: number }) => asksWhere(db, and(OPEN_ASK, ORBITS(now)), now, { oldest: true, ...page });

// How many the queue holds, for its total and the Dashboard.
export const orbitAskCount = async (db: Db, now: number) =>
  (
    await db
      .select({ n: count() })
      .from(refundRequests)
      .innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
      .innerJoin(events, eq(events.id, refundRequests.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(and(OPEN_ASK, ORBITS(now)))
  )[0]!.n;

type No = { no: [404 | 409, string, string] };
// One open ask answered by the host's Admin (`as` "host", on `hostId`) or by Orbit's staff, each only while it's
// theirs. Approve cancels the booking and writes the refund, which the caller sends once this commits. Locks, in the
// order Galaxy's booking cancel and account deletion take them: the holder, the booking, its payment, then the ask. So
// a second answer, the event's cancel, a staff refund or a check-in at the same moment either waits for this and then
// finds the ask answered or the ticket gone, or goes first and this finds the same: one refund, never two.
async function answer(
  tx: Tx, notify: Notify, id: string, verdict: "approved" | "declined", reason: string | null,
  who: { userId: string; as: "host" | "orbit"; hostId?: string }, now: number,
): Promise<No | { ask: Ask; hostId: string; buyerId: string; refundId: string | null }> {
  const at = new Date(now);
  // An ask's booking, payment, event and holder never change, so reading them unlocked first is safe.
  const [seen] = await tx
    .select({ bookingId: refundRequests.bookingId, paymentId: refundRequests.paymentId, buyerId: bookings.userId, hostId: events.hostId })
    .from(refundRequests)
    .innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
    .innerJoin(events, eq(events.id, refundRequests.eventId))
    .where(eq(refundRequests.id, id));
  if (!seen || (who.hostId && seen.hostId !== who.hostId)) return { no: [404, "notFound", "There's nothing here."] };
  // No key update: it still waits for mine() and account deletion, but not for a webhook writing the buyer's inbox while
  // it holds their payment (a key share), which would wait on this in turn.
  await tx.select({ id: users.id }).from(users).where(eq(users.id, seen.buyerId)).for("no key update");
  const [bk] = await tx.select().from(bookings).where(eq(bookings.id, seen.bookingId)).for("update");
  const [p] = await tx.select().from(payments).where(eq(payments.id, seen.paymentId)).for("update");
  const [r] = await tx.select().from(refundRequests).where(eq(refundRequests.id, id)).for("update");
  if (r!.status !== "open") return { no: [409, "answered", "This ask has already been answered."] };
  if (bk!.status !== "confirmed") return { no: [409, "closed", "This ticket was cancelled or refunded another way, so there's nothing to answer."] };
  const [e] = await tx
    .select({ title: events.title, status: events.status, startsAt: events.startsAt, endsAt: events.endsAt, hours: events.refundCutoffHours, hostStatus: hosts.status })
    .from(events)
    .innerJoin(hosts, eq(hosts.id, events.hostId))
    .where(eq(events.id, r!.eventId));
  const theirs = decides({ createdAt: r!.createdAt, startsAt: e!.startsAt!, hours: e!.hours, hostStatus: e!.hostStatus }, now);
  if (theirs !== who.as)
    return who.as === "host"
      ? { no: [409, "withOrbit", "This ask is Orbit's to answer now."] }
      : { no: [409, "withHost", `The host answers this ask until ${india(hostUntil(r!.createdAt, e!.startsAt!, e!.hours))}.`] };
  let refundId: string | null = null;
  let amount = r!.amountPaise;
  if (verdict === "approved") {
    if (bk!.admitted > 0 || (await friendsIn(tx, bk!.id))) return { no: [409, "checkedIn", "They've checked in, so this ticket can't be refunded."] };
    // Once it's over the host may have been paid for it: decline, and a staff refund from the booking stays for the rare case.
    if (stageOf(e!, now) === "past") return { no: [409, "ended", "The event is over, so this ask can only be declined."] };
    // A confirmed paid ticket's payment is paid: a staff refund of all that's left cancels the booking with it.
    if (p!.status !== "paid" || !p!.razorpayPaymentId) return { no: [409, "closed", "This ticket was cancelled or refunded another way, so there's nothing to answer."] };
    amount = backOf(p!, await askedBack(tx, p!));
    if (amount <= 0) return { no: [409, "nothingBack", "What was paid for this ticket, less the buyer fee, has already been refunded. Decline it."] };
    await tx.update(bookings).set({ status: "cancelled", cancelledAt: at, link: null }).where(eq(bookings.id, bk!.id));
    await endClaims(tx, notify, bk!.id, at); // it paid for the seats friends claimed too
    await tx.update(payments).set({ status: "refundPending", updatedAt: at }).where(eq(payments.id, p!.id));
    refundId = await autoRefund(tx, p!, p!.razorpayPaymentId, `Asked for by the buyer; approved by ${who.as === "host" ? "the host" : "Orbit"}`, at, amount, "request");
  }
  const [ask] = await tx
    .update(refundRequests)
    .set({ status: verdict, amountPaise: amount, answer: reason, decidedBy: who.userId, decidedAs: who.as, decidedAt: at, refundId, updatedAt: at })
    .where(eq(refundRequests.id, id))
    .returning();
  // With the answer, so a rollback takes the notice too; refundSent follows once Razorpay has sent the money.
  const key = `refundAsk:${id}`;
  await notify(
    verdict === "approved"
      ? { to: { userId: seen.buyerId }, kind: "refundApproved", data: { eventId: r!.eventId, title: e!.title, amountPaise: amount }, key }
      : { to: { userId: seen.buyerId }, kind: "refundDeclined", data: { eventId: r!.eventId, title: e!.title, reason }, key },
    tx,
  );
  return { ask: ask!, hostId: seen.hostId, buyerId: seen.buyerId, refundId };
}

export function refundRequestsRoutes({ db, secret, notify, razorpay: rz, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const staff = [auth, requirePage(db, now, "refunds")] as const;
  const cap = bodyLimit({ maxSize: 4 * 1024, onError: (c) => invalid(c) });
  const at = () => new Date(now());
  const one = async (id: string) => (await asksWhere(db, eq(refundRequests.id, id), now()))[0]!;

  // POST /me/tickets/:id/refund-request {reason}: the holder's own paid ticket, still confirmed, nobody on it in, before
  // the event starts. One ask a ticket: a retry of an open one gets it back (200), one answered isn't asked again.
  // Locks: the person (mine), the event and host shared, then the ticket, as booking takes them: an event's cancel holds
  // the event and then the tickets, so this waits for it whole, or it waits for this. A check-in waits on the ticket.
  // ponytail: mine() holds the person for update, so a webhook holding this ticket's payment and writing its buyer's inbox
  // at the same moment can deadlock with the ask's insert; Postgres aborts one (40P01), as galaxy.ts's booking cancel notes.
  app.post("/me/tickets/:id/refund-request", cap, auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const b = await parse(c, AskRefund);
    if (!b) return invalid(c);
    const userId = c.var.user.id;
    const done = await mine(db, c, userId, async (tx) => {
      // A booking's event never changes, so it's read unlocked to lock the event first.
      const [seen] = await tx.select({ eventId: bookings.eventId }).from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, userId)));
      if (!seen) return nothing(c);
      const e = (
        await tx
          .select({ title: events.title, status: events.status, startsAt: events.startsAt, hours: events.refundCutoffHours, hostId: events.hostId, hostStatus: hosts.status })
          .from(events)
          .innerJoin(hosts, eq(hosts.id, events.hostId))
          .where(eq(events.id, seen.eventId))
          .for("share", { of: [events, hosts] })
      )[0]!;
      const bk = (await tx.select().from(bookings).where(eq(bookings.id, id)).for("update"))[0]!;
      const [had] = await tx.select().from(refundRequests).where(eq(refundRequests.bookingId, bk.id));
      if (had) return askStatus(had.status, bk.status) === "open" ? { ask: had, bk, fresh: null } : fail(c, 409, "asked", "You've already asked for a refund on this ticket.");
      if (bk.status !== "confirmed") return fail(c, 409, "notNow", "This ticket is already cancelled.");
      if (bk.admitted > 0) return fail(c, 409, "checkedIn", "You've checked in, so this ticket can't be refunded.");
      if (await friendsIn(tx, bk.id)) return fail(c, 409, "checkedIn", "A friend on this booking has checked in, so it can't be refunded.");
      if (e.status !== "published" || !e.startsAt || e.startsAt.getTime() <= now()) return fail(c, 409, "started", "The event has started, so a refund can't be asked for now.");
      const [p] = await tx.select().from(payments).where(and(eq(payments.bookingId, bk.id), eq(payments.status, "paid")));
      if (!p?.razorpayPaymentId) return fail(c, 409, "notPaid", "This ticket wasn't paid for in Orbit, so there's nothing to refund.");
      const amount = backOf(p, await askedBack(tx, p));
      if (amount <= 0) return fail(c, 409, "nothingBack", "What you paid for this ticket has already come back.");
      const [ask] = await tx
        .insert(refundRequests)
        .values({ bookingId: bk.id, paymentId: p.id, eventId: bk.eventId, reason: b.reason, amountPaise: amount, createdAt: at(), updatedAt: at() })
        .returning();
      return { ask: ask!, bk, fresh: { title: e.title, hostId: e.hostId, hostStatus: e.hostStatus, startsAt: e.startsAt, hours: e.hours } };
    });
    if (done instanceof Response) return done;
    if (done.fresh) {
      // Every Admin, with the amount and until when it's theirs; never the buyer's name or words (lock screens).
      const e = done.fresh;
      const theirs = decides({ createdAt: done.ask.createdAt, startsAt: e.startsAt, hours: e.hours, hostStatus: e.hostStatus }, now()) === "host";
      await tell(notify, await adminsOf(db, e.hostId), "refundRequested", {
        hostId: e.hostId, eventId: done.ask.eventId, title: e.title, amountPaise: done.ask.amountPaise,
        until: theirs ? hostUntil(done.ask.createdAt, e.startsAt, e.hours).toISOString() : null,
      }, `refundAsk:${done.ask.id}`);
    }
    return c.json(ticketAsk(done.ask, done.bk.status), done.fresh ? 201 : 200);
  });

  // POST /me/tickets/:id/change-refund (EVENT17; Money flow, Refunds): once its host moved the start by more than 2 hours
  // or changed the place (events.movedAt), a holder whose order came before that gets everything left on it back, fee
  // included, as a cancel sends it, with nobody to answer: within 7 days of the change, before the start and before
  // anyone on the ticket is in. The host bears Orbit's buyer fee and commission on it, as on a cancel (B50): added to the
  // event's charge, which earnings take off. Locks: the person (mine), the event (it serialises the charge's update and
  // waits for a cancel, which takes the event first), the ticket, then its payment. Answers what comes back.
  // ponytail: settle holds a payment before its person, so a paid-twice webhook on this very payment at the same moment
  // can deadlock with this (40P01, a 500; tapping again works), as answer() has it; markRefund (the refund, its payment,
  // then the buyer's inbox) can meet it the same way.
  app.post("/me/tickets/:id/change-refund", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    if (!rz) return off(c);
    const userId = c.var.user.id;
    const done = await mine(db, c, userId, async (tx) => {
      // A booking's event never changes, so it's read unlocked to lock the event first.
      const [seen] = await tx.select({ eventId: bookings.eventId }).from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, userId)));
      if (!seen) return nothing(c);
      const e = (await tx.select().from(events).where(eq(events.id, seen.eventId)).for("update"))[0]!;
      const bk = (await tx.select().from(bookings).where(eq(bookings.id, id)).for("update"))[0]!;
      const t = now();
      if (bk.status !== "confirmed" || e.status !== "published") return fail(c, 409, "notNow", "This ticket is already cancelled.");
      if (bk.admitted > 0) return fail(c, 409, "checkedIn", "You've checked in, so this ticket can't be refunded.");
      if (await friendsIn(tx, bk.id)) return fail(c, 409, "checkedIn", "A friend on this booking has checked in, so it can't be refunded.");
      if (!e.startsAt || e.startsAt.getTime() <= t) return fail(c, 409, "started", "The event has started, so a refund can't be asked for now.");
      if (!e.movedAt) return fail(c, 409, "noChange", "This event's date and place haven't changed, so this refund isn't open.");
      const until = e.movedAt.getTime() + CHANGE_REFUND_FOR;
      if (t >= until) return fail(c, 409, "refundClosed", `The 7 days for a refund after the change ended on ${india(new Date(until))}.`);
      const [p] = await tx.select().from(payments).where(and(eq(payments.bookingId, bk.id), eq(payments.status, "paid"))).for("update");
      if (!p?.razorpayPaymentId) return fail(c, 409, "notPaid", "This ticket wasn't paid for in Orbit, so there's nothing to refund.");
      // The order, not the booking: one paid while the date moved was made for the old date.
      if (p.createdAt.getTime() >= e.movedAt.getTime()) return fail(c, 409, "bookedAfter", "You booked after the change, so this refund isn't open.");
      const amount = p.amountPaise - (await askedBack(tx, p));
      if (amount <= 0) return fail(c, 409, "nothingBack", "What you paid for this ticket has already come back.");
      // Read before this refund is written, as the cancel reads it: what Orbit still has on the sale, at most.
      const charge = cancelCharge([p], await refundsOf(tx, [p.id]));
      const at = new Date(t);
      await tx.update(bookings).set({ status: "cancelled", cancelledAt: at, link: null }).where(eq(bookings.id, bk.id));
      await endClaims(tx, notify, bk.id, at); // it paid for the seats friends claimed too
      await tx.update(payments).set({ status: "refundPending", updatedAt: at }).where(eq(payments.id, p.id));
      const refundId = await autoRefund(tx, p, p.razorpayPaymentId, "The date or place changed", at, amount);
      if (charge > 0) await tx.update(events).set({ cancelChargePaise: sql`${events.cancelChargePaise} + ${charge}` }).where(eq(events.id, e.id));
      // With the refund, so a rollback takes the notice too; refundSent follows once Razorpay has sent the money.
      await notify({ to: { userId }, kind: "refundApproved", data: { eventId: e.id, title: e.title, amountPaise: amount }, key: `changeRefund:${bk.id}` }, tx);
      return { refundId, amount };
    });
    if (done instanceof Response) return done;
    await sendRefund(db, rz, notify, done.refundId, now(), true);
    return c.json({ amountPaise: done.amount } satisfies ChangeRefunded);
  });

  // GET /hosts/:id/refund-requests?event=: the host's asks, newest first, for its Admins; anyone else gets the same 404
  // as GET /hosts/:id/money. `event`: one event's.
  app.get("/hosts/:id/refund-requests", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    if (t?.mine.role !== "admin") return nothing(c);
    const event = c.req.query("event");
    return c.json(await asksWhere(db, and(eq(events.hostId, t.host.id), event && isUuid(event) ? eq(refundRequests.eventId, event) : undefined), now()));
  });

  // GET /galaxy/money/refund-requests?page=: the asks that are Orbit's to answer (orbitAsks), 50 a page, with the total;
  // with no page (the HQ app), the first 500, as an array.
  app.get("/galaxy/money/refund-requests", ...staff, async (c) => {
    const p = askedPage(c), at = now();
    if (!p) return c.json(await orbitAsks(db, at));
    return c.json({ asks: await orbitAsks(db, at, p), total: await orbitAskCount(db, at), page: p.page, pageSize: p.limit } satisfies RefundAsks);
  });

  for (const verdict of ["approve", "decline"] as const) {
    const as = verdict === "approve" ? "approved" : "declined";

    // POST /hosts/:id/refund-requests/:rid/approve {reason?} | decline {reason}: an Admin, while the ask is the host's.
    // The buyer reads the reason. Logged on the host.
    app.post(`/hosts/:id/refund-requests/:rid/${verdict}`, cap, auth, async (c) => {
      const rid = c.req.param("rid");
      const b = await parse(c, verdict === "approve" ? ApproveRefund : MoneyReason);
      if (!b) return invalid(c);
      const t = await teamOf(db, c.req.param("id"), c.var.user.id);
      if (t?.mine.role !== "admin" || !isUuid(rid)) return nothing(c);
      if (verdict === "approve" && !rz) return off(c);
      const userId = c.var.user.id;
      const done = await db.transaction(async (tx) => {
        // The seat again, under the host's shared lock as PATCH reads it: an Admin removed since the first read doesn't answer.
        // ponytail: a removal landing while answer() waits on the ticket's locks still slips by; a seat lock would cycle with a
        // removal that suspends the host.
        await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, t.host.id)).for("share");
        const [seat] = await tx
          .select({ id: teamRoles.id })
          .from(teamRoles)
          .where(and(eq(teamRoles.hostId, t.host.id), eq(teamRoles.userId, userId), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
        if (!seat) return { no: [404, "notFound", "There's nothing here."] } satisfies No;
        const a = await answer(tx, notify, rid, as, b.reason ?? null, { userId, as: "host", hostId: t.host.id }, now());
        if ("no" in a) return a;
        await tx.insert(auditLog).values({
          actorId: userId, action: `refunds.${verdict}`, reason: b.reason ?? null, targetHost: a.hostId, targetUser: a.buyerId,
          data: { askId: rid, bookingId: a.ask.bookingId, refundId: a.refundId, amountPaise: verdict === "approve" ? a.ask.amountPaise : null }, at: at(),
        });
        return a;
      });
      if ("no" in done) return fail(c, ...done.no);
      if (done.refundId) await sendRefund(db, rz!, notify, done.refundId, now(), true);
      return c.json(await one(rid));
    });

    // POST /galaxy/money/refund-requests/:rid/approve | decline {reason}: holders of Refunds, once the ask is Orbit's,
    // never on a host they're on or their own ask. The buyer reads the reason; it's logged and emailed to every holder of Refunds.
    app.post(`/galaxy/money/refund-requests/:rid/${verdict}`, cap, ...staff, async (c) => {
      const rid = c.req.param("rid");
      if (!isUuid(rid)) return nothing(c);
      const b = await parse(c, MoneyReason);
      if (!b) return invalid(c);
      if (verdict === "approve" && !rz) return fail(c, 503, "paymentsOff", "Razorpay isn't set up on this server.");
      const [h] = await db
        .select({ hostId: events.hostId, userId: bookings.userId })
        .from(refundRequests)
        .innerJoin(events, eq(events.id, refundRequests.eventId))
        .innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
        .where(eq(refundRequests.id, rid));
      if (!h) return nothing(c);
      if (await isOwn(db, c.var.user, h.userId)) return ownBooking(c);
      if (await onHost(db, h.hostId, c.var.user, now())) return ownHost(c);
      const actorId = c.var.actor.id;
      const action = `money.refundAsk.${verdict}`;
      const done = await db.transaction(async (tx) => {
        const a = await answer(tx, notify, rid, as, b.reason, { userId: actorId, as: "orbit" }, now());
        if ("no" in a) return a;
        await tx.insert(auditLog).values({
          actorId, action, reason: b.reason, targetHost: a.hostId, targetUser: a.buyerId,
          data: { askId: rid, bookingId: a.ask.bookingId, refundId: a.refundId, amountPaise: verdict === "approve" ? a.ask.amountPaise : null }, at: at(),
        });
        return a;
      });
      if ("no" in done) return fail(c, ...done.no);
      if (done.refundId) await sendRefund(db, rz!, notify, done.refundId, now(), true);
      await tell(notify, await holdersOf(db, ["refunds"], at()), "staffRiskyAction", { action, reason: b.reason, by: actorId });
      return c.json(await one(rid));
    });
  }

  return app;
}
