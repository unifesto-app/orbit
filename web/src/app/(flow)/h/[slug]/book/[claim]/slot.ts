import { formatPrice, indiaDay, type MySlot, type PayOrder, refundWhy, type StationRow, slotPrice, type Verified } from "@orbit/contract";
import type { Result } from "../../../../../../session";
import { timeUp } from "../../../../../format.ts";
import { hoursOf, units } from "../../../../../(home)/h/[slug]/venue.ts";
import { afterClosed, afterPaid, CONFIRMING, FAILED_LATE, type Said } from "../../../../event/[slug]/book/next.ts";

// What a slot's page says, from the API's answers alone (WEB52): no React and no clock of its own, so slot.test.ts runs it
// on Node. Every time here is the API's, `now` too: a wrong clock on the device changes nothing. Two answers decide it
// (WEB53): where the slot stands (stateOf) and, for one not booked with an order on it, where its money does (moneyOf).

export type State = "held" | "lapsed" | "letGo" | "sentBack" | "booked" | "in" | "noShow" | "cancelled" | "refunded";

/** Where the hold or booking stood when the API answered. */
export function stateOf(s: MySlot): State {
  if (s.status === "paid") return "booked";
  if (s.status === "checked_in") return "in";
  if (s.status === "released") return s.noShow ? "noShow" : "cancelled";
  if (s.status === "refunded") return "refunded";
  if (s.paid) return "sentBack"; // the money landed and couldn't book it, so it went back
  if (s.letGo) return "letGo"; // by them, or by staff
  return s.holdEndsAt !== null && Date.parse(s.holdEndsAt) > Date.parse(s.now) ? "held" : "lapsed";
}

