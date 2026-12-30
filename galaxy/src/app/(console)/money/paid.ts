import type { StaffBooking } from "@orbit/contract";

// Paise as staff read them: "₹1,236", "₹0" (never "Free": these are amounts, not prices).
export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);

/** "₹31.92", "− ₹159.60"; -0 (nothing taken off) is "₹0". `paisa`: "₹598.00", when others in its column have paise. */
export const signed = (paise: number, paisa = false) => {
  const s = paisa && paise % 100 === 0 ? `${inr(Math.abs(paise))}.00` : inr(Math.abs(paise));
  return paise < 0 ? `−\u00a0${s}` : s;
};

/** Under a booking's payment: "3 bought", once friends claimed some of them. */
export const boughtLine = (b: Pick<StaffBooking, "quantity" | "payment">) => (b.payment?.quantity && b.payment.quantity !== b.quantity ? `${b.payment.quantity} bought` : null);

/** Under a booking's ticket: its price, "₹399 before ROAST20" when a coupon took some off, or "Free by ROAST20";
 * "Claimed seat" for a friend's, which its booker's payment paid for. */
export const ticketPrice = ({ pricePaise, couponCode, claimed }: Pick<StaffBooking, "pricePaise" | "couponCode" | "claimed">) =>
  claimed ? "Claimed seat" : pricePaise ? `${inr(pricePaise)}${couponCode ? ` before ${couponCode}` : ""}` : couponCode ? `Free by ${couponCode}` : "Free";
