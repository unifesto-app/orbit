import { and, eq, inArray, isNotNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import type { Db } from "./db/index.ts";
import { bookings, events, payments, ticketTypes, users } from "./db/schema.ts";
import type { Notify, Tx } from "./http.ts";

// Seats friends claimed (claims.ts, APP16), for everything that ends a booking. A claimed seat is a booking of its own,
// `parentId` the one it came off, which admits one fewer for it: seats sold never change with a claim, a take-back or a
// pass-on. Every path that holds both locks the booking, then the claimed seats (a claim, a take-back and a
// give-back the event before them, shared).

type Row = typeof bookings.$inferSelect;

/** How many more a booking's link can give away. The booker keeps one, and never gives a seat that's in. A ticket for one
 * is passed on whole: a free one nobody has used (Booking d10; a paid ticket moves only through the host, and so does one a
 * coupon made free, EVENT19). A fest booking
 * that names everyone has no links (Booking: Fests in one click), and a hackathon team's seat is never passed on. */
export const claimable = (b: Pick<Row, "status" | "quantity" | "admitted" | "names" | "teamName" | "couponId">, pricePaise: number) =>
  b.status !== "confirmed" || b.names.length ? 0 : b.quantity > 1 ? Math.min(b.quantity - 1, b.quantity - b.admitted) : b.teamName || b.couponId ? 0 : pricePaise === 0 && b.admitted === 0 ? 1 : 0;

/** A booking and its event held, or null unless it's still confirmed: what a claimed seat goes back to. */
export async function holdParent(tx: Tx, id: string): Promise<Row | null> {
  const [seen] = await tx.select({ eventId: bookings.eventId }).from(bookings).where(eq(bookings.id, id)); // it never changes
  if (!seen) return null;
  await tx.select({ id: events.id }).from(events).where(eq(events.id, seen.eventId)).for("share");
  const [row] = await tx.select().from(bookings).where(eq(bookings.id, id)).for("update");
  return row?.status === "confirmed" ? row : null;
}

/** Ends a claimed seat and gives it back to the booking it came off. The caller holds both rows and has checked nobody on
 * the seat is in. `shut`: the link goes too, as after a take-back, or the same person could claim it again. */
export async function seatBack(tx: Tx, parent: Row, seatId: string, at: Date, shut = false) {
  await tx.update(bookings).set({ status: "cancelled", cancelledAt: at, link: null, claimLink: null }).where(eq(bookings.id, seatId));
  await tx.update(bookings).set({ quantity: parent.quantity + 1, ...(shut ? { claimLink: null } : {}) }).where(eq(bookings.id, parent.id));
}

/** Whether anyone is in on a seat claimed off this booking: its money doesn't go back then, as with its own. Holds the
 * seats, so a check-in at the same moment lands before this looks, or finds the seat cancelled. */
export const friendsIn = async (tx: Tx, bookingId: string) =>
  (await tx.select({ admitted: bookings.admitted }).from(bookings).where(and(eq(bookings.parentId, bookingId), eq(bookings.status, "confirmed"))).for("update")).some((b) => b.admitted > 0);

/** What a claim link and a claimed ticket say of the holder: their first name only. */
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

/** The seats claimed off a booking end with it: for one whose money goes back, as that paid for them too. Each friend is
 * told. ponytail: told inside the transaction, as the refund's own notice is, so a friend's own tap on that seat at the
 * same moment can deadlock with it (40P01, a 500; again works). The caller holds the booking. A free booking's holder cancelling ends only their own (bookings.ts), unless it's a hackathon team's: that ends the team. */
export async function endClaims(tx: Tx, notify: Notify, bookingId: string, at: Date) {
  for (const n of await endSeats(tx, bookingId, at)) await notify(n, tx);
}
/** endClaims without telling anyone: what to tell them, for a caller that waits until it has committed. */
export async function endSeats(tx: Tx, bookingId: string, at: Date): Promise<Parameters<Notify>[0][]> {
  const gone = await tx
    .update(bookings)
    .set({ status: "cancelled", cancelledAt: at, link: null, claimLink: null })
    .where(and(eq(bookings.parentId, bookingId), eq(bookings.status, "confirmed")))
    .returning({ id: bookings.id, userId: bookings.userId, eventId: bookings.eventId, team: bookings.teamName });
  if (!gone.length) return [];
  const [e] = await tx.select({ title: events.title }).from(events).where(eq(events.id, gone[0]!.eventId));
  return gone.map((g) => ({ to: { userId: g.userId }, kind: "seatTakenBack", data: { eventId: g.eventId, title: e!.title, refunded: !g.team, ...(g.team && { team: g.team }) }, key: `seat:${g.id}` }));
}

/** What a ticket on this booking costs: 0 on one a coupon made free (EVENT19), whatever its type's price. */
export const priceOf = async (tx: Tx, b: Pick<Row, "ticketTypeId" | "couponId">) =>
  b.couponId ? 0 : (await tx.select({ n: ticketTypes.pricePaise }).from(ticketTypes).where(eq(ticketTypes.id, b.ticketTypeId)))[0]!.n;

/** Whether a booking for several on this event names everyone (APP18; Booking d13, d14): a fest with one ticket type and
 * no age limit, while FEST_NAMES is on (server.ts). */
export const askNames = (on: boolean | undefined, e: { category: string | null; minAge?: number | null }, types: number) =>
  !!on && e.category === "fests" && !e.minAge && types === 1;
/** The names to keep off a booking's body: none where the event doesn't ask. */
export async function namesFor(tx: Tx, on: boolean | undefined, e: { id: string; category: string | null; minAge: number | null }, names: string[] | undefined): Promise<string[]> {
  if (!names?.length || !askNames(on, e, 1)) return [];
  return (await tx.$count(ticketTypes, eq(ticketTypes.eventId, e.id))) === 1 ? names : [];
}

const DAY = 86_400_000;
/** Hourly (server.ts): names, and with them the answers to the host's questions (EVENT18), whether or not FEST_NAMES is on: names go 30 days after the event (Booking d18), and at once with a
 * cancelled booking. An order's, a team's name (APP23) with them, go once its money landed (they're on the booking then), with its buyer's account, or after
 * two days, when only money that late (the webhook takes it at any age) books the seats without names. */
export async function sweepNames(db: Db, now: number) {
  const some = sql`<> '[]'::jsonb`;
  const over = db.select({ id: events.id }).from(events).where(lt(events.endsAt, new Date(now - 30 * DAY)));
  await db.update(bookings).set({ names: [], answers: [] }).where(and(or(sql`${bookings.names} ${some}`, sql`${bookings.answers} ${some}`), or(ne(bookings.status, "confirmed"), inArray(bookings.eventId, over))));
  const gone = db.select({ id: users.id }).from(users).where(isNotNull(users.deletedAt)); // here, not in the deletion: settle holds a payment while it waits on its person
  await db
    .update(payments)
    .set({ names: [], teamName: null, answers: [] })
    .where(and(or(sql`${payments.names} ${some}`, sql`${payments.answers} ${some}`, isNotNull(payments.teamName)), or(notInArray(payments.status, ["created", "failed", "expired"]), lt(payments.createdAt, new Date(now - 2 * DAY)), inArray(payments.userId, gone))));
}
