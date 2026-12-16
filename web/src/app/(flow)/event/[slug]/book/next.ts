import { type PayOrder, refundSays, type Verified } from "@orbit/contract";
import type { Result } from "../../../../../session";

// What Book does next, from the API's answers (actions.ts asks, book.tsx acts on it). The app's rules (app/src/pay.ts,
// orderNext and paidNext) in the web's words: once Razorpay has said paid, Pay is offered again only on a bad signature
// or the API's word that the payment went back or didn't go through, and an order someone is already paying is never
// opened a second time. Pure, so book.test.ts runs it. A null answer is a signed-out one.

// What Book says (plan F51 W29; BookFailed, BookPending, BookConfirm boards): a bold line, then a quiet one under it.
// A plain string is a bold line alone, as the API's own refusals show.
export type Said = string | readonly [bold: string, quiet: string];
export type Next =
  | { link: string } // the ticket: go to heyorbit.in/t/<link>
  | { order: PayOrder } // Review's lines, and what Pay opens
  | { say: Said; link?: string; restart?: true } // a line; `link`: a ticket they hold; `restart`: that order is done, pick again
  | { wait: Said; orderId?: string } // paid, still being confirmed: never pay again, Check again (on `orderId` if Book doesn't hold that order)
  | { out: true }; // signed out: sign in and come back
export type Step = Next | { ticket: string }; // a booking whose link actions.ts reads

export const CONFIRMING = ["Confirming your payment", "Razorpay takes a minute or two."] as const;
export const SIGNED_OUT = ["Confirming your payment", "You’ve been signed out. Sign in and open Book again to see your ticket."] as const;
export const ALREADY = ["You’re already paying for this ticket", "Finish there, or wait a few minutes."] as const;
const PENDING = ["Waiting for your UPI app", "If you approved it, your ticket comes shortly. Otherwise nothing was charged."] as const;
export const FAILED_LATE = ["That payment didn’t go through", "If money left your account, your bank sends it back."] as const;

/** Checkout said paid: verify's answer. Or Check again while waiting: the order's status. */
export function afterPaid(r: Result<Verified> | null): Step {
  if (!r) return { wait: SIGNED_OUT };
  if (!r.ok) return r.error.error === "badSignature" ? { say: r.error.message } : { wait: CONFIRMING };
  return settled(r.data);
}

/** Checkout closed without saying paid (closed, or failed): the order's status. */
export function afterClosed(r: Result<Verified> | null): Step {
  if (!r) return { out: true };
  if (!r.ok) return { say: ["We couldn’t check that payment", "Try again in a minute."] };
  const v = r.data;
  if (v.status === "pending") return { say: PENDING };
  if (v.status === "created" || v.status === "expired") return { say: ["Payment not completed", "Nothing was charged."] };
  if (v.status === "failed") return { say: ["Payment failed", "Try again, or pay another way."] };
  return settled(v);
}

/** Continue gave back an order already open (another tab, or this page before a reload): its status says whether
 * it's safe to pay. Only one with nothing taken on it opens. */
export function reopen(o: PayOrder, s: Result<Verified> | null): Step {
  if (!s) return { out: true };
  if (!s.ok) return { say: ALREADY };
  const v = s.data.status;
  if (v === "created" || v === "failed" || v === "expired") return { order: o };
  if (v === "pending") return { say: ALREADY };
  return settled(s.data);
}

// Paid: the ticket. Money that came with no seat went back, and a payment that failed late took nothing: pick again.
// Anything else is still being confirmed.
function settled(v: Verified): Step {
  if (v.status === "paid") return v.bookingId ? { ticket: v.bookingId } : { wait: CONFIRMING };
  if (v.status === "refundPending" || v.status === "refunded") return { say: refundSays(v.reason), restart: true };
  if (v.status === "failed" || v.status === "expired") return { say: FAILED_LATE, restart: true };
  return { wait: CONFIRMING };
}
