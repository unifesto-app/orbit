import type { MySlot } from "@orbit/contract";

// What a slot's page says, from the API's answer alone (WEB52): no React and no clock of its own, so slot.test.ts runs it
// on Node. Every time here is the API's, `now` too: a wrong clock on the device changes nothing.

export type State = "held" | "lapsed" | "letGo" | "booked" | "in" | "noShow" | "cancelled" | "refunded";

/** Where the hold or booking stood when the API answered. */
export function stateOf(s: MySlot): State {
  if (s.status === "paid") return "booked";
  if (s.status === "checked_in") return "in";
  if (s.status === "released") return s.noShow ? "noShow" : "cancelled";
  if (s.status === "refunded") return "refunded";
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

/** Hold again: only a free slot (WEB53 pays for the rest), and only before its start. */
export const canHoldAgain = (s: MySlot) => s.totalPaise === 0 && Date.parse(s.start) > Date.parse(s.now);

/** What a hold that ended says, or null for one that hasn't. "Nothing was charged" only where that's known: an order on it
 * may still have money on its way, and a free slot had none to charge. WEB53 asks GET /payments/:orderId here. */
export function ended(s: MySlot): { title: string; line?: string } | null {
  const state = stateOf(s);
  if (state !== "lapsed" && state !== "letGo") return null;
  const line = [s.totalPaise > 0 && !s.order && !s.paid && "Nothing was charged.", canHoldAgain(s) && "Hold it again while it’s free."].filter(Boolean).join(" ");
  return { title: state === "lapsed" ? "The hold ran out" : "This hold was let go", line: line || undefined };
}

/** Whether leaving may let the slot go: a live hold with no order on it. With one, money may be on its way (WEB53). */
export const canLetGo = (s: MySlot) => stateOf(s) === "held" && s.order === null;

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
