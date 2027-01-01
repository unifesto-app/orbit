import { type ApiError, codeRefused, formatPrice, type FreeByCoupon, type PayOrder, refundWhy, type Verified } from "@orbit/contract";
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
  | { order: PayOrder | FreeByCoupon; why?: string } // Review's lines, and what Pay opens, or Register books; `why`: the code sent with it was refused, so this is without it (EVENT19)
  | { code: string } // a code just typed was refused, and nothing else: Review stays as it was
  | { say: Said; link?: string; restart?: true; done?: true; back?: true; reread?: true; off?: true; open?: string } // a line; `link`: a ticket they hold; `restart`: nothing was booked, pick again; `done`: as that order's own status says, so it's forgotten; `open`: another order of theirs that may still be paid; `back`: to Tickets, the pick and what's typed kept; `reread`: the event read again too; `off`: the event won't take this booking, so an order for it on Review isn't paid
  | { wait: Said; orderId?: string; amountPaise?: number } // paid, still being confirmed: never pay again, Check again (on `orderId` and its amount if Book doesn't hold that order)
  | { out: true } // signed out: sign in and come back
  | { other: true }; // someone else has signed in since the page was drawn: it's drawn again, for them
export type Step = Next | { ticket: string }; // a booking whose link actions.ts reads

export const CONFIRMING = ["Confirming your payment", "Razorpay takes a minute or two."] as const;
export const SIGNED_OUT = ["Confirming your payment", "You’ve been signed out. Sign in and open Book again to see your ticket."] as const;
export const ALREADY = ["You’re already paying for this ticket", "Finish there, or wait a few minutes."] as const;
/** They hold this ticket type already (W31, BookHave): the API's "booked", or every type they could pick is theirs. */
export const have = (name: string) =>
  [`You already have ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}${/ticket$/i.test(name) ? "" : " ticket"}`, "One booking for each ticket type."] as const;
export const UNREACHED = ["Can’t reach Orbit right now", "Try again in a minute."] as const;
export const RELOAD = "Reload the page and try again."; // the page is from before a deploy: its actions are gone
export const PAY_OPEN = ["Your last payment for this event is still open", "You can change your order once it settles, usually within 10 minutes."] as const; // /pay's own words (API39)
const PENDING = ["Waiting for your UPI app", "If you approved it, your ticket comes shortly. Otherwise nothing was charged."] as const;
export const FAILED_LATE = ["That payment didn’t go through", "If money left your account, your bank sends it back."] as const;

/** Money that went back with no ticket (W30, BookRefunded board): how much, then why and when. `amountPaise`: the
 * order's, when Book knows it. Razorpay sends a normal refund in 5–7 working days; "usually" is the owner's (question 2). */
export const refunded = (reason?: string, amountPaise?: number): Said => [
  amountPaise ? `${formatPrice(amountPaise)} refunded in full` : "Refunded in full",
  `${refundWhy(reason)} Your bank usually shows it in 5–7 working days.`,
];

/** Checkout said paid: verify's answer. Or Check again while waiting: the order's status. `amountPaise`, here and in
 * afterClosed: the order's, for the refund line's words only. */
export function afterPaid(r: Result<Verified> | null, amountPaise?: number): Step {
  if (!r) return { wait: SIGNED_OUT };
  if (!r.ok) return r.error.error === "badSignature" ? { say: r.error.message } : { wait: CONFIRMING };
  return settled(r.data, amountPaise);
}

/** Checkout closed without saying paid (closed, or failed): the order's status. */
export function afterClosed(r: Result<Verified> | null, amountPaise?: number): Step {
  if (!r) return { out: true };
  if (!r.ok) return { say: ["We couldn’t check that payment", "Try again in a minute."] };
  const v = r.data;
  if (v.status === "pending") return { say: PENDING };
  if (v.status === "created" || v.status === "expired") return { say: ["Payment not completed", "Nothing was charged."] };
  if (v.status === "failed") return { say: ["Payment failed", "Try again, or pay another way."] };
  return settled(v, amountPaise);
}

/** Continue gave back an order already open (another tab, or this page before a reload): its status says whether
 * it's safe to pay. Only one with nothing taken on it opens. `trying`: a code was going on or off, so it may be this page's
 * own, its answer lost, and nobody is said to be paying it unless they are. One that may still be paid is named (`open`), so
 * another pick reads it first (API39). */
