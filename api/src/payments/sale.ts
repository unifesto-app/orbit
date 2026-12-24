// What the host earns on one sale (saleMoney), on its own so review-demo.ts can share it without importing roles/.

const halfUp = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));

export type SaleTerms = { unitPricePaise: number; quantity: number; commissionPaise: number; buyerFeePaise: number; feeIncluded: boolean };
// One sale that gave a ticket or booked a slot: the price, less the commission and any fee the host included (both
// handed back in proportion to the price refunded), less the price refunded. A refund counts against the price first;
// any fee on top it hands back is Orbit's. A player's own cancel of a slot (a "request" refund) undoes the whole sale:
// the fee it kept is Orbit's.
export function saleMoney(p: SaleTerms, r: { n: number; cancel: boolean } | undefined) {
  const price = p.unitPricePaise * p.quantity;
  const undone = r?.cancel ? price : Math.min(r?.n ?? 0, price);
  const commission = p.commissionPaise - halfUp(p.commissionPaise * undone, price);
  const included = p.feeIncluded ? p.buyerFeePaise - halfUp(p.buyerFeePaise * undone, price) : 0;
  return { price, undone, commission, included, earnings: price - commission - included - undone };
}
