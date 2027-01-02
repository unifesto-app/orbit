import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, max, ne, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { couponPrice, feeTerms, type FreeByCoupon, type MyPayment, type MyRefund, type MySlot, type PayOrder, PayRequest, slotPrice, type Verified, VerifyPayment } from "@orbit/contract";
import { isDemoHost } from "../auth/review.ts";
import type { Deps } from "../auth/routes.ts";
import type { Db } from "../db/index.ts";
import { bookings, doorSales, events, failedWebhooks, hosts, payments, razorpayEvents, refunds, stationClaims, stations, ticketTypes, users, venues } from "../db/schema.ts";
import { NAME_IT, seatCheck, tokens } from "../bookings.ts";
import { type Coupon, couponNo, couponOn, couponStill, freeNo } from "../coupons.ts";
import { doorLate, doorOn, stateFor, takeDoor } from "../door.ts";
import { ANSWERS, answersFor, stillAsked } from "../questions.ts";
import { scrub } from "../instrument.ts";
import { namesFor } from "../seats.ts";
import { nameTaken, paidName, TAKEN } from "../teams.ts";
import { notAllowed, objectionable } from "../words.ts";
import { type Env, fail, invalid, isUuid, type Notify, parse, signedIn, taken, type Tx } from "../http.ts";
import { mine } from "../saves.ts";
import { cancelBack, cancelCut, cancelOf, confirmHold, lockHold, noShow } from "../slots/hold.ts";
import { holdOut, stationRow, tellCancelled, tellTeam } from "../slots/routes.ts";
import { indiaMidnight, timeLabel } from "../slots/rules.ts";
import { tellQueue } from "../roles/access.ts";
import { noteDispute, pollDisputes } from "./disputes.ts";
import { type Razorpay, type RzDispute, type RzPayment, type RzRefund, stillOpen } from "./razorpay.ts";

// Paying for a ticket (Money flow; Booking flow, "Paying"; X2). The app asks for an order (/pay), Razorpay's checkout
// takes the money, and whichever comes first of the app's /verify, Razorpay's webhook or the 15-minute poller settles
// it, once: a seat if one is still there, else the whole amount back, fee included. No seat is held while paying.
// Payment states only move forward (created → paid → refunded), so events out of order are safe.

const MIN = 60_000;
const HOUR = 60 * MIN;
const IST = 330 * MIN; // India time, fixed UTC+5:30: a failed-refund notice's day
export const ORDER_LIFE = 30 * MIN; // an order nobody paid is expired after this, and holds its coupon's uses till then (coupons.ts)
const POLL_AFTER = 5 * MIN; // the poller asks Razorpay about orders older than this
const RETRY_FOR = 24 * HOUR; // a failed refund retries hourly for this long, then waits for staff in Galaxy
export const LATE_FOR = 24 * HOUR; // failed and expired orders are still asked about this long, so late money settles
const MAX_ASKED = 20; // the most of a buyer's other orders one /pay asks Razorpay about, all at once
const FIRST_TRY = 15 * MIN; // a new refund's first try is its sender's; the poller takes over after this
export const CLAIM = 10 * MIN; // a send in flight holds its refund this long

type Pay = typeof payments.$inferSelect;
type Settled = { status: Pay["status"]; bookingId: string | null; refundIds: string[]; reason?: string };

// Why a payment that found no seat went back: seatCheck's code (fewLeft, cancelled, ended, closed, tooMany, booked, …), doorLate
// or otherTicket (bookedSince), kept in its automatic refund's reason by settle. Undefined for anything else.
const COULDNT = "Couldn't confirm: ";
export const reasonOf = async (q: Db | Tx, paymentId: string) => {
  const [r] = await q
    .select({ reason: refunds.reason })
    .from(refunds)
    .where(and(eq(refunds.paymentId, paymentId), eq(refunds.kind, "auto"), sql`${refunds.reason} like ${COULDNT + "%"}`));
  return r?.reason.slice(COULDNT.length);
};

const off = (c: Context) => fail(c, 503, "paymentsOff", "Paying isn't working right now. Try again later.");
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

// The lines of an order, or of the terms it would be made on.
export const breakdownOf = (p: Pick<Pay, "unitPricePaise" | "quantity" | "feeIncluded" | "buyerFeePaise" | "amountPaise">) =>
  ({ pricePaise: p.unitPricePaise * p.quantity, feePaise: p.feeIncluded ? 0 : p.buyerFeePaise, feeIncluded: p.feeIncluded, amountPaise: p.amountPaise });
// `code`: its coupon's, on an order made with one.
const orderOf = (p: Pay, keyId: string, already: boolean, coupon?: Pick<Coupon, "code" | "percent"> | null): PayOrder => ({
  orderId: p.razorpayOrderId,
  amountPaise: p.amountPaise,
  keyId,
  already,
  breakdown: {
    ...breakdownOf(p),
    ...(coupon && { fullPaise: (p.unitPricePaise + p.couponOffPaise) * p.quantity, coupon: { code: coupon.code, offPaise: p.couponOffPaise * p.quantity, percent: coupon.percent } }),
  },
});

// An automatic refund row (the whole of one Razorpay payment unless `amount` says less), sent after the transaction
// commits by whoever made it; the poller only takes it after FIRST_TRY.
// `kind` "request": the payer's own cancel, or their refund ask approved (refund-requests.ts).
export const autoRefund = async (tx: Tx, p: Pay, razorpayPaymentId: string, reason: string, at: Date, amount = p.amountPaise, kind: "auto" | "request" = "auto") => {
  const [r] = await tx
    .insert(refunds)
    .values({ paymentId: p.id, razorpayPaymentId, amountPaise: amount, reason, kind, nextAttemptAt: new Date(at.getTime() + FIRST_TRY), createdAt: at, updatedAt: at })
    .returning({ id: refunds.id });
  return r!.id;
};

// Everything asked back on a payment's own Razorpay payment so far, open and failed refunds too. A second payment on the
// same order (paid twice) has refunds of its own, which never count against this one.
export const askedBack = async (q: Db | Tx, p: Pick<Pay, "id" | "razorpayPaymentId">) =>
  p.razorpayPaymentId
    ? (
        await q
          .select({ n: sql<number>`coalesce(sum(${refunds.amountPaise}), 0)::int` })
          .from(refunds)
          .where(and(eq(refunds.paymentId, p.id), eq(refunds.razorpayPaymentId, p.razorpayPaymentId)))
      )[0]!.n
    : 0;

// Every paid payment matching `where` goes back in full (less anything already asked back), inside the caller's
// transaction: an event cancelled, an account deleted. Returns the refund ids to send once it commits.
export async function refundPaid(tx: Tx, where: SQL, reason: string, at: Date) {
  const ids: string[] = [];
  for (const p of await tx.select().from(payments).where(and(eq(payments.status, "paid"), where)).for("update")) {
    await tx.update(payments).set({ status: "refundPending", updatedAt: at }).where(eq(payments.id, p.id));
    const left = p.amountPaise - (await askedBack(tx, p));
    if (left > 0) ids.push(await autoRefund(tx, p, p.razorpayPaymentId!, reason, at, left));
  }
  return ids;
}