export function reopen(o: PayOrder, s: Result<Verified> | null, trying = false): Step {
  if (!s) return { out: true };
  if (!s.ok) return { say: trying ? UNREACHED : ALREADY, open: o.orderId };
  const v = s.data.status;
  if (v === "created" || v === "failed" || v === "expired") return { order: o };
  if (v === "pending") return { say: ALREADY, open: o.orderId };
  return settled(s.data, o.amountPaise);
}

/** Before another pick, or a code going on or off, replaces an order checkout was opened on: where that one stands, as a
 * new order beside one still being paid could take the money twice. Null when nothing was taken on it, so it can be
 * replaced. Money authorized on it is a wait, as anywhere else: it's a ticket in a minute. */
export function replacing(s: Result<Verified> | null, amountPaise?: number): Step | null {
  if (!s) return { out: true };
  if (!s.ok) return { say: UNREACHED };
  const v = s.data.status;
  if (v === "created" || v === "failed" || v === "expired") return null;
  if (v === "pending") return { say: PAY_OPEN };
  return settled(s.data, amountPaise);
}

/** The last order money may be on its way on (API39): one checkout was opened on, or the one a payOpen named. `pick` (pickOf)
 * and the amount aren't known for a named one. */
export type Opened = { orderId: string; amountPaise?: number; pick?: string };
/** What the API gives one order for, whatever the names and answers. */
export const pickOf = (tier?: string, n?: number, coupon?: string) => JSON.stringify([tier, n, coupon]);
/** Whether its status is read before /pay: for any other pick, or when its own isn't known. The same pick gets its own
 * order back from /pay. */
export const checkFirst = (was: Opened | undefined, pick: string): was is Opened => !!was && was.pick !== pick;
/** What that status does: replacing's, but a pending one whose pick isn't known is left to /pay ("ask"), which gives that
 * pick its own order back and refuses any other. */
export const firstNext = (was: Opened, s: Result<Verified> | null): Step | "ask" | null => (s?.ok && s.data.status === "pending" && !was.pick ? "ask" : replacing(s, paise(was.amountPaise)));
/** Whether it's read after /pay instead, before the new order shows: another order came back and it wasn't found clear
 * first. /pay asks only about the last hour's, so its answer alone doesn't say an older one is done. */
export const checkAfter = (was: Opened | undefined, clear: boolean, o: PayOrder | FreeByCoupon): was is Opened => !!was && !clear && ("free" in o || o.orderId !== was.orderId);
/** The one to remember after an answer. Another order ends it (it was checked), and so does its own status saying it's done;
 * a refusal never does, but may name the one that's open. */
export function remember(was: Opened | undefined, r: Next): Opened | undefined {
  if ("order" in r) return !("free" in r.order) && r.order.orderId === was?.orderId ? was : undefined;
  if (!("say" in r)) return was;
  return r.open && r.open !== was?.orderId ? { orderId: r.open } : r.done ? undefined : was;
}
/** A wait on an order that isn't Review's: Check again needs it. */
export const waitingOn = (o: Opened, r: Next): Next => ("wait" in r ? { ...r, orderId: o.orderId, amountPaise: o.amountPaise } : r);

/** The order's amount as the page sends it to actions.ts: only words, the refund line's. Nothing is paid or checked on
 * it, and anything but a whole number of paise leaves the line without one. */
export const paise = (n: unknown) => (Number.isSafeInteger(n) && (n as number) > 0 ? (n as number) : undefined);

/** The order a wait is on, for Check again: the one the answer names, else the one Book was already waiting on, else
 * Review's. An order Continue found already open stays through every "Confirming" after it. */
export const waitOn = (r: { orderId?: string; amountPaise?: number }, was?: { orderId?: string; amountPaise?: number } | null, paying?: PayOrder | null) => {
  const o = [r, was, paying].find((x) => x?.orderId); // its own amount, or none: never another order's
  return { orderId: o?.orderId, amountPaise: o?.amountPaise };
};

/** Whether the order on Review can still be paid after this answer to a code going on or off: a refusal of the code, a busy
 * API or a lost answer leaves it, and it books at the total shown. One about the event, the pick or the order itself doesn't. */
