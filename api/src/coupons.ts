import { and, eq, inArray, sql } from "drizzle-orm";
import { couponPrice, type TeamCoupon, type TierCard } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, coupons, events, payments } from "./db/schema.ts";
import type { Tx } from "./http.ts";
import { ORDER_LIFE } from "./payments/routes.ts";

// Coupons (EVENT19): the host makes a code on an event (events/routes.ts), and a buyer applies one to an order
// (payments/routes.ts), whose unitPricePaise is then the price after it. Read by the host's Admins and the event's lead:
// never by Crew or on a public read, which says only that one works, and never logged.
// Locks: the event, then its coupons. A host's change holds the event for update; /pay reads a coupon with the event
// shared, and holds the coupon for update as it writes the order, so two buyers' last use is counted one after the other.

export type Coupon = typeof coupons.$inferSelect;

/** How many tickets each coupon has on it: orders paid, orders someone may still be paying (ORDER_LIFE from when they were
 * made, a failed try's too), and free bookings. `tookOffPaise`: off the paid ones; `orders`: any ever made. `but`: a buyer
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
    .select({ id: bookings.couponId, used: sql<number>`coalesce(sum(${bookings.quantity}) filter (where ${bookings.status} = 'confirmed'), 0)::int`, orders: sql<number>`count(*)::int` })
    .from(bookings)
    .where(inArray(bookings.couponId, ids))
    .groupBy(bookings.couponId);
  for (const { id, used, orders } of free) {
    const n = uses.get(id!)!;
    n.used += used;
    n.orders += orders;
  }
  return uses;
}

const ended = (k: Coupon, now: number) => k.stoppedAt !== null || (k.endsAt !== null && k.endsAt.getTime() <= now);
const isFor = (k: Coupon, ticketTypeId: string) => !k.tickets || k.tickets.includes(ticketTypeId);

export const couponOn = async (q: Db | Tx, eventId: string, typed: string): Promise<Coupon | undefined> =>
  (await q.select().from(coupons).where(and(eq(coupons.eventId, eventId), eq(coupons.code, typed.toUpperCase()))))[0];

type Buy = { userId: string; tier: { id: string; name: string }; quantity: number };
type No = { error: string; message: string; left?: number };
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
 * change can land meanwhile. The event is held shared and the coupon for update until the caller has written it. */
export async function couponStill(tx: Tx, was: Coupon, b: Buy, now: number): Promise<No | null> {
  await tx.select({ id: events.id }).from(events).where(eq(events.id, was.eventId)).for("share");
  const [k] = await tx.select().from(coupons).where(eq(coupons.id, was.id)).for("update");
  if (!k || k.code !== was.code || k.percent !== was.percent || k.offPaise !== was.offPaise)
    return { error: "couponChanged", message: "That code just changed. Try it again." };
  return couponNo(tx, k, b, now);
}

/** Whether one works on this event now, on a ticket type still selling: all the public read says. */
export async function couponWorks(db: Db, eventId: string, tiers: TierCard[], now: number) {
  const live = (await db.select().from(coupons).where(eq(coupons.eventId, eventId))).filter((k) => !ended(k, now));
  if (!live.length) return false;
  const uses = await usesOf(db, live.map((k) => k.id), now);
  const selling = tiers.filter((t) => t.left !== 0 && (!t.salesStartAt || Date.parse(t.salesStartAt) <= now) && (!t.salesEndAt || Date.parse(t.salesEndAt) > now));
  // A price of 0 after it is refused at /pay until C2, so it doesn't work yet.
  return live.some((k) => (k.uses === null || uses.get(k.id)!.used < k.uses) && selling.some((t) => isFor(k, t.id) && t.pricePaise > 0 && couponPrice(t.pricePaise, k) > 0));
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