// Whether this money is late on a payment that failed, or whose order ran out, and its payer has got another ticket at the
// event since they tried it, and still holds it. They were told it didn't go through and picked again, so it would be a
// second ticket nobody asked for. A try begun after the other was booked is one they meant, whatever failed before it on
// the same order. Read under the person's lock, which every booking of theirs is made under.
// ponytail: one still `created` can't be told from two types bought on purpose, so both stand; so they do when the late
// money lands before the second order's does, and when a friend's seat claimed since was booked before (it keeps its date).
const bookedSince = async (tx: Tx, p: Pay, paid: Pick<RzPayment, "created_at">) => {
  if (p.status !== "failed" && p.status !== "expired") return false;
  const tried = new Date(Math.max(p.createdAt.getTime(), (paid.created_at ?? 0) * 1000)); // never before its order
  const [b] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.userId, p.userId), eq(bookings.eventId, p.eventId!), eq(bookings.status, "confirmed"), gt(bookings.createdAt, tried)))
    .limit(1);
  return !!b;
};

// Money landed on `orderId` (Razorpay payment `paid`): one transaction, the payment row locked first, then book()'s
// locks (the person, the event, the ticket type) and its checks again. Null for an order that isn't ours.
// It never looks at the coupon (EVENT19): money that lands late books at the price paid, even past the code's last use.
// Paid on the Door's QR (EVENT15), it books until check-in closes, but not once the QR's 30 minutes are up: whoever was
// paying has gone, and nobody could refund the ticket. It lets nobody in. The QR is the last lock.
// Late money goes back whole when they've got another ticket since (bookedSince), but not a Door sale's or a team's.
// Lock order: payment before person and event. Nothing holding a person or an event waits on an open payment: /pay
// expires an old order holding it before the event, once its check's locks are gone; event cancel and account deletion lock only paid payments,
// which settle never waits on the person or event for.
export async function settle(db: Db, notify: Notify, orderId: string, paid: Pick<RzPayment, "id" | "fee" | "tax" | "created_at">, now: number): Promise<Settled | null> {
  const at = new Date(now);
  return db.transaction(async (tx): Promise<Settled | null> => {
    const [p] = await tx.select().from(payments).where(eq(payments.razorpayOrderId, orderId)).for("update");
    if (!p) return null;
    const costs = { razorpayFeePaise: paid.fee ?? p.razorpayFeePaise, razorpayTaxPaise: paid.tax ?? p.razorpayTaxPaise };
    if (p.status === "paid" || p.status === "refundPending" || p.status === "refunded") {
      const same: Settled = { status: p.status, bookingId: p.bookingId, refundIds: [], reason: p.bookingId ? undefined : await reasonOf(tx, p.id) };
      if (p.razorpayPaymentId === paid.id) {
        // The webhook after /verify: nothing to do but keep Razorpay's fee once it reports it.
        if (paid.fee != null && p.razorpayFeePaise == null) await tx.update(payments).set({ ...costs, updatedAt: at }).where(eq(payments.id, p.id));
        return same;
      }
      // A second payment on one order: it goes back whole, once.
      const [had] = await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.razorpayPaymentId, paid.id));
      if (had) return same;
      const id = await autoRefund(tx, p, paid.id, "Paid twice on one order", at);
      await notify({ to: { userId: p.userId }, kind: "paidTwice", data: { eventId: p.eventId }, key: `refund:${id}` }, tx);
      return { ...same, refundIds: [id] };
    }
    // A demo for app review (auth/review-events.ts), paid for though the notes ask not to: never a sale, so it goes back.
    if (await isDemoHost(tx, p.hostId)) {
      await tx.update(payments).set({ status: "refundPending", razorpayPaymentId: paid.id, ...costs, updatedAt: at }).where(eq(payments.id, p.id));
      const id = await autoRefund(tx, p, paid.id, COULDNT + "demo", at);
      await notify({ to: { userId: p.userId }, kind: "soldOutWhilePaying", data: { eventId: p.eventId, reason: "demo" }, key: `refund:${id}` }, tx);
      return { status: "refundPending", bookingId: null, refundIds: [id], reason: "demo" };
    }
    // created, failed or expired: give the seat, or give the money back.
    if (p.kind === "slot") {
      // confirmHold takes the hold's locks (person, host, venue, station, claim) after this payment's: the same order.
      const ok = await confirmHold(tx, p.claimId!, now);
      if (!ok.ok) {
        // Booked already (an older order on this hold paid first): this one is a second payment, not a lost slot.
        const [c] = ok.error === "notHeld" ? await tx.select({ status: stationClaims.status }).from(stationClaims).where(eq(stationClaims.id, p.claimId!)) : [];
        const reason = c?.status === "paid" ? "booked" : ok.error;
        await tx.update(payments).set({ status: "refundPending", razorpayPaymentId: paid.id, ...costs, updatedAt: at }).where(eq(payments.id, p.id));
        const id = await autoRefund(tx, p, paid.id, COULDNT + reason, at);
        const kind = reason === "booked" ? "paidTwice" : "soldOutWhilePaying";
        await notify({ to: { userId: p.userId }, kind, data: { claimId: p.claimId, hostId: p.hostId, reason }, key: `refund:${id}` }, tx);
        return { status: "refundPending", bookingId: null, refundIds: [id], reason };
      }
      await tx.update(payments).set({ status: "paid", slotBooked: true, razorpayPaymentId: paid.id, ...costs, updatedAt: at }).where(eq(payments.id, p.id));
      await tellTeam(tx, notify, ok.claim);
      return { status: "paid", bookingId: null, refundIds: [] };
    }
    // book()'s locks: the person, then seatCheck's event and its host (shared), then the ticket type.
    const [u] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, p.userId), isNull(users.deletedAt))).for("update");
    const [door] = p.doorSaleId ? await tx.select().from(doorSales).where(eq(doorSales.id, p.doorSaleId)) : [];
    const seat = u
      ? await seatCheck(tx, { userId: p.userId, eventId: p.eventId!, ticketTypeId: p.ticketTypeId!, quantity: p.quantity, paid: true, door: !!door }, now)
      : ({ error: "signedOut" } as const);
    const ok = "error" in seat
      ? seat
      : door && doorLate(door, now)
        ? ({ error: "doorLate" } as const)
        : !door && !seat.team && (await bookedSince(tx, p, paid))
          ? ({ error: "otherTicket" } as const)
          : seat;
    if ("error" in ok) {
      await tx.update(payments).set({ status: "refundPending", razorpayPaymentId: paid.id, ...costs, updatedAt: at }).where(eq(payments.id, p.id));
      const id = await autoRefund(tx, p, paid.id, COULDNT + ok.error, at);
      const kind = ok.error === "booked" ? "paidTwice" : "soldOutWhilePaying";
      await notify({ to: { userId: p.userId }, kind, data: { eventId: p.eventId, reason: ok.error }, key: `refund:${id}` }, tx);
      return { status: "refundPending", bookingId: null, refundIds: [id], reason: ok.error };
    }
    const [b] = await tx
      .insert(bookings)
      .values({ userId: p.userId, eventId: p.eventId!, ticketTypeId: p.ticketTypeId!, quantity: p.quantity, source: "orbit", ...tokens(), names: p.names, answers: p.answers, teamName: ok.team ? await paidName(tx, p.eventId!, p.teamName) : null, createdAt: at })
      .returning({ id: bookings.id });
    await tx.update(payments).set({ status: "paid", razorpayPaymentId: paid.id, bookingId: b!.id, names: [], teamName: null, answers: [], ...costs, updatedAt: at }).where(eq(payments.id, p.id));
    if (door) await tx.update(doorSales).set({ bookingId: b!.id }).where(eq(doorSales.id, door.id));
    return { status: "paid", bookingId: b!.id, refundIds: [] };
  });
}