export const keepsOrder = (r: Next) => !("say" in r && (r.back || r.restart || r.off));

/** What an answer does to the steps. `back`: to Tickets, its order gone. `reread`: the event is read again. `onReview`: an
 * order or a free one's sums are up; without them, a refusal about the event is only said. */
export function moves(r: Next, onReview: boolean): { back: boolean; reread: boolean } {
  if (!("say" in r)) return { back: false, reread: false };
  const off = onReview && !keepsOrder(r);
  return { back: off || !!r.back || !!r.restart, reread: off || !!r.reread || !!r.restart };
}

/** The code to keep after an answer: Review's, none once booked, and else the one kept already. */
export const codeKept = (r: Next, was?: string): string | undefined => ("order" in r ? r.order.breakdown.coupon?.code : "link" in r && !("say" in r) ? undefined : was);

/** Whether /pay is asked again without the code it refused: one that was on already, never one just typed. */
export const dropsCode = (r: Next, coupon?: string, trying = false) => "code" in r && !!coupon && !trying;

/** Review's answer after a refusal, with why. A later refusal's reason wins, as it's why Review shows what it does; and
 * a code that makes it free after all needs none. */
export const because = (why: string, r: Next): Next => ("order" in r && !("free" in r.order) ? { ...r, why: r.why ?? why } : r);

/** What /book's refusal does to the code that made the tickets free. `ask`: Review's sums are asked for again, with `code`
 * still on when it only leaves something to pay now, else at full price. Any other refusal isn't about the code. */
export const codeAfterBook = (error: string, code?: string): { ask: false } | { ask: true; code?: string } =>
  !codeRefused(error) ? { ask: false } : { ask: true, code: error === "couponPays" ? code : undefined };

/** Why the API won't book or price a pick, but "booked", whose ticket actions.ts looks up. Only an answer about the event
 * or the pick is `off`: a busy or unreachable API says nothing about the order on Review. */
export function refusal(status: number, e: ApiError): Exclude<Next, { order: unknown }> {
  if (codeRefused(e.error)) return { code: e.message };
  // Their last order for the event may still be paid (API39): the pick, Review's order and the code all stay.
  if (e.error === "payOpen") return { say: PAY_OPEN, open: e.orderId };
  // A name it won't take is changed where it's typed.
  if (["teamTaken", "notAllowed"].includes(e.error)) return { say: e.message, back: true };
  // The host changed their questions: they're read again, and what still answers them is kept (EVENT18).
  if (e.error === "answers") return { say: e.message, back: true, reread: true };
  // Fewer left, or another team size, than the page shows: the types are read again.
  if (["fewLeft", "teamSize"].includes(e.error)) return { say: e.message, restart: true };
  return { say: e.message, ...([400, 403, 404, 409].includes(status) && { off: true as const }) };
}

// Paid: the ticket. Money that came with no seat went back, and a payment that failed late took nothing: pick again.
// Anything else is still being confirmed. A refund on a payment that had a booking is one asked for later, maybe in
// part: no amount on it.
function settled(v: Verified, amountPaise?: number): Step {
  if (v.status === "paid") return v.bookingId ? { ticket: v.bookingId } : { wait: CONFIRMING };
  if (v.status === "refundPending" || v.status === "refunded") return { say: refunded(v.reason, v.bookingId ? undefined : amountPaise), restart: true, done: true };
  if (v.status === "failed" || v.status === "expired") return { say: FAILED_LATE, restart: true, done: true };
  return { wait: CONFIRMING };
}

/** Whether Book, kept as it was left and shown again with another ticket picked on the event's page, goes to that one: never
 * while an answer is out or a payment is being confirmed. */
export const turnsTo = (want: string | undefined, was: string | undefined, now: { busy: boolean; wait: boolean }): boolean =>
  !!want && want !== was && !now.busy && !now.wait;

/** The type Book opens on: `want`, the one picked on the event's page (?ticket=), or with none the first that can be booked.
 * Null when that can't: one that has gone since is never swapped for another they didn't ask for. */
export function openOn(tiers: readonly { id: string; min: number; off: boolean }[], want?: string): { id: string; n: number } | null {
  const t = tiers.find((t) => t.id === want) ?? tiers.find((t) => !t.off);
  return t && !t.off ? { id: t.id, n: t.min } : null;
}
