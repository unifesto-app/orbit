import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { couponPrice, MAX_FREE_BY_COUPON, type TeamCoupon, type TierCard } from "@orbit/contract";
import type { Store } from "./auth/store.ts";
import type { Db } from "./db/index.ts";
import { bookings, coupons, events, payments, ticketTypes } from "./db/schema.ts";
import type { Tx } from "./http.ts";
import { ORDER_LIFE } from "./payments/routes.ts";

// Coupons (EVENT19): the host makes a code on an event (events/routes.ts), and a buyer applies one to an order
// (payments/routes.ts), whose unitPricePaise is then the price after it. One that makes the tickets free is booked with no
// order (bookings.ts), and bookings.couponId says so: it goes by a free ticket's rules, but is never passed on whole. Read by the host's Admins and the event's lead:
// never by Crew or on a public read, which says only that one works, and never logged.
// Locks: the event, the ticket type, then its coupons, in id order. A host's change holds the event for update; /pay reads a
// coupon with the event shared, and holds it for update as it writes the order, so two buyers' last use is counted one
// after the other. A free booking holds them all, so the event's MAX_FREE_BY_COUPON is counted once.

export type Coupon = typeof coupons.$inferSelect;

/** How many tickets each coupon has on it: orders paid, orders someone may still be paying (ORDER_LIFE from when they were
 * made, a failed try's too), and bookings it made free. `tookOffPaise`: off the paid ones and the free ones
 * (their ticket type's price, which holds still while anyone has one); `orders`: any order or booking ever made. `but`: a buyer
 * whose own unpaid orders for a ticket type don't count, as this one takes their place. Counted, never stored. */
export async function usesOf(q: Db | Tx, ids: string[], now: number, but?: { userId: string; ticketTypeId: string }) {
  const uses = new Map(ids.map((id) => [id, { used: 0, tookOffPaise: 0, orders: 0 }]));
  if (!ids.length) return uses;
  const held = sql`${payments.status} in ('created', 'failed') and ${payments.createdAt} > ${new Date(now - ORDER_LIFE).toISOString()}::timestamptz`;
  const theirs = but ? sql`and not (${payments.userId} = ${but.userId} and ${payments.ticketTypeId} = ${but.ticketTypeId})` : sql``;
  const paid = await q
    .select({
      id: payments.couponId,
      used: sql<number>`coalesce(sum(${payments.quantity}) filter (where ${payments.status} = 'paid' or (${held} ${theirs})), 0)::int`,
      tookOffPaise: sql<number>`coalesce(sum(${payments.quantity} * ${payments.couponOffPaise}) filter (where ${payments.status} = 'paid'), 0)::int`,
      orders: sql<number>`count(*)::int`,
    })
    .from(payments)
    .where(inArray(payments.couponId, ids))
    .groupBy(payments.couponId);
  for (const { id, ...n } of paid) uses.set(id!, n);
  const free = await q
    .select({
      id: bookings.couponId,
      used: sql<number>`coalesce(sum(${bookings.quantity}) filter (where ${bookings.status} = 'confirmed'), 0)::int`,
      tookOffPaise: sql<number>`coalesce(sum(${bookings.quantity} * ${ticketTypes.pricePaise}) filter (where ${bookings.status} = 'confirmed'), 0)::int`,
      orders: sql<number>`count(*)::int`,
    })
    .from(bookings)
    .innerJoin(ticketTypes, eq(ticketTypes.id, bookings.ticketTypeId))
    .where(inArray(bookings.couponId, ids))
    .groupBy(bookings.couponId);
  for (const { id, used, tookOffPaise, orders } of free) {
    const n = uses.get(id!)!;
    n.used += used;
    n.tookOffPaise += tookOffPaise;
    n.orders += orders;
  }
  return uses;
}

const ended = (k: Coupon, now: number) => k.stoppedAt !== null || (k.endsAt !== null && k.endsAt.getTime() <= now);
const isFor = (k: Coupon, ticketTypeId: string) => !k.tickets || k.tickets.includes(ticketTypeId);

const HOUR = 3600_000;
const WRONG_CODES = 10; // coupon codes that don't exist, a person an hour
type Buy = { userId: string; tier: { id: string; name: string }; quantity: number };
type No = { error: string; message: string; left?: number; status?: 429 };
/** The coupon someone typed, or why not. Wrong codes are read and counted with the person held (mine), so many at once
 * can't pass the limit. */
export async function couponOn(tx: Tx, store: Store, userId: string, eventId: string, typed: string): Promise<Coupon | No> {
  const tries = `coupon:${userId}`;
  if (Number(await store.get(tries)) >= WRONG_CODES) return { status: 429, error: "tooManyCodes", message: "Too many codes. Try again in an hour." };
  const [k] = await tx.select().from(coupons).where(and(eq(coupons.eventId, eventId), eq(coupons.code, typed.toUpperCase())));
  if (k) return k;
  await store.incr(tries, HOUR);
  return { error: "couponUnknown", message: "That code doesn't work here." };
}
/** Why a real code can't go on this order, or null. A group uses one a ticket, all or nothing. */
export async function couponNo(q: Db | Tx, k: Coupon, b: Buy, now: number): Promise<No | null> {
  if (ended(k, now)) return { error: "couponEnded", message: "That code has ended." };
  if (!isFor(k, b.tier.id)) return { error: "couponNotFor", message: `That code isn't for ${b.tier.name}.` };
  if (k.uses === null) return null;
  const left = k.uses - (await usesOf(q, [k.id], now, { userId: b.userId, ticketTypeId: b.tier.id })).get(k.id)!.used;
  if (left <= 0) return { error: "couponUsedUp", message: "That code is used up." };
  return left < b.quantity ? { error: "couponFew", message: `Only ${left} left on this code.`, left } : null;
}
/** The same again as the order is written: /pay makes it at Razorpay with no lock held, and the last use or the host's
 * change can land meanwhile. The event is held shared and the coupon for update until the caller has written it, and the
 * ticket type before the coupon as the order's insert would hold it: a free booking holds it, then waits for the coupons. */