/** The band's word once it's booked, whatever became of it after; undefined while it's only a hold. */
export const STATUS: Partial<Record<State, string>> = {
  booked: "Booked",
  in: "Checked in",
  noShow: "Released as a no-show",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

/** Where the money for a slot not booked yet stands. "clear": the API says nothing was taken, or no order was ever made.
 * "failed": the same, after a try that failed. Anything else may be money on its way, so paying again, letting go and
 * holding again all wait for it. "asking": not asked yet. */
export type Money = "clear" | "failed" | "asking" | "pending" | "confirming" | "signedOut" | "unknown";
export const isClear = (m: Money) => m === "clear" || m === "failed";

/** The API's word on an order (GET /payments/:orderId, or verify's), by event Book's rules (next.ts). `paid`: checkout said
 * the money went, so only the API saying it didn't clears it. "settled": it booked the slot or went back, and the slot's
 * own read says which. Event Book can't be asked that, as it takes paid with no booking id for "still confirming", and
 * a slot's never has one. */
export function moneyOf(r: Result<Verified>, paid: boolean): Money | "settled" {
  if (r.ok && (r.data.status === "paid" || r.data.status === "refundPending" || r.data.status === "refunded")) return "settled";
  if ("wait" in (paid ? afterPaid(r) : afterClosed(r))) return "confirming";
  if (!r.ok) return "unknown";
  if (r.data.status === "pending") return "pending";
  return paid || r.data.status === "failed" ? "failed" : "clear";
}

/** What a try at paying came to when nothing was taken, in event Book's words; null when it isn't known, or money may be
 * on its way. */
export function tried(r: Result<Verified>, paid: boolean): Said | null {
  const m = moneyOf(r, paid);
  if (m === "settled" || !isClear(m)) return null;
  const n = paid ? afterPaid(r) : afterClosed(r);
  return "say" in n ? n.say : null;
}

/** What the page says while the money isn't clear. */
export const WAITS: Partial<Record<Money, readonly [string, string]>> = {
  pending: ["Waiting for your UPI app", "If you approved it, your slot comes shortly. Otherwise nothing was charged."],
  confirming: CONFIRMING,
  signedOut: ["Confirming your payment", "You’ve been signed out. Sign in to see your booking."],
  unknown: ["We couldn’t check your payment", "Try again in a minute."],
};

/** Money that came back with no slot for it, or beside one they had (settle's reason, api/src/payments/routes.ts). "full"
 * is also a venue that paused, or a start gone by: the board's words stay (plan NB33). */
export function sentBack(amountPaise: number, reason?: string): readonly [string, string] {
  const why =
    reason === "booked" ? "That slot was already yours." : reason === "demo" ? refundWhy(reason) : reason && reason !== "full" ? "We couldn’t book that slot." : "Your hold ran out before the payment landed, and the time was taken.";
  return [`${formatPrice(amountPaise)} refunded in full`, `${why} Your bank usually shows it in 5–7 working days.`];
}

/** Whether an order may be asked for: a live hold with a price and no money on its way. */
export const canPay = (s: MySlot, m: Money) => stateOf(s) === "held" && s.totalPaise > 0 && isClear(m);

/** Hold again: before its start, and never while money may still land on this one (it would come back, or book both). */
export const canHoldAgain = (s: MySlot, m: Money) => isClear(m) && Date.parse(s.start) > Date.parse(s.now);

/** What a hold that ended says, or null for one that hasn't. "Nothing was charged" only when the API says so, and a free
 * slot had nothing to charge. */
export function ended(s: MySlot, m: Money): { title: string; line?: string } | null {
  const state = stateOf(s);
  if (state !== "lapsed" && state !== "letGo") return null;
  const charged = s.totalPaise > 0 && (m === "clear" ? "Nothing was charged." : m === "failed" && FAILED_LATE[1]);
  const line = [charged, canHoldAgain(s, m) && "Hold it again while it’s free."].filter(Boolean).join(" ");
  return { title: state === "lapsed" ? "The hold ran out" : "This hold was let go", line: line || undefined };
}

/** Whether leaving may let the slot go: a live hold with no money on its way. */
export const canLetGo = (s: MySlot, m: Money) => stateOf(s) === "held" && isClear(m);

/** Until when it can be cancelled once paid, and what comes back, said above Pay. The booking fee stays; one inside the
 * price isn't named in the order, so then no amount is. */
export function cancelLine(s: Pick<MySlot, "cancelUntil" | "now">, o: PayOrder): string {
  if (!s.cancelUntil) return "This slot can’t be cancelled, as it starts soon.";
  const day = indiaDay(s.cancelUntil);
  const until = `Cancel until ${timeUp(s.cancelUntil)} ${day === indiaDay(s.now) ? "today" : `on ${day}`}`;
  return o.breakdown.feeIncluded ? `${until} and your money comes back, less the booking fee.` : `${until} and ${formatPrice(o.breakdown.pricePaise)} comes back.`;
}

/** Whether Pay would still charge what the page shows, on the same terms. */
export const sameTerms = (was: { order: PayOrder; cancelUntil: string | null }, now: { order: PayOrder; cancelUntil: string | null }) =>
  was.order.amountPaise === now.order.amountPaise && was.order.breakdown.pricePaise === now.order.breakdown.pricePaise && was.cancelUntil === now.cancelUntil;

const HALF = 1_800_000;
export const hoursIn = (s: Pick<MySlot, "start" | "end">) => (Date.parse(s.end) - Date.parse(s.start)) / (2 * HALF);

/** The price's maths, "2 hours × ₹1,200" ("2 hours × 3 PCs × ₹120"): only when every hour of it costs the same and it
 * comes to exactly `pricePaise`. */
export function mathOf(s: MySlot, st: StationRow | undefined, pricePaise: number): string | undefined {
  if (!st) return;
  const hours = hoursIn(s);
  const rates = new Set(Array.from({ length: hours * 2 }, (_, i) => slotPrice(st, Date.parse(s.start) + i * HALF, 0.5) * 2));
  const [rate] = rates;
  if (rates.size !== 1 || rate! * hours * s.count !== pricePaise) return;
  return [hoursOf(hours), s.count > 1 && units(s.station.unit, s.count), formatPrice(rate!)].filter(Boolean).join(" × ");
}

/** What's left of the hold, `elapsed` ms after the read was sent: never below 0, never more than the API said. */
export const leftMs = (s: Pick<MySlot, "now" | "holdEndsAt">, elapsed: number) =>
  s.holdEndsAt === null ? 0 : Math.max(0, Date.parse(s.holdEndsAt) - Date.parse(s.now) - Math.max(0, elapsed));

/** "9:42", rounded down. */
export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const many = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
/** The same for a screen reader: "9 minutes 42 seconds", "No time". */
export function spoken(ms: number): string {
  const s = Math.floor(ms / 1000);
  return [s >= 60 && many(Math.floor(s / 60), "minute"), s % 60 > 0 && many(s % 60, "second")].filter(Boolean).join(" ") || "No time";
}
