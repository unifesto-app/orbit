import type { PaymentRow } from "@orbit/contract";

// Paise as staff read them: "₹1,236", "₹0" (never "Free": these are amounts, not prices).
export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);

/** What a payment is made of (HQCoupon.dc.html): the seats at full price, what a coupon took off them (EVENT19), and the
 * buyer fee when it's on top. They add up to what was charged. `n`: the figures after the words. */
export function paidRows(p: Pick<PaymentRow, "quantity" | "unitPricePaise" | "couponCode" | "couponOffPaise" | "feeIncluded" | "buyerFeeBps" | "buyerFeePaise">) {
  const off = p.couponOffPaise ?? 0; // each ticket's; unitPricePaise is the price after it
  const times = (each: number) => `${p.quantity} × ${inr(each)}`;
  return [
    { what: "Seats,", n: times(p.unitPricePaise + off), paise: (p.unitPricePaise + off) * p.quantity },
    ...(p.couponCode ? [{ what: `Coupon ${p.couponCode},`, n: times(off), paise: -off * p.quantity }] : []),
    ...(p.feeIncluded ? [] : [{ what: "Buyer fee,", n: `${p.buyerFeeBps / 100}% of ${inr(p.unitPricePaise * p.quantity)}`, paise: p.buyerFeePaise }]),
  ];
}

/** Under a booking's ticket: its price, "₹399 before ROAST20" when a coupon took some off, or "Free by ROAST20". */
export const ticketPrice = (pricePaise: number, couponCode?: string) =>
  pricePaise ? `${inr(pricePaise)}${couponCode ? ` before ${couponCode}` : ""}` : couponCode ? `Free by ${couponCode}` : "Free";