export async function couponStill(tx: Tx, was: Coupon, b: Buy, now: number): Promise<No | null> {
  await tx.select({ id: events.id }).from(events).where(eq(events.id, was.eventId)).for("share");
  const [tier] = await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.id, b.tier.id)).for("key share");
  if (!tier) return { error: "changed", message: "That ticket was just removed. Pick another." };
  const [k] = await tx.select().from(coupons).where(eq(coupons.id, was.id)).for("update");
  if (!k || k.code !== was.code || k.percent !== was.percent || k.offPaise !== was.offPaise)
    return { error: "couponChanged", message: "That code just changed. Try it again." };
  return couponNo(tx, k, b, now);
}

// How many more tickets this event's coupons can make free.
const freeLeft = async (q: Db | Tx, eventId: string) =>
  MAX_FREE_BY_COUPON -
  (await q.select({ n: sql<number>`coalesce(sum(${bookings.quantity}), 0)::int` }).from(bookings).where(and(eq(bookings.eventId, eventId), eq(bookings.status, "confirmed"), isNotNull(bookings.couponId))))[0]!.n;
/** Why these can't be made free, or null: past the event's MAX_FREE_BY_COUPON. All or nothing, as uses are. */
export async function freeNo(q: Db | Tx, eventId: string, quantity: number): Promise<No | null> {
  const left = await freeLeft(q, eventId);
  if (left >= quantity) return null;
  return { error: "couponFreeFew", message: left <= 0 ? "This event's free tickets are gone." : `Only ${left} free ${left === 1 ? "ticket" : "tickets"} left at this event.`, left: Math.max(left, 0) };
}
/** The coupon a free booking goes on, or why not. The caller holds the person, the event (shared) and the ticket type
 * (seatCheck); this holds all the event's coupons until it has written the booking. */
export async function freeCoupon(tx: Tx, store: Store, eventId: string, typed: string, b: Buy & { tier: { pricePaise: number } }, now: number): Promise<Coupon | No> {
  const k = await couponOn(tx, store, b.userId, eventId, typed);
  if ("error" in k) return k;
  await tx.select({ id: coupons.id }).from(coupons).where(eq(coupons.eventId, eventId)).orderBy(coupons.id).for("update");
  const no = await couponNo(tx, k, b, now);
  if (no) return no;
  if (couponPrice(b.tier.pricePaise, k) > 0) return { error: "couponPays", message: "This code leaves something to pay. Check the new total and pay instead." };
  return (await freeNo(tx, eventId, b.quantity)) ?? k;
}

/** Whether one works on this event now, on a ticket type still selling: all the public read says. */
export async function couponWorks(db: Db, eventId: string, tiers: TierCard[], now: number) {
  const live = (await db.select().from(coupons).where(eq(coupons.eventId, eventId))).filter((k) => !ended(k, now));
  if (!live.length) return false;
  const uses = await usesOf(db, live.map((k) => k.id), now);
  const selling = tiers.filter((t) => t.left !== 0 && (!t.salesStartAt || Date.parse(t.salesStartAt) <= now) && (!t.salesEndAt || Date.parse(t.salesEndAt) > now));
  const free = (await freeLeft(db, eventId)) > 0;
  return live.some((k) => (k.uses === null || uses.get(k.id)!.used < k.uses) && selling.some((t) => isFor(k, t.id) && t.pricePaise > 0 && (free || couponPrice(t.pricePaise, k) > 0)));
}

export async function toTeamCoupons(q: Db | Tx, rows: Coupon[], now: number): Promise<TeamCoupon[]> {
  const uses = await usesOf(q, rows.map((k) => k.id), now);
  return rows.map((k) => {
    const { used, tookOffPaise, orders } = uses.get(k.id)!;
    return {
      id: k.id, code: k.code, percent: k.percent, offPaise: k.offPaise, uses: k.uses, endsAt: k.endsAt?.toISOString() ?? null, tickets: k.tickets,
      stopped: k.stoppedAt !== null, used, tookOffPaise, locked: orders > 0, createdAt: k.createdAt.toISOString(),
    };
  });
}

/** A ticket type is deleted (the event held for update): it drops out of the coupons ticked for it, and one left with none
 * stops, never "every type". */
export const dropTicket = (tx: Tx, eventId: string, ticketTypeId: string, at: Date) =>
  tx
    .update(coupons)
    .set({
      tickets: sql`${coupons.tickets} - ${ticketTypeId}::text`,
      stoppedAt: sql`case when ${coupons.tickets} = ${JSON.stringify([ticketTypeId])}::jsonb then coalesce(${coupons.stoppedAt}, ${at.toISOString()}::timestamptz) else ${coupons.stoppedAt} end`,
      updatedAt: at,
    })
    .where(and(eq(coupons.eventId, eventId), sql`${coupons.tickets} @> ${JSON.stringify([ticketTypeId])}::jsonb`));
