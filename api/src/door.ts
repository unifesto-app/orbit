import { eq } from "drizzle-orm";
import type { DoorPage } from "@orbit/contract";
import { doorSales } from "./db/schema.ts";
import type { Tx } from "./http.ts";

// A walk-in pays at an event's door on their own phone (EVENT15). The Door makes a QR for one ticket type and count; it
// opens heyorbit.in/door/<link> (door-routes.ts), and /pay or /book take the link as `door` (payments/routes.ts, bookings.ts). The first
// person whose order is written has the QR. No seat is held: money landing takes one, or goes back whole (settle).
// Nothing here lets anyone in: the Door does, with check-in's admit, once it reads "paid".
// Locks: the QR's row is the last one taken, everywhere: after the payment, the person, the event and its host, the
// ticket type and the coupon. The link is never logged: it goes in a body.

type Row = typeof doorSales.$inferSelect;

const MIN = 60_000;
export const DOOR_OPEN_FOR = 10 * MIN; // to be taken
// All from when it was made, for whoever took it: to start a payment or try again, then for its money to land. Razorpay
// ends an abandoned attempt after about 10 minutes, so one started in time lands in time.
export const DOOR_ORDER_FOR = 20 * MIN;
export const DOOR_PAY_FOR = 30 * MIN;

// Exactly at its limit, it's over: `taken`, the limit once someone has it.
export const over = (s: Row, now: number, taken: number) => s.closedAt !== null || now >= s.createdAt.getTime() + (s.userId ? taken : DOOR_OPEN_FOR);
export const doorLate = (s: Row, now: number) => now >= s.createdAt.getTime() + DOOR_PAY_FOR;
/** What a QR is to this person, or to someone signed out. `open`: it can take their order. */
export const stateFor = (s: Row, userId: string | undefined, now: number): DoorPage["state"] =>
  s.userId && s.userId !== userId ? "used" : s.bookingId ? "paid" : over(s, now, DOOR_ORDER_FOR) ? "ended" : "open";

const NO = {
  doorUsed: "This QR has been used. Ask at the door for a new one.",
  doorEnded: "This QR has run out. Ask at the door for a new one.",
  doorChanged: "This QR is for other tickets. Ask at the door for a new one.",
};
type No = { error: keyof typeof NO; message: string };
const no = (error: No["error"]): No => ({ error, message: NO[error] });

/** The QR an order or a free booking comes on, or why it can't; null for a link we don't have. Only looks: takeDoor takes
 * it. One they've paid on already goes on to seatCheck, which says so. */
export async function doorOn(tx: Tx, link: string, b: { eventId: string; userId: string; ticketTypeId: string; quantity: number }, now: number): Promise<Row | No | null> {
  const [s] = await tx.select().from(doorSales).where(eq(doorSales.link, link));
  if (!s) return null;
  if (s.eventId !== b.eventId || s.ticketTypeId !== b.ticketTypeId || s.quantity !== b.quantity) return no("doorChanged");
  const state = stateFor(s, b.userId, now);
  return state === "used" ? no("doorUsed") : state === "ended" ? no("doorEnded") : s;
}
/** The QR held, and theirs from now, or why not: someone else may have taken it since. The caller holds the person, and
 * takes no lock after this one. */
export async function takeDoor(tx: Tx, id: string, userId: string, now: number): Promise<No | null> {
  const [s] = await tx.select().from(doorSales).where(eq(doorSales.id, id)).for("update");
  const state = s ? stateFor(s, userId, now) : "ended"; // gone with its ticket type
  if (state !== "open") return no(state === "ended" ? "doorEnded" : "doorUsed");
  if (!s!.userId) await tx.update(doorSales).set({ userId }).where(eq(doorSales.id, id));
  return null;
}