// What Razorpay says about one of our refunds, applied forward only: processed is final, and a payment is refunded once
// its processed refunds cover it. A failure retries hourly for a day from the refund's start. The payer hears once.
export async function markRefund(db: Db, notify: Notify, refundId: string, rz: Pick<RzRefund, "id" | "status">, now: number) {
  const at = new Date(now);
  const failed = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).for("update");
    if (!r || r.status === "processed") return;
    // A failure of an earlier try, once a newer refund is on the row, says nothing about the newer one.
    if (rz.status === "failed" && r.razorpayRefundId && r.razorpayRefundId !== rz.id) return;
    if (rz.status === "processed") {
      await tx.update(refunds).set({ status: "processed", razorpayRefundId: rz.id, nextAttemptAt: null, updatedAt: at }).where(eq(refunds.id, r.id));
      const [p] = await tx.select().from(payments).where(eq(payments.id, r.paymentId)).for("update");
      // Only refunds of the payment's own Razorpay payment count: a paid-twice refund leaves the ticket's payment paid.
      // A refundPending payment (all it will give back asked for: a player's cancel keeps the fee) is refunded once
      // every one of them is through.
      const [sum] = await tx
        .select({
          done: sql<number>`coalesce(sum(${refunds.amountPaise}) filter (where ${refunds.status} = 'processed'), 0)::int`,
          open: sql<number>`count(*) filter (where ${refunds.status} <> 'processed')::int`,
        })
        .from(refunds)
        .where(and(eq(refunds.paymentId, r.paymentId), eq(refunds.razorpayPaymentId, p?.razorpayPaymentId ?? "")));
      if (p && (sum!.done >= p.amountPaise || (p.status === "refundPending" && sum!.open === 0)) && p.status !== "refunded") await tx.update(payments).set({ status: "refunded", updatedAt: at }).where(eq(payments.id, p.id));
      await notify({ to: { userId: p!.userId }, kind: "refundSent", data: { eventId: p!.eventId, amountPaise: r.amountPaise }, key: `refundSent:${r.id}` }, tx);
    } else if (rz.status === "failed") {
      await tx.update(refunds).set({ status: "failed", razorpayRefundId: rz.id, nextAttemptAt: retryAt(r.createdAt, now), updatedAt: at }).where(eq(refunds.id, r.id));
      return true;
    } else {
      await tx.update(refunds).set({ status: "sent", razorpayRefundId: rz.id, nextAttemptAt: null, updatedAt: at }).where(eq(refunds.id, r.id));
    }
  });
  if (failed) await refundFailedNotice(db, notify, refundId, now);
}
// Holders of Money hear of a failed refund (HQ PR 17) once: the key holds through the hourly retries and Galaxy's. An
// event's refunds share one a day (India time), so a cancelled event's hundreds failing together tell them once.
const refundFailedNotice = async (db: Db, notify: Notify, refundId: string, now: number) => {
  try {
    const [r] = await db
      .select({ amountPaise: refunds.amountPaise, title: events.title, eventId: events.id })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .leftJoin(events, eq(events.id, payments.eventId))
      .where(eq(refunds.id, refundId));
    const key = r?.eventId ? `refund:${r.eventId}:${new Date(now + IST).toISOString().slice(0, 10)}` : `refund:${refundId}`;
    if (r) await tellQueue(db, notify, ["refunds"], "staffRefundFailed", { title: r.title, amountPaise: r.amountPaise }, key, new Date(now));
  } catch (e) {
    console.error(`[notify] staffRefundFailed not sent to staff (${(e as { code?: string })?.code ?? "error"})`);
  }
};
// The next hourly try, or null once a day from the start has passed (Galaxy's Refunds shows it then).
const retryAt = (start: Date, now: number) => (now + HOUR <= start.getTime() + RETRY_FOR ? new Date(now + HOUR) : null);

// Sends one refund to Razorpay, or finds the one it already made under our id (the receipt), then records what Razorpay
// says. A failure is kept for the next try; it never throws.
// The row is claimed first, in one statement: only a send that moves its next try forward goes on, so two senders at
// once (the poller and Galaxy, two pollers) make one refund, whatever Razorpay does with a repeated receipt. `first`:
// the try of whoever just made the row, which waits FIRST_TRY for nobody else.
export async function sendRefund(db: Db, rz: Razorpay, notify: Notify, refundId: string, now: number, first = false) {
  const [r] = await db
    .update(refunds)
    .set({ attempts: sql`${refunds.attempts} + 1`, nextAttemptAt: new Date(now + CLAIM) })
    .where(
      and(
        eq(refunds.id, refundId),
        inArray(refunds.status, ["requested", "sent", "failed"]),
        first ? and(eq(refunds.status, "requested"), eq(refunds.attempts, 0)) : or(isNull(refunds.nextAttemptAt), lte(refunds.nextAttemptAt, new Date(now))),
      ),
    )
    .returning();
  if (!r) return;
  try {
    const ours = (await rz.refundsOf(r.razorpayPaymentId)).filter((x) => x.id === r.razorpayRefundId || x.receipt === r.id || x.notes?.refund_id === r.id);
    const live = ours.find((x) => x.status !== "failed");
    const dead = ours.find((x) => x.id === r.razorpayRefundId) ?? ours[0];
    // One on its way is followed; a failure we haven't recorded yet is recorded (the hourly retry sends anew); else send.
    const sent = live ?? (dead && r.status !== "failed" ? dead : await rz.refund(r.razorpayPaymentId, r.amountPaise, r.id));
    await markRefund(db, notify, r.id, sent, now);
  } catch (e) {
    console.error("[refunds]", r.id, (e as Error).message);
    // A sent one stays sent: an error asking about it says nothing about the refund itself (the claim retries it).
    const moved = await db
      .update(refunds)
      .set({ status: "failed", nextAttemptAt: retryAt(r.createdAt, now), updatedAt: new Date(now) })
      .where(and(eq(refunds.id, r.id), inArray(refunds.status, ["requested", "failed"])))
      .returning({ id: refunds.id });
    // From the second try on: a first try's blip (a timeout asking Razorpay) is tried again within the hour anyway.
    if (moved.length && r.attempts >= 2) await refundFailedNotice(db, notify, r.id, now);
  }
}

export const settleAndSend = async (db: Db, rz: Razorpay, notify: Notify, orderId: string, paid: Pick<RzPayment, "id" | "fee" | "tax" | "created_at">, now: number) => {
  const s = await settle(db, notify, orderId, paid, now);
  for (const id of s?.refundIds ?? []) await sendRefund(db, rz, notify, id, now, true);
  return s;
};

