import { FeePlan, feeTerms, type PayOrder } from "@orbit/contract";

/** The buyer fee % behind an order's fee on top, for Review's "3% of ₹598" (plan F51, question 1): the API sends the fee
 * as an amount only, so this runs the contract's own fee maths for each plan and keeps the one that gives that exact fee.
 * Neither or both (only under about ₹1 a ticket), or a fee included in the price (0 on top): null, and Review leaves the
 * note out. A third plan shows no % until the API sends the plan (W32). */
export function feePercent(unitPaise: number, quantity: number, feePaise: number): number | null {
  const fits = FeePlan.options.map((p) => feeTerms(unitPaise, quantity, p, false)).filter((t) => t.buyerFeePaise === feePaise);
  return fits.length === 1 ? fits[0]!.buyerFeeBps / 100 : null;
}

/** Review's statement from the API's order: the tickets (`unit` × `n`), the fee on top (null when there is none or it is
 * included) with its %, and the total, which is the order's amount, the number Razorpay's checkout charges. */
export function review(o: PayOrder, n: number) {
  const price = o.breakdown.pricePaise;
  const fee = o.breakdown.feePaise > 0 ? o.breakdown.feePaise : null;
  const unit = n ? price / n : 0;
  return { price, fee, total: o.amountPaise, unit, pct: fee !== null ? feePercent(unit, n, fee) : null };
}
