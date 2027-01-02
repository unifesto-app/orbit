import { FEE_PLANS, type FeePlan, feeTerms, formatPrice } from "@orbit/contract";

// What a host would make, from the same maths the API charges with. Pure, so for-hosts.test.ts runs it on Node.

/** The most of each: the API's own limits on a ticket type (contract TicketTypeFields), the price in rupees. */
export const MOST = { tickets: 100_000, rupees: 1_000_000 };

/** What's typed as a number, kept to the most there can be; null when there's none. */
export function typed(text: string, most: number): number | null {
  const digits = text.replace(/\D/g, "");
  return digits ? Math.min(Number(digits), most) : null;
}

/** "1,20,000" */
export const commas = (n: number) => n.toLocaleString("en-IN");

export type Plan = { plan: FeePlan; get: string; buyer: string; you: string; each: string };

/** Both plans at once, or null when it's free and there's no fee to pick. */
export function plans(tickets: number, rupees: number): Plan[] | null {
  if (!rupees) return null;
  return (Object.keys(FEE_PLANS) as FeePlan[]).map((plan) => {
    const t = feeTerms(rupees * 100, tickets, plan, false);
    return {
      plan,
      get: formatPrice(t.pricePaise - t.commissionPaise),
      buyer: `${t.buyerFeeBps / 100}% from the buyer`,
      you: t.commissionBps ? `${t.commissionBps / 100}% from you` : "Nothing from you",
      each: formatPrice(t.amountPaise / tickets),
    };
  });
}