// Every 15 minutes (server.ts): orders over 5 minutes old are asked about and settled if Razorpay captured money on
// them, and expired at 30 minutes; failed and expired ones under a day old are asked too, so late money settles (a seat,
// or the money back); refunds due a try are sent again; sent ones an hour old are asked about, in case a webhook was
// lost; disputes are read again (pollDisputes); refused webhooks over 30 days old go.
// ponytail: one Razorpay call per open order and per open refund each pass; batch by time range (GET /payments?from=)
// if there are ever hundreds open at once.
export async function pollPayments({ db, rz, notify, now }: { db: Db; rz: Razorpay; notify: Notify; now: number }) {
  const open = await db
    .select()
    .from(payments)
    .where(
      or(
        and(eq(payments.status, "created"), lte(payments.createdAt, new Date(now - POLL_AFTER))),
        and(inArray(payments.status, ["failed", "expired"]), gte(payments.createdAt, new Date(now - LATE_FOR))),
      ),
    );
  for (const p of open) {
    try {
      const got = (await rz.orderPayments(p.razorpayOrderId)).find((x) => x.status === "captured");
      if (got) await settleAndSend(db, rz, notify, p.razorpayOrderId, got, now);
      else if (p.status === "created" && p.createdAt.getTime() <= now - ORDER_LIFE)
        await db.update(payments).set({ status: "expired", updatedAt: new Date(now) }).where(and(eq(payments.id, p.id), eq(payments.status, "created")));
    } catch (e) {
      console.error("[payments]", p.id, scrub((e as Error).message)); // a failed query's text has its params, names among them
    }
  }
  const due = await db
    .select({ id: refunds.id })
    .from(refunds)
    .where(
      or(
        and(inArray(refunds.status, ["requested", "failed"]), lte(refunds.nextAttemptAt, new Date(now))),
        and(eq(refunds.status, "sent"), lte(refunds.updatedAt, new Date(now - HOUR))),
      ),
    );
  for (const r of due) await sendRefund(db, rz, notify, r.id, now);
  await pollDisputes({ db, rz, notify, now });
  await db.delete(failedWebhooks).where(lt(failedWebhooks.receivedAt, new Date(now - 30 * 24 * HOUR)));
}

// A refused webhook's note for Galaxy: the event and its ids, never the body (it carries the payer's contacts).
const excerptOf = (body: string) => {
  try {
    const j = JSON.parse(body) as { event?: string; payload?: Record<string, { entity?: { id?: string } }> };
    return JSON.stringify({ event: j.event, ids: Object.fromEntries(Object.entries(j.payload ?? {}).map(([k, v]) => [k, v?.entity?.id])) }).slice(0, 500);
  } catch {
    return `unreadable, ${body.length} bytes`;
  }
};

type Hook = {
  event: string;
  payload?: { payment?: { entity: RzPayment }; refund?: { entity: RzRefund }; dispute?: { entity: RzDispute } };
};

