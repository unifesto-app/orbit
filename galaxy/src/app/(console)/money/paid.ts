import { orbitSide, type PaymentDetail, type PaymentRow, type StaffBooking } from "@orbit/contract";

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

/** Orbit's fees (HQCoupon.dc.html), on a payment Razorpay took: the buyer fee and the commission as they were frozen, what
 * refunds handed back of them, and Razorpay's fee once it has said it. They add up to `keeps`, the HQ app's own figure
 * (orbitSide), with its `note` on Razorpay's fee. The commission is on the price less a fee that's in it. */
export function feeRows(d: Pick<PaymentDetail, "payment" | "refunds">) {
  const p = d.payment;
  const { fee, commission, razorpay, keeps, note } = orbitSide(d);
  const back = p.buyerFeePaise + p.commissionPaise - fee - commission;
  const base = p.unitPricePaise * p.quantity - (p.feeIncluded ? p.buyerFeePaise : 0);
  const rows = [
    { what: p.feeIncluded ? "Buyer fee, in the price" : "Buyer fee", n: "", paise: p.buyerFeePaise },
    { what: "Commission,", n: `${p.commissionBps / 100}% of ${inr(base)}`, paise: p.commissionPaise },
    ...(back ? [{ what: "Given back with refunds", n: "", paise: -back }] : []),
    ...(razorpay ? [{ what: `Razorpay’s fee${p.razorpayTaxPaise ? ", with GST of" : ""}`, n: p.razorpayTaxPaise ? inr(p.razorpayTaxPaise) : "", paise: -razorpay }] : []),
  ];
  return { rows, keeps, note };
}
/** "₹31.92", "− ₹159.60". */
export const signed = (paise: number) => (paise < 0 ? `− ${inr(-paise)}` : inr(paise));

/** Under a booking's payment: "3 bought", once friends claimed some of them. */
export const boughtLine = (b: Pick<StaffBooking, "quantity" | "payment">) => (b.payment?.quantity && b.payment.quantity !== b.quantity ? `${b.payment.quantity} bought` : null);

/** Under a booking's ticket: its price, "₹399 before ROAST20" when a coupon took some off, or "Free by ROAST20";
 * "Claimed seat" for a friend's, which its booker's payment paid for. */
export const ticketPrice = ({ pricePaise, couponCode, claimed }: Pick<StaffBooking, "pricePaise" | "couponCode" | "claimed">) =>
  claimed ? "Claimed seat" : pricePaise ? `${inr(pricePaise)}${couponCode ? ` before ${couponCode}` : ""}` : couponCode ? `Free by ${couponCode}` : "Free";
