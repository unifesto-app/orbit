import type { ApiError, FreeByCoupon, PayOrder, Verified } from "@orbit/contract";
import type { Result } from "../../../session.ts";
import { curly } from "../../words.ts";
import { afterClosed, afterPaid, type Next, type Opened, PAY_OPEN, refusal, type Said, SIGNED_OUT } from "./next.ts";

// What the Book page does next, from the API's answers (ask.ts asks, book.tsx acts on it). What an answer means is next.ts's,
// as on the Door and a held slot. This says which of the drawings shows it, and keeps the README's rule: while money may
// still be moving there is no Pay, only Check again. Pure, so booking.test.ts runs every case on Node.

/** An order whose money may still land. `paid`: checkout said it went, so only the API saying otherwise clears it. */
export type On = { orderId: string; amountPaise?: number; paid: boolean };
/** Why there is only Check again. "checking": asked now, as the page came back to an order it had kept. "out": signed out
 * since, so Sign in stands there. "paying", "lastOpen": paid somewhere else, or earlier. */
export type Wait = "checking" | "confirming" | "out" | "signature" | "pending" | "unchecked" | "paying" | "lastOpen";
/** What the title says when it isn't asking who's coming, with nothing on its way. */
export type News =
  | { at: "offline" | "reload" | "notLoaded" | "changed" | "notCompleted" | "gone" | "team" | "booked" }
  | { at: "failed"; orderId: string; amountPaise?: number }
  | { at: "failedLate"; orderId: string }
  | { at: "refunded"; reason?: string; amountPaise?: number }
  | { at: "few"; left: number; message: string }
  | { at: "said"; message: string }; // the API's own words
/** `reread`: the event is read again, as it isn't as it was drawn. `opened`: another order of theirs that may still be paid,
 * read before the next one is made. `clear`: what was waited on took nothing, and the page is as it was. */
export type Turn =
  | { go: string; qr?: string | null } // their ticket's link
  | { order: PayOrder | FreeByCoupon; why?: string } // `why`: the code sent with it was refused, so it's without one
  | { code: string } // a code just typed was refused, and nothing else
  | ({ wait: Wait; of?: PayOrder } & On) // `of`: that order, when it's for what's picked now
  | { news: News; reread?: true; opened?: string }
  | { clear: true }
  | { out: true }
  | { other: true };

export const BAD: Turn = { news: { at: "said", message: "Something went wrong. Reload the page and try again." } };

/** Where an order stands. `was`: what it was already waited on for, whose words stay while nothing has changed. */
export function standing(r: Result<Verified> | null, on: On, was?: Wait): Turn | { ticket: string } {
  if (!r) return on.paid ? { wait: "out", ...on } : { out: true };
  const s = on.paid ? afterPaid(r, on.amountPaise) : afterClosed(r, on.amountPaise);
  if ("ticket" in s) return s;
  if ("wait" in s) return { wait: "confirming", ...on, paid: true };
  const elsewhere = was === "paying" || was === "lastOpen";
  // No order of theirs by that number, so nothing to wait for. Once checkout said paid, that alone isn't taken for an answer.
  if (!r.ok && r.status === 404 && !on.paid) return { clear: true };
  // Checkout said paid, and its signature didn't match: that says nothing about the money, so it's followed as one that
  // closed, until the API says where it is.
  if (!r.ok) return on.paid ? { wait: "signature", ...on, paid: false } : { wait: elsewhere || was === "signature" ? was : "unchecked", ...on };
  const v = r.data;
  switch (v.status) {
    case "pending":
      return { wait: elsewhere ? was : "pending", ...on };
    // On an order that had a booking it's one asked for later, maybe in part: no amount (next.ts settled)
    case "refundPending":
    case "refunded":
      return { news: { at: "refunded", reason: v.reason, amountPaise: v.bookingId ? undefined : on.amountPaise }, reread: true };
    default:
      if (on.paid) return { news: { at: "failedLate", orderId: on.orderId }, reread: true };
      if (elsewhere) return { clear: true };
      return { news: v.status === "failed" ? { at: "failed", orderId: on.orderId, amountPaise: on.amountPaise } : { at: "notCompleted" } };
  }
}

