import { EventFees, FeePlan, feeTerms, type PayOrder } from "@orbit/contract";

/** The host's fee plan from the public event (W32), or null from an API before W32, which sends none (or a plan this web
 * doesn't know). Without it Book works as before: Tickets says "fee at Review", and Review finds the % from the fee. */
export const feesOf = (e: unknown): EventFees | null => EventFees.safeParse(e).data ?? null;

/** Tickets' fee for a paid pick, before Review (W32): the contract's fee maths on the host's plan, as the API's order runs
 * it, so Review's statement says the same. Null without the plan, or with no paid pick. */
export const ahead = (unitPaise: number, quantity: number, fees: EventFees | null) =>
  fees && unitPaise > 0 && quantity > 0 ? feeTerms(unitPaise, quantity, fees.feePlan, fees.feeIncluded) : null;

/** The buyer fee % behind an order's fee on top, for Review's "3% of ₹598" (plan F51, question 1). The host's plan from
 * the event (W32), when its fee is the order's. Else (no plan, or the host changed it since the page loaded) the fee is
 * matched against each plan's maths and the one that gives that exact fee is kept. Neither or both (only under about ₹1 a
 * ticket), or a fee included in the price (0 on top): null, and Review leaves the note out. */
export function feePercent(unitPaise: number, quantity: number, feePaise: number, plan?: FeePlan): number | null {
  if (feePaise <= 0) return null;
  const on = (p: FeePlan) => feeTerms(unitPaise, quantity, p, false);
  if (plan && on(plan).buyerFeePaise === feePaise) return on(plan).buyerFeeBps / 100;
  const fits = FeePlan.options.map(on).filter((t) => t.buyerFeePaise === feePaise);
  return fits.length === 1 ? fits[0]!.buyerFeeBps / 100 : null;
}

/** Review's statement from the API's order: the tickets (`unit` × `n`), the fee on top (null when there is none or it is
 * included) with its % when exact, and the total, which is the order's amount, the number Razorpay's checkout charges.
 * `plan`: the host's, from the event, when the API sent it. */
export function review(o: PayOrder, n: number, plan?: FeePlan) {
  const price = o.breakdown.pricePaise;
  const fee = o.breakdown.feePaise > 0 ? o.breakdown.feePaise : null;
  const unit = n ? price / n : 0;
  // The note reads "3% of <price>", so it shows only when that is exactly the fee: rounding per seat on a paise price
  // (10 × ₹49.50 → ₹14.90, not ₹14.85) leaves it out.
  const pct = fee !== null ? feePercent(unit, n, fee, plan) : null;
  return { price, fee, total: o.amountPaise, unit, pct: pct !== null && price * pct === fee! * 100 ? pct : null };
}

/** Book on one page (plan F51 W28): only when every ticket type is free, so there's no money to review. A paid event
 * with a free type keeps both steps (call 11), and so does a fee-included one (its prices are still above 0). */
export const onePage = (tiers: { pricePaise: number }[]) => tiers.length > 0 && tiers.every((t) => t.pricePaise === 0);
