import { CONTACT, formatPrice, REFUND_BANK, refundWhy } from "@orbit/contract";
import { ORDER } from "../../(flow)/pay.ts";
import { CHECKING, PRICE_CHANGED } from "../../(flow)/door/[link]/door.ts";
import { curly, twoLines } from "../../words.ts";
import { letsIn } from "./names.ts";
import { ALREADY, aTicket, CONFIRMING, FAILED, FAILED_LATE, NOT_COMPLETED, PAY_OPEN, PENDING, RELOAD, SIGNED_OUT, UNCHECKED, UNREACHED } from "./next.ts";
import type { News, Wait } from "./paying.ts";

// Everything the Book page says over its ticket: a title, and a line under it (docs/design/website/book/). A payment's news is
// the title. The words of a payment are next.ts's, and a refund's are the contract's, never typed here.

export type Says = { title: string; line: string };
const pair = ([title, line]: readonly [string, string]): Says => ({ title, line });

// An API message as a title and its line: "Too many tries" over "Wait a minute."
const split = (message: string): Says => {
  const [title, line] = twoLines(curly(message));
  return { title: title.replace(/(?<!\.)\.$/, ""), line };
};

/** What's said while there is only Check again. `under`: the word under the total. `ask`: nobody knows yet, so there's a way
 * to ask about it. */
export const WAITS: Record<Wait, Says & { under: "Being confirmed" | "Not settled yet"; ask?: true }> = {
  checking: { title: CHECKING, line: "", under: "Not settled yet" },
  confirming: { ...pair(CONFIRMING), under: "Being confirmed" },
  out: { ...pair(SIGNED_OUT), under: "Being confirmed" },
  // The API's own words for a signature that doesn't match (api/src/payments/routes.ts), which booking.test.ts reads
  signature: { title: "We couldn’t confirm this payment here", line: "If money left your account, we’ll confirm or refund it on our own.", under: "Not settled yet", ask: true },
  pending: { ...pair(PENDING), under: "Not settled yet" },
  unchecked: { ...pair(UNCHECKED), under: "Not settled yet", ask: true },
  paying: { ...pair(ALREADY), under: "Not settled yet" },
  lastOpen: { ...pair(PAY_OPEN), under: "Not settled yet" },
};

/** What the title says of what just happened; null for what only changes the line under who's coming. */
export function newsSays(n: News): Says | null {
  switch (n.at) {
    case "offline":
      return pair(UNREACHED);
    case "reload":
      return split(RELOAD);
    case "notLoaded":
      return { title: "Razorpay’s checkout hasn’t loaded", line: "Check your connection and try again." };
    case "changed":
      return pair(PRICE_CHANGED);
    case "notCompleted":
      return pair(NOT_COMPLETED);
    case "failed":
      return { title: n.amountPaise ? `Payment of ${formatPrice(n.amountPaise)} failed` : FAILED[0], line: `${FAILED[1]} ${FAILED_LATE[1]}` };
    case "failedLate":
      return pair(FAILED_LATE);
    case "refunded":
      return { title: n.amountPaise ? `${formatPrice(n.amountPaise)} refunded in full` : "Refunded in full", line: `${refundWhy(n.reason)} ${REFUND_BANK}` };
    case "gone":
      return { title: "That ticket has been cancelled", line: "" };
    case "team":
      return { title: "Another team has that name", line: "Pick a different one." };
    case "booked":
      return { title: "Already booked", line: "" };
    case "said":
      return split(n.message);
    case "few":
      return null;
  }
}

/** What's asked over the ticket. `n` 0: none picked. `most`: the most of the picked type in one booking. `few`: the count was
 * just brought down to what's left. */
export function asks({ n, min, most, team, one, aged, few, photoId }: { n: number; min: number; most: number; team: boolean; one: boolean; aged: 18 | 21 | null; few?: number; photoId?: boolean }): Says {
  const alone = aged ? `This one is ${aged}+, so everyone books their own.${photoId === false ? "" : " Bring a photo ID."}` : `${letsIn(1)}.`;
  if (!n) return { title: "Which ticket?", line: aged ? alone : "Pick one, then say who’s coming." };
  const less = few !== undefined ? `Only ${few} left, so we made it ${few}.` : null;
  if (team) return { title: "Who’s on the team?", line: less ?? `Invite teammates from the Orbit app, and each claims their own ticket. Teams of ${min === most ? min : `${min} to ${most}`}.` };
  if (one) return { title: "One ticket each", line: alone };
  return { title: "Who’s coming?", line: less ?? `${letsIn(n)}. ${n >= most ? `${most} is the most in one booking.` : `Up to ${most} in one booking.`}` };
}

/** They have this one already. One of each type is all they can book; of an 18+ or 21+ event, one ticket. */
export const haveSays = (name: string, aged: boolean): Says => ({ title: "Already booked", line: `You have ${aTicket(name)}.${aged ? "" : " It’s one booking for each ticket type."}` });

/** An email to Orbit about a payment, its number already in the subject; null for anything that isn't an order's. */
export const askAbout = (orderId: string | undefined) => (orderId && ORDER.test(orderId) ? `mailto:${CONTACT}?subject=${encodeURIComponent(`Payment ${orderId}`)}` : null);
