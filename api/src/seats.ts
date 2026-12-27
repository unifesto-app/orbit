import { and, eq } from "drizzle-orm";
import { bookings, events, ticketTypes } from "./db/schema.ts";
import type { Notify, Tx } from "./http.ts";

// Seats friends claimed (claims.ts, APP16), for everything that ends a booking. A claimed seat is a booking of its own,
// `parentId` the one it came off, which admits one fewer for it: seats sold never change with a claim, a take-back or a
// pass-on. Every path that holds both locks the booking, then the claimed seats (a claim, a take-back and a
// give-back the event before them, shared).

type Row = typeof bookings.$inferSelect;

/** How many more a booking's link can give away. The booker keeps one, and never gives a seat that's in. A ticket for one
 * is passed on whole: a free one nobody has used (Booking d10; a paid ticket moves only through the host). */
export const claimable = (b: Pick<Row, "status" | "quantity" | "admitted">, pricePaise: number) =>
  b.status !== "confirmed" ? 0 : b.quantity > 1 ? Math.min(b.quantity - 1, b.quantity - b.admitted) : pricePaise === 0 && b.admitted === 0 ? 1 : 0;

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
 * same moment can deadlock with it (40P01, a 500; again works). The caller holds the booking. A free booking's holder cancelling ends only their own (bookings.ts). */
export async function endClaims(tx: Tx, notify: Notify, bookingId: string, at: Date) {
  const gone = await tx
    .update(bookings)
    .set({ status: "cancelled", cancelledAt: at, link: null, claimLink: null })
    .where(and(eq(bookings.parentId, bookingId), eq(bookings.status, "confirmed")))
    .returning({ id: bookings.id, userId: bookings.userId, eventId: bookings.eventId });
  if (!gone.length) return;
  const [e] = await tx.select({ title: events.title }).from(events).where(eq(events.id, gone[0]!.eventId));
  for (const g of gone)
    await notify({ to: { userId: g.userId }, kind: "seatTakenBack", data: { eventId: g.eventId, title: e!.title, refunded: true }, key: `seat:${g.id}` }, tx);
}

export const priceOf = async (tx: Tx, ticketTypeId: string) =>
  (await tx.select({ n: ticketTypes.pricePaise }).from(ticketTypes).where(eq(ticketTypes.id, ticketTypeId)))[0]!.n;