/** Once paid, the answer about their ticket (pay.ts ticketOf): cancelled since, there's nothing to pay for again. */
export function linked(r: Next, on: On): Turn {
  if ("link" in r && !("say" in r)) return { go: r.link };
  if ("say" in r) return { news: { at: "gone" }, reread: true };
  return { wait: "wait" in r && r.wait !== SIGNED_OUT ? "confirming" : "out", ...on, paid: true };
}

/** Why /pay or /book said no. "booked" is ask.ts's, as their ticket is looked up. */
export function refused(status: number, e: ApiError): Turn {
  const r = refusal(status, e);
  if ("code" in r) return { code: curly(r.code) };
  // Their last order for the event may still be paid (API39): it's followed, and Pay waits for it
  if (e.error === "payOpen") return e.orderId ? { wait: "lastOpen", orderId: e.orderId, paid: false } : { news: { at: "said", message: PAY_OPEN.join(". ") } };
  if (e.error === "teamTaken") return { news: { at: "team" } };
  const left = (e as { left?: unknown }).left;
  if (e.error === "fewLeft" && Number.isSafeInteger(left)) return { news: { at: "few", left: left as number, message: e.message }, reread: true };
  if (e.error === "free" || e.error === "paidLater") return { news: { at: "changed" }, reread: true }; // free now, or not any more
  const again = "say" in r && (r.off || r.reread || r.restart);
  return { news: { at: "said", message: e.message }, ...(again && { reread: true as const }) };
}

/** Pay, from the tap to checkout. Nothing opens unless the order comes to `shown`, whoever it was drawn for is still here
 * (`still`), and they haven't left the page (`here`). An order that doesn't is handed back, for the page to say what it does
 * come to. */
export async function payNow(d: { shown: number; here: () => boolean; order: () => Promise<Turn>; still: () => Promise<Turn | null>; open: (o: PayOrder) => Said | null }): Promise<Turn | "left" | "open"> {
  const r = await d.order();
  if (!d.here()) return "left";
  if (!("order" in r) || !opensAt(r.order, d.shown)) return r;
  const no = await d.still();
  if (!d.here()) return "left";
  if (no) return no;
  const not = d.open(r.order);
  return not ? { news: { at: "said", message: typeof not === "string" ? not : not.join(". ") } } : "open";
}

/** Whether checkout may open on this order: only ever at the total on the page. */
export const opensAt = (o: PayOrder | FreeByCoupon, shown: number): o is PayOrder => !("free" in o) && o.amountPaise === shown;

/** News that an order is over: money that went back, or never came, so there's another to pick. */
export const isOver = (n: News) => n.at === "refunded" || n.at === "failedLate" || n.at === "gone";

/** The order to ask about before the next one is made, after an answer: another one ends it, as it was asked about first, and
 * so does its own being over. One that closed unpaid stays, as it can still be paid in another tab. */
export function remember(was: Opened | undefined, r: Turn): Opened | undefined {
  const of = (orderId: string) => (orderId === was?.orderId ? was : { orderId });
  if ("order" in r) return "free" in r.order || r.order.orderId !== was?.orderId ? undefined : was;
  if ("wait" in r) return of(r.orderId);
  if (!("news" in r)) return was;
  return r.opened ? of(r.opened) : isOver(r.news) ? undefined : was;
}

/** Which of its faces the page shows. Pay and Register are on "pick" alone, so never while an order is waited on. "back": money
 * that came back, with their ticket or nothing to book instead. */
export type Face = "done" | "wait" | "back" | "mine" | "shut" | "pick";
export function faceOf(x: { done: boolean; wait: boolean; up: boolean; news: News | null; mine: boolean; shut: boolean }): Face {
  if (x.done) return "done";
  if (x.wait) return "wait";
  if (x.up) return "pick";
  const n = x.news;
  if (n?.at === "refunded" && (n.reason === "booked" || n.reason === "cancelled")) return "back";
  if (x.mine && !(n && isOver(n))) return "mine";
  return x.shut ? "shut" : "pick";
}