export function paymentsRoutes({ db, store, secret, notify, razorpay: rz, now = Date.now, festNames }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const refused = { minute: 0, n: 0 }; // refused webhooks kept this minute

  // POST /events/:id/pay {ticketTypeId, quantity}: every check book() makes, then an order on the host's fee plan with
  // the terms frozen. The person's open order for this ticket type comes back as it is ("You're already paying") when
  // it's for the same seats on the same terms; otherwise it's expired and a new one made (money landing on the old one
  // later still settles: a seat if there is one and nothing else booked since, else it goes back). With a `coupon` (EVENT19) the terms are on the price
  // after it, and only an order on the same one, inside its ORDER_LIFE, comes back: as it is, even if the code has been
  // stopped or has ended since, as its price is frozen. A refusal leaves the open order as it was, and so does a code that
  // makes the tickets free: that answers FreeByCoupon and writes nothing, and /book books it.
  // Not while another of their orders for this event may still be paid (API39, as a venue's holds): both could book, or one
  // go back in days. Razorpay is asked about those from the last hour, 10 times a minute a person and 20 orders
  // at most, and only when there are any. The refusal names the order, so a page that never knew it can follow it.
  // ponytail: asked outside any lock, so a payment started on another phone in that moment slips through.
  // With a `door` (EVENT15; door.ts): on the Door's QR, which the first order written on it takes. An open order for the
  // same is used again and tied to it. Given back without one, it stays tied while the QR can take an order, so the Door hears.
  app.post("/events/:id/pay", auth, async (c) => {
    if (!rz) return off(c);
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const b = await parse(c, PayRequest);
    if (!b) return invalid(c);
    if (b.names?.some(objectionable) || (b.teamName && objectionable(b.teamName)) || b.answers?.some((a) => objectionable(a.answer))) return notAllowed(c);
    const userId = c.var.user.id;
    const openOf = async (q: Db | Tx, tierId: string) =>
      (await q.select().from(payments).where(and(eq(payments.userId, userId), eq(payments.ticketTypeId, tierId), eq(payments.status, "created"))))[0];
    const changed = () => fail(c, 409, "changed", "Your order just changed. Try again.");
    // The order's time (EVENT17's "ordered before the move") is read under seatCheck's lock on the event, which a move
    // waits for: a move committed before it was seen by the check, one after it comes later than this.
    let at = new Date(now());
    const checked = await mine(db, c, userId, async (tx) => {
      const door = b.door ? await doorOn(tx, b.door, { eventId: id, userId, ...b }, now()) : undefined;
      if (door === null) return nothing(c);
      if (door && "error" in door) return fail(c, 409, door.error, door.message);
      const ok = await seatCheck(tx, { userId, eventId: id, ticketTypeId: b.ticketTypeId, quantity: b.quantity, paid: true, door: !!door }, now());
      if ("error" in ok) return fail(c, ok.status, ok.error, ok.message, ok.extra);
      if (ok.team && !b.teamName) return fail(c, 409, "teamName", NAME_IT);
      if (ok.team && (await nameTaken(tx, id, b.teamName!))) return fail(c, 409, "teamTaken", TAKEN); // and again as the money lands (paidName)
      const teamName = ok.team ? b.teamName! : null;
      const open = await openOf(tx, ok.tier.id);
      // No page the QR opens is from before the questions: with none sent, the open order's stand, or they're missing.
      const answers = answersFor(ok.e.questions, ok.tier.id, b.answers ?? (door && (open?.answers ?? [])));
      if (!answers) return fail(c, 409, "answers", ANSWERS);
      at = new Date(now());
      const [h] = await tx.select({ plan: hosts.feePlan, included: hosts.feeIncluded }).from(hosts).where(eq(hosts.id, ok.e.hostId));
      const coupon = b.coupon ? await couponOn(tx, store, userId, id, b.coupon) : null;
      if (coupon && "error" in coupon) return fail(c, coupon.status ?? 409, coupon.error, coupon.message);
      const price = coupon ? couponPrice(ok.tier.pricePaise, coupon) : ok.tier.pricePaise;
      const offPaise = ok.tier.pricePaise - price;
      const terms = feeTerms(price, b.quantity, h!.plan, h!.included);
      const names = await namesFor(tx, festNames, ok.e, b.names);
      // An order made before the event moved (EVENT17) was for the old date, and would carry its change refund: a new one.
      const [ev] = await tx.select({ movedAt: events.movedAt }).from(events).where(eq(events.id, ok.e.id));
      const fresh = !ev?.movedAt || (open && open.createdAt.getTime() >= ev.movedAt.getTime());
      const sameCoupon = open && open.couponId === (coupon?.id ?? null) && open.couponOffPaise === offPaise && (!coupon || open.createdAt.getTime() > now() - ORDER_LIFE);
      if (open && fresh && sameCoupon && open.quantity === terms.quantity && open.amountPaise === terms.amountPaise && open.plan === terms.plan && open.feeIncluded === terms.feeIncluded)
        return { open, names, teamName, answers, coupon, door };
      const no = coupon && ((await couponNo(tx, coupon, { userId, tier: ok.tier, quantity: b.quantity }, now())) ?? (price === 0 ? await freeNo(tx, id, b.quantity) : null));
      if (no) return fail(c, 409, no.error, no.message, { left: no.left });
      if (coupon && price === 0) {
        const fullPaise = offPaise * b.quantity;
        return c.json({ free: true, breakdown: { pricePaise: 0, feePaise: 0, feeIncluded: terms.feeIncluded, amountPaise: 0, fullPaise, coupon: { code: coupon.code, offPaise: fullPaise, percent: coupon.percent } } } satisfies FreeByCoupon);
      }
      return { hostId: ok.e.hostId, tier: ok.tier, terms, names, teamName, answers, coupon, offPaise, door, stale: open?.id };
    });
    if (checked instanceof Response) return checked;
    const others = await db
      .select({ id: payments.razorpayOrderId })
      .from(payments)
      .where(
        and(
          eq(payments.userId, userId), eq(payments.eventId, id), eq(payments.kind, "ticket"), inArray(payments.status, ["created", "failed", "expired"]),
          gte(payments.createdAt, new Date(now() - HOUR)), "open" in checked ? ne(payments.id, checked.open!.id) : undefined,
        ),
      )
      .orderBy(desc(payments.createdAt));
    if (others.length) {
      if (others.length > MAX_ASKED || (await store.incr(`payask:${userId}`, MIN)) > 10) return fail(c, 429, "tooMany", "Too many tries. Wait a minute.");
      const last = await stillOpen(rz, others.map((o) => o.id), "[payments] pay");
      if (last === "unknown") return fail(c, 502, "paymentsDown", "We couldn't check your last payment for this event. Try again in a minute.");
      if (typeof last === "object") return fail(c, 409, "payOpen", "Your last payment for this event is still open. You can change your order once it settles, usually within 10 minutes.", { orderId: last.open });
    }
    if ("open" in checked) {
      // The same order, with the names, the team's and the answers as they are now (an app from before the questions sends
      // no answers: the order keeps the ones it has). Out of the person's lock, as the stale
      // one below, and held before the event (stillAsked), as settle holds them.
      const was = checked.open!;
      const { door } = checked;
      if (door || was.doorSaleId || JSON.stringify(was.names) !== JSON.stringify(checked.names) || was.teamName !== checked.teamName || (b.answers && !isDeepStrictEqual(was.answers, checked.answers))) {
        const no = await db.transaction(async (tx) => {
          const [held] = await tx.select({ doorSaleId: payments.doorSaleId }).from(payments).where(and(eq(payments.id, was.id), eq(payments.status, "created"))).for("update");
          if (!held) return door ? changed() : null;
          if (door) await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("key share"); // the QR's row will name them: before the event, as below
          if (!(await stillAsked(tx, id, checked.answers))) return fail(c, 409, "answers", ANSWERS);
          const used = door && (await takeDoor(tx, door.id, userId, now()));
          if (used) return fail(c, 409, used.error, used.message);
          const [on] = !door && held.doorSaleId ? await tx.select().from(doorSales).where(eq(doorSales.id, held.doorSaleId)) : [];
          const tied = on && stateFor(on, userId, now()) === "open" ? on : null;
          await tx.update(payments).set({ names: checked.names, teamName: checked.teamName, ...(b.answers && { answers: checked.answers }), doorSaleId: door?.id ?? tied?.id ?? null, updatedAt: new Date(now()) }).where(eq(payments.id, was.id));
          return null;
        });
        if (no) return no;
      }
      return c.json(orderOf(was, rz.keyId, true, checked.coupon));
    }
    // The order is made outside the transaction, so no lock waits on Razorpay.
    const paymentId = randomUUID();
    const { terms, coupon, door, stale } = checked;
    let order: { id: string };
    try {
      order = await rz.createOrder(terms.amountPaise, paymentId);
    } catch (e) {
      console.error("[payments] order", (e as Error).message);
      return fail(c, 502, "paymentsDown", "Paying isn't working right now. Try again in a minute.");
    }
    // Two taps at once: the other wrote an order first, so this one's order at Razorpay is never used. The other's comes
    // back when it's for the same.
    const theirs = async () => {
      const open = await openOf(db, checked.tier.id);
      if (!open) return null;
      const same = open.couponId === (coupon?.id ?? null) && open.couponOffPaise === checked.offPaise && open.quantity === terms.quantity
        && open.amountPaise === terms.amountPaise && open.plan === terms.plan && open.feeIncluded === terms.feeIncluded && (!door || open.doorSaleId === door.id);
      return same ? c.json(orderOf(open, rz.keyId, true, coupon)) : changed();
    };
    try {
      const row = await db.transaction(async (tx) => {
        // Locks, in settle's order: the old order on other terms, the person, the event, the ticket type, the coupon, then the Door's QR. The old one goes
        // as the new one is written, so a refusal here leaves it. Held only while it's open, as a cancel holds the event and then
        // the paid ones; no longer open (its money landed, or another tap replaced it), nothing is written.
        if (stale) {
          const [held] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.id, stale), eq(payments.status, "created"))).for("update");
          if (!held) return null;
        }
        // The insert takes this on the person anyway. Taken here, before the event: whoever holds the person for update
        // (mine) may be waiting for the event.
        await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("key share");
        // Refused here, Razorpay's order is never used.
        if (!(await stillAsked(tx, id, checked.answers))) return fail(c, 409, "answers", ANSWERS);
        const no = coupon && (await couponStill(tx, coupon, { userId, tier: checked.tier, quantity: b.quantity }, now()));
        if (no) return fail(c, 409, no.error, no.message, { left: no.left });
        if (door) {
          // The insert takes these too. Taken here, as seatCheck does, so the QR is last: money landing holds them as it waits for it.
          await tx.select({ id: events.id }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(eq(events.id, id)).for("share", { of: [events, hosts] });
          await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.id, checked.tier.id)).for("key share");
          const used = await takeDoor(tx, door.id, userId, now());
          if (used) return fail(c, 409, used.error, used.message);
        }
        if (stale) await tx.update(payments).set({ status: "expired", updatedAt: new Date(now()) }).where(eq(payments.id, stale));
        const [row] = await tx
          .insert(payments)
          .values({
            id: paymentId, kind: "ticket", userId, hostId: checked.hostId, eventId: id, ticketTypeId: checked.tier.id,
            quantity: terms.quantity, unitPricePaise: terms.unitPricePaise, plan: terms.plan, buyerFeeBps: terms.buyerFeeBps,
            buyerFeePaise: terms.buyerFeePaise, commissionBps: terms.commissionBps, commissionPaise: terms.commissionPaise,
            feeIncluded: terms.feeIncluded, amountPaise: terms.amountPaise, razorpayOrderId: order.id, names: checked.names, teamName: checked.teamName, answers: checked.answers,
            couponId: coupon?.id, couponOffPaise: checked.offPaise, doorSaleId: door?.id, createdAt: at, updatedAt: at,
          })
          .returning();
        return row!;
      });
      if (!row) return (await theirs()) ?? changed();
      return row instanceof Response ? row : c.json(orderOf(row, rz.keyId, false, coupon), 201);
    } catch (e) {
      const other = taken(e) ? await theirs() : null;
      if (other) return other;
      throw e;
    }
  });

  // POST /venues/:hostId/holds/:claimId/pay: the player's own live hold, priced here from the station and the host's fee
  // plan (never the app's numbers). Their open order for this hold comes back as it is on the same terms; otherwise a new
  // one. Money landing settles it through confirmHold (settle above): the booking, or the whole amount back.
  app.post("/venues/:hostId/holds/:claimId/pay", auth, async (c) => {
    if (!rz) return off(c);
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    if (!isUuid(hostId) || !isUuid(claimId)) return nothing(c);
    const userId = c.var.user.id;
    const openOf = async (q: Db | Tx) =>
      (await q.select().from(payments).where(and(eq(payments.userId, userId), eq(payments.claimId, claimId), eq(payments.status, "created"))))[0];
    // Under the hold's locks: its checks, its price, and the open order.
    const r = await db.transaction(async (tx) => {
        const k = await lockHold(tx, claimId, { userId, hostId });
        if (!k || k.claim.kind !== "booking") return { no: [404, "notFound", "There's nothing here."] as const };
        const h = k.claim;
        if (h.status === "paid") return { no: [409, "booked", "That slot is already booked."] as const };
        if (h.status !== "held" || h.releasedAt || h.holdEndsAt! <= new Date(now()))
          return { no: [409, "notHeld", "That hold can't be booked any more. Hold it again."] as const };
        // confirmHold would refuse these once paid: say so before any money moves.
        if (k.host.status !== "live" || k.station.archivedAt) return { no: [409, "hostClosed", "This place isn't taking bookings right now."] as const };
        const total = slotPrice(stationRow(k.station), h.startsAt.getTime(), (h.endsAt.getTime() - h.startsAt.getTime()) / HOUR, h.count);
        if (total <= 0) return { no: [409, "free", "This slot is free. Confirm it instead."] as const };
        const terms = feeTerms(total, 1, k.host.feePlan, k.host.feeIncluded);
        const open = await openOf(tx);
        if (open && open.amountPaise === terms.amountPaise && open.plan === terms.plan && open.feeIncluded === terms.feeIncluded) return { open };
        return { terms, stale: open?.id };
      });
    if ("no" in r && r.no) return fail(c, r.no[0], r.no[1], r.no[2]);
    if ("open" in r) return c.json(orderOf(r.open!, rz.keyId, true));
    // As /events/:id/pay: the old order goes once the hold's locks are released, and Razorpay is asked outside any.
    if (r.stale) await db.update(payments).set({ status: "expired", updatedAt: new Date(now()) }).where(and(eq(payments.id, r.stale), eq(payments.status, "created")));
    const { terms } = r;
    const paymentId = randomUUID();
    let order: { id: string };
    try {
      order = await rz.createOrder(terms.amountPaise, paymentId);
    } catch (e) {
      console.error("[payments] order", (e as Error).message);
      return fail(c, 502, "paymentsDown", "Paying isn't working right now. Try again in a minute.");
    }
    // The row goes in under the hold's locks again, so two taps at once make one open order (no unique index covers a
    // claim): the second finds the first's and answers it.
    const at = new Date(now());
    const done = await db.transaction(async (tx) => {
      const again = await lockHold(tx, claimId, { userId, hostId });
      const open = again && (await openOf(tx));
      if (open) return { open };
      const c = again?.claim;
      if (!c || c.status !== "held" || c.releasedAt || c.holdEndsAt! <= new Date(now())) return { gone: true };
      const [row] = await tx
        .insert(payments)
        .values({
          id: paymentId, kind: "slot", userId, hostId, claimId, eventId: null, ticketTypeId: null,
          quantity: terms.quantity, unitPricePaise: terms.unitPricePaise, plan: terms.plan, buyerFeeBps: terms.buyerFeeBps,
          buyerFeePaise: terms.buyerFeePaise, commissionBps: terms.commissionBps, commissionPaise: terms.commissionPaise,
          feeIncluded: terms.feeIncluded, amountPaise: terms.amountPaise, razorpayOrderId: order.id, createdAt: at, updatedAt: at,
        })
        .returning();
      return { row: row! };
    });
    if ("open" in done) return c.json(orderOf(done.open!, rz.keyId, true));
    if ("gone" in done) return fail(c, 409, "notHeld", "That hold can't be booked any more. Hold it again.");
    return c.json(orderOf(done.row, rz.keyId, false), 201);
  });

  // GET /venues/:hostId/holds/:claimId: the player's own hold or booking, whatever became of it (MySlot): its price now,
  // its newest order, the money taken and until when the cancel below works. Only reads: no locks, nothing asked of
  // Razorpay, so it answers with payments off. Someone else's claim, another host's, a walk-in or a block is a 404.
  app.get("/venues/:hostId/holds/:claimId", auth, async (c) => {
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    if (!isUuid(hostId) || !isUuid(claimId)) return nothing(c);
    // One snapshot: the claim and its payments as of one moment, so a payment settling between two selects can't show a
    // slot still held with money on it.
    const out = await db.transaction(async (tx): Promise<MySlot | null> => {
      const [k] = await tx
        .select({ h: stationClaims, s: stations, v: venues })
        .from(stationClaims)
        .innerJoin(stations, eq(stations.id, stationClaims.stationId))
        .innerJoin(venues, eq(venues.hostId, stations.hostId))
        .where(and(eq(stationClaims.id, claimId), eq(stationClaims.userId, c.var.user.id), eq(stationClaims.kind, "booking"), eq(stations.hostId, hostId)));
      if (!k) return null;
      const { h, s, v } = k;
      const t = now();
      const start = h.startsAt.getTime();
      const pays = await tx.select().from(payments).where(eq(payments.claimId, claimId)).orderBy(desc(payments.createdAt));
      const totalPaise = slotPrice(stationRow(s), start, (h.endsAt.getTime() - start) / HOUR, h.count);
      const booked = pays.find((p) => p.slotBooked);
      // Else money that landed but couldn't book it and went back: "refunded in full", not "nothing was charged".
      const took = booked ?? pays.find((p) => p.razorpayPaymentId);
      const asked = took ? await askedBack(tx, took) : 0;
      // Until when, as the cancel route decides it. A live hold reads as it would once booked: the cut-off with a price to
      // pay, the start when it's free (no order ever made on it).
      const cancel = cancelOf(h, v, booked, pays.length > 0, asked, t);
      let until = cancel?.until ?? null;
      if (h.status === "held" && !h.releasedAt && h.holdEndsAt!.getTime() > t) until = totalPaise > 0 ? cancelCut(h.startsAt, v) : pays.length ? null : start;
      if (until !== null && until <= t) until = null;
      return {
        ...holdOut(h),
        now: new Date(t).toISOString(),
        letGo: h.status === "held" && h.releasedAt !== null,
        noShow: noShow(h),
        station: { name: s.name, unit: s.unit, whole: s.whole },
        totalPaise,
        order: pays[0] ? { orderId: pays[0].razorpayOrderId, amountPaise: pays[0].amountPaise } : null,
        paid: took
          ? {
              amountPaise: took.amountPaise, feePaise: took.buyerFeePaise,
              backPaise: cancel && until !== null ? cancel.backPaise : 0, askedBackPaise: asked,
            }
          : null,
        cancelUntil: until === null ? null : new Date(until).toISOString(),
      };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    return out ? c.json(out) : nothing(c);
  });

  // POST /venues/:hostId/holds/:claimId/cancel: the player gives up their own paid slot before the venue's cut-off
  // (venues.cutoffMinutes before the start, Play Partner's "Players can cancel"), nobody yet checked in. The slot frees
  // (the claim refunded) and the price comes back; Orbit's fee stays (the host earns nothing on it, earningsOf). From the
  // cut-off on it's pastCutoff, the venue refunds by hand; from the start, cantCancel. Locks: the hold's (person first;
  // the venue's row read under it), then the paid payment, as account deletion takes them.
  // cancelOf (slots/hold.ts) says the same to the two reads: change them together.
  app.post("/venues/:hostId/holds/:claimId/cancel", auth, async (c) => {
    if (!rz) return off(c);
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    if (!isUuid(hostId) || !isUuid(claimId)) return nothing(c);
    const at = new Date(now());
    const r = await db.transaction(async (tx) => {
      const k = await lockHold(tx, claimId, { userId: c.var.user.id, hostId });
      if (!k || k.claim.kind !== "booking") return null;
      const h = k.claim;
      if (h.status === "refunded") {
        // Cancelled already (a retry whose first answer was lost): the same answer.
        const [was] = await tx
          .select({ n: refunds.amountPaise })
          .from(refunds)
          .innerJoin(payments, eq(payments.id, refunds.paymentId))
          .where(and(eq(payments.claimId, claimId), eq(refunds.kind, "request")));
        if (was) return { id: null, back: was.n };
      }
      if (h.status !== "paid" || h.admitted > 0 || h.startsAt <= at) return { no: true } as const;
      const [p] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.claimId, claimId), eq(payments.slotBooked, true), eq(payments.status, "paid")))
        .for("update");
      if (!p) {
        // A ₹0 booking (no payment ever made on it): nothing to refund, so no cut-off; it lets the slot go till the start.
        const [any] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.claimId, claimId)).limit(1);
        if (any) return { no: true } as const;
        await tx.update(stationClaims).set({ status: "released", updatedAt: at }).where(eq(stationClaims.id, claimId));
        await tellCancelled(tx, notify, h);
        return { id: null, back: 0 };
      }
      // At or past the venue's cut-off (its row share-locked by lockHold: a cut-off being saved waits for this).
      const cut = cancelCut(h.startsAt, k.venue);
      if (at.getTime() >= cut) return { cut } as const;
      if (!p.razorpayPaymentId) return { no: true } as const;
      const back = cancelBack(p, await askedBack(tx, p));
      await tx.update(stationClaims).set({ status: "refunded", updatedAt: at }).where(eq(stationClaims.id, claimId));
      await tx.update(payments).set({ status: "refundPending", updatedAt: at }).where(eq(payments.id, p.id));
      const id = back > 0 ? await autoRefund(tx, p, p.razorpayPaymentId, "Cancelled by the player", at, back, "request") : null;
      await tellCancelled(tx, notify, h);
      return { id, back };
    });
    if (!r) return nothing(c);
    if ("no" in r) return fail(c, 409, "cantCancel", "This slot can't be cancelled any more.");
    if ("cut" in r && r.cut !== undefined) {
      // Before the start, so the cut-off is today or yesterday in India (it's at most a day before the start).
      const when = `${indiaMidnight(r.cut) === indiaMidnight(at.getTime()) ? "" : "yesterday "}at ${timeLabel(r.cut)}`;
      return fail(c, 409, "pastCutoff", `Cancelling closed ${when}. Ask the venue: they refund by hand.`);
    }
    if (r.id) await sendRefund(db, rz, notify, r.id, now(), true);
    return c.json({ refundPaise: r.back });
  });

  // POST /payments/:orderId/verify {paymentId, signature}: checkout's answer, from the payer. Settles at once, so the app
  // can show the ticket without waiting for the webhook, but only once Razorpay itself says the money is captured on this
  // order, in full: a signature alone also comes with a payment that's only authorized. Otherwise "confirming", and the
  // webhook or the poller settles it.
  app.post("/payments/:orderId/verify", auth, async (c) => {
    if (!rz) return off(c);
    const orderId = c.req.param("orderId");
    const b = await parse(c, VerifyPayment);
    if (!b) return invalid(c);
    const [p] = await db
      .select({ id: payments.id, amountPaise: payments.amountPaise })
      .from(payments)
      .where(and(eq(payments.razorpayOrderId, orderId), eq(payments.userId, c.var.user.id)));
    if (!p) return nothing(c);
    if (!rz.paymentSigned(orderId, b.paymentId, b.signature))
      return fail(c, 400, "badSignature", "We couldn't confirm this payment here. If money left your account, we'll confirm or refund it on our own.");
    const got = await rz.payment(b.paymentId).catch((e: Error) => (console.error("[payments] verify", e.message), null));
    if (!got || got.status !== "captured" || got.order_id !== orderId || got.amount !== p.amountPaise) {
      const out: Verified = { status: "confirming", bookingId: null };
      return c.json(out);
    }
    const s = (await settleAndSend(db, rz, notify, orderId, got, now()))!;
    const out: Verified = { status: s.status, bookingId: s.bookingId, reason: s.reason };
    return c.json(out);
  });

  // GET /payments/:orderId: where the payer's order stands, for the app when checkout closes without an answer (closed,
  // or failed). Razorpay is asked about an open one under a day old (older ones are the DB's word; the poller stops
  // then too): money captured settles here as the poller would; a payment only authorized is "confirming"; any
  // attempt still open at Razorpay (created, a UPI request unanswered) is "pending", whatever failed beside it, as it can
  // still be paid; no answer from Razorpay is a 502. Only created, failed or expired means nothing was taken. Razorpay
  // fails an abandoned attempt itself (its docs: after about 10 minutes). Neither pay route reads this: /events/:id/pay
  // asks Razorpay about the payer's other orders itself. The app and the web read it before they change an order checkout
  // was opened on, and the web's Book won't reopen a pending order after a reload. 10 a minute a person, so a tapping app can't hammer Razorpay.
  app.get("/payments/:orderId", auth, async (c) => {
    if (!rz) return off(c);
    if ((await store.incr(`paystatus:${c.var.user.id}`, MIN)) > 10) return fail(c, 429, "tooMany", "Too many tries. Wait a minute.");
    const orderId = c.req.param("orderId");
    const [p] = await db.select().from(payments).where(and(eq(payments.razorpayOrderId, orderId), eq(payments.userId, c.var.user.id)));
    if (!p) return nothing(c);
    const said = async (s: Pick<Settled, "status" | "bookingId" | "reason">) => {
      const out: Verified = { status: s.status, bookingId: s.bookingId, reason: s.reason };
      return c.json(out);
    };
    if (p.status === "paid" || p.status === "refundPending" || p.status === "refunded")
      return said({ status: p.status, bookingId: p.bookingId, reason: p.bookingId ? undefined : await reasonOf(db, p.id) });
    if (p.createdAt.getTime() < now() - LATE_FOR) return said({ status: p.status, bookingId: null });
    const tried = await rz.orderPayments(orderId).catch((e: Error) => (console.error("[payments] status", e.message), null));
    if (!tried) return fail(c, 502, "paymentsDown", "We couldn't check that payment right now.");
    const got = tried.find((x) => x.status === "captured");
    if (got) return said((await settleAndSend(db, rz, notify, orderId, got, now()))!);
    if (tried.some((x) => x.status === "authorized")) return c.json({ status: "confirming", bookingId: null } satisfies Verified);
    if (tried.some((x) => x.status === "created")) return c.json({ status: "pending", bookingId: null } satisfies Verified);
    return said({ status: p.status, bookingId: null });
  });

  // POST /razorpay/webhook: Razorpay's word, the source of truth. Signed over the raw body; each event id is taken once
  // it's handled (a repeat of a handled one is a no-op). One we can't match is left unhandled and taken again only if
  // Razorpay resends it: our own refunds don't need it (the poller asks about sent ones hourly), and an order that isn't
  // ours has nothing to settle.
  // ponytail: refunds made by hand in Razorpay's dashboard aren't ours, so they're not tracked; import them by payment id
  // if staff ever refund there.
  app.post("/razorpay/webhook", bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.body(null, 413) }), async (c) => {
    if (!rz) return off(c);
    const body = await c.req.text();
    const at = new Date(now());
    const refuse = async (reason: string) => {
      // ponytail: an in-memory count per server, so a flood can't fill the table; one shared counter if there are ever
      // several API servers.
      const minute = Math.floor(at.getTime() / MIN);
      if (refused.minute !== minute) Object.assign(refused, { minute, n: 0 });
      if (++refused.n <= 100) await db.insert(failedWebhooks).values({ receivedAt: at, reason, excerpt: excerptOf(body) });
      return fail(c, 400, "invalid", "Refused.");
    };
    if (!rz.webhookSigned(body, c.req.header("x-razorpay-signature") ?? "")) return refuse("badSignature");
    let hook: Hook;
    try {
      hook = JSON.parse(body) as Hook;
    } catch {
      return refuse("unreadable");
    }
    const eventId = c.req.header("x-razorpay-event-id");
    if (!eventId || typeof hook.event !== "string") return refuse("noEventId");
    await db.insert(razorpayEvents).values({ id: eventId, type: hook.event, receivedAt: at }).onConflictDoNothing();
    const [seen] = await db.select({ handledAt: razorpayEvents.handledAt }).from(razorpayEvents).where(eq(razorpayEvents.id, eventId));
    if (seen?.handledAt) return c.json({ ok: true });

    let handled = true;
    const pay = hook.payload?.payment?.entity;
    const ref = hook.payload?.refund?.entity;
    if ((hook.event === "payment.captured" || hook.event === "order.paid") && pay) {
      handled = !!(await settleAndSend(db, rz, notify, pay.order_id, pay, now()));
    } else if (hook.event === "payment.failed" && pay) {
      await db.update(payments).set({ status: "failed", updatedAt: at }).where(and(eq(payments.razorpayOrderId, pay.order_id), eq(payments.status, "created")));
    } else if ((hook.event === "refund.processed" || hook.event === "refund.failed") && ref) {
      const ours = [ref.receipt, ref.notes?.refund_id].find((x): x is string => !!x && isUuid(x));
      const [r] = await db
        .select({ id: refunds.id })
        .from(refunds)
        .where(ours ? or(eq(refunds.razorpayRefundId, ref.id), eq(refunds.id, ours)) : eq(refunds.razorpayRefundId, ref.id));
      if (r) await markRefund(db, notify, r.id, { id: ref.id, status: hook.event === "refund.processed" ? "processed" : "failed" }, now());
      handled = !!r;
    } else if (hook.event.startsWith("payment.dispute.")) {
      // Only that it's there: how it stands is read from Razorpay by the poller (disputes.ts).
      handled = await noteDispute(db, hook.payload?.dispute?.entity, now());
    }
    if (handled) await db.update(razorpayEvents).set({ handledAt: at }).where(eq(razorpayEvents.id, eventId));
    return c.json({ ok: true });
  });

  // GET /me/payments: the signed-in person's payments that took money, newest first, each with what has come back.
  // ponytail: the last 200, no paging; a page when someone has more.
  app.get("/me/payments", auth, async (c) => {
    const rows = await db
      .select({ p: payments, title: events.title, hostName: hosts.name })
      .from(payments)
      .leftJoin(events, eq(events.id, payments.eventId))
      .innerJoin(hosts, eq(hosts.id, payments.hostId))
      .where(and(eq(payments.userId, c.var.user.id), isNotNull(payments.razorpayPaymentId)))
      .orderBy(desc(payments.createdAt))
      .limit(200);
    const ids = rows.map((r) => r.p.id);
    const back = new Map(
      (ids.length
        ? await db
            .select({ id: refunds.paymentId, n: sql<number>`sum(${refunds.amountPaise})::int`, at: max(refunds.updatedAt) })
            .from(refunds)
            // Only the payment's own Razorpay payment, as askedBack: a paid-twice refund is money that never bought this.
            .innerJoin(payments, and(eq(payments.id, refunds.paymentId), eq(payments.razorpayPaymentId, refunds.razorpayPaymentId)))
            .where(and(inArray(refunds.paymentId, ids), eq(refunds.status, "processed")))
            .groupBy(refunds.paymentId)
        : []
      ).map((r) => [r.id, r]),
    );
    const out: MyPayment[] = rows.map(({ p, title, hostName }) => ({
      id: p.id, eventId: p.eventId, eventTitle: title, hostName, quantity: p.quantity, pricePaise: p.unitPricePaise * p.quantity,
      feePaise: p.feeIncluded ? 0 : p.buyerFeePaise, amountPaise: p.amountPaise, status: p.status, razorpayPaymentId: p.razorpayPaymentId!,
      refundedPaise: back.get(p.id)?.n ?? 0, refundedAt: back.get(p.id)?.at?.toISOString() ?? null, createdAt: p.createdAt.toISOString(),
    }));
    return c.json(out);
  });

  // GET /me/refunds: refunds of the signed-in person's payments, newest first.
  app.get("/me/refunds", auth, async (c) => {
    const rows = await db
      .select({ r: refunds, eventId: payments.eventId, title: events.title, hostName: hosts.name })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .leftJoin(events, eq(events.id, payments.eventId))
      .innerJoin(hosts, eq(hosts.id, payments.hostId))
      .where(eq(payments.userId, c.var.user.id))
      .orderBy(desc(refunds.createdAt))
      .limit(200);
    const out: MyRefund[] = rows.map(({ r, eventId, title, hostName }) => ({
      id: r.id, eventId, eventTitle: title, hostName, amountPaise: r.amountPaise, status: r.status, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
    }));
    return c.json(out);
  });

  return app;
}
