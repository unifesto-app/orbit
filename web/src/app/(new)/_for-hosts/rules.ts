import { FEE_PLANS, type FeePlan, feeTerms, formatPrice } from "@orbit/contract";

// What a host would make, from the same maths the API charges with. Pure, so for-hosts.test.ts runs it on Node.

/** The most of each: the API's own limits on a ticket type (contract TicketTypeFields), the price in rupees. */
export const MOST = { tickets: 100_000, rupees: 1_000_000 };

/** What's typed, as it's shown and as a number: its commas are Indian, and it's kept to the most there can be. A price has
 * up to two places after its point. `n` is null when there's no number. */
export function typed(raw: string, most: number, paise = false): { text: string; n: number | null } {
  const [whole = "", ...after] = raw.replace(/[^\d.]/g, "").split(".");
  const rest = paise && after.length ? `.${after.join("").slice(0, 2)}` : "";
  if (!/\d/.test(whole + rest)) return { text: rest, n: null };
  const n = Number(`${whole || 0}${rest}`);
  return n > most ? { text: commas(most), n: most } : { text: commas(Number(whole)) + rest, n };
}

/** Where the caret goes once the commas have moved: after as many digits and points as stood before it. */
export function caretAt(text: string, before: number): number {
  let at = 0;
  for (let left = before; left > 0 && at < text.length; at++) if (text[at] !== ",") left--;
  return at;
}

/** "1,20,000", and "499.50" as a price says it. */
export const commas = (n: number) => n.toLocaleString("en-IN", n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined);

/** A price there can be: free, or from ₹1 (contract TicketTypeFields). */
export const sells = (rupees: number) => rupees === 0 || rupees >= 1;

export type Plan = { plan: FeePlan; get: string; buyer: string; you: string; each: string };

/** Both plans at once, or null when it's free and there's no fee to pick. */
export function plans(tickets: number, rupees: number): Plan[] | null {
  if (!rupees) return null;
  return (Object.keys(FEE_PLANS) as FeePlan[]).map((plan) => {
    const t = feeTerms(Math.round(rupees * 100), tickets, plan, false);
    return {
      plan,
      get: formatPrice(t.pricePaise - t.commissionPaise),
      buyer: `${t.buyerFeeBps / 100}% from the buyer`,
      you: t.commissionBps ? `${t.commissionBps / 100}% from you` : "Nothing from you",
      each: formatPrice(t.amountPaise / tickets),
    };
  });
}
