// Where one payment's money goes, for HQ web's payment page and the HQ app's, so the two never disagree. Pure.
import type { PaymentDetail, PaymentRow, RefundRow } from "./money.ts";

// n / d rounded half up, for whole non-negative paise: the API's own (api/src/payments/galaxy.ts).
const halfUp = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));

/** What came back on this sale, as the API's refundsOf: every refund of this payment's own Razorpay payment, whatever
 * its status (a refund of a second payment on the same order is that money's, not this sale's), in all (`n`) and by
 * where it stands; `cancel` when one was the buyer's own cancel (kind "request"). */
export function backOf(d: Pick<PaymentDetail, "payment" | "refunds">) {
  const own = d.refunds.filter((r) => d.payment.razorpayPaymentId != null && r.razorpayPaymentId === d.payment.razorpayPaymentId);
  const sum = (keep: (r: RefundRow) => boolean) => own.filter(keep).reduce((total, r) => total + r.amountPaise, 0);
  return {
    n: sum(() => true),
    processed: sum((r) => r.status === "processed"),
    going: sum((r) => r.status === "requested" || r.status === "sent"),
    failed: sum((r) => r.status === "failed"),
    cancel: own.some((r) => r.kind === "request"),
  };
}

/** The host's side of a sale, the API's saleMoney exactly: the price less the commission and any included fee (both
 * handed back in proportion to the price refunded), less the price refunded. A refund counts against the price first.
 * One change: a free sale (price 0) gives 0 where the API's halfUp would divide by 0. */
export function saleMoney(p: Pick<PaymentRow, "unitPricePaise" | "quantity" | "commissionPaise" | "buyerFeePaise" | "feeIncluded">, r: { n: number; cancel: boolean }) {
  const price = p.unitPricePaise * p.quantity;
  const undone = r.cancel ? price : Math.min(r.n, price);
  const commission = price ? p.commissionPaise - halfUp(p.commissionPaise * undone, price) : 0;
  const included = p.feeIncluded && price ? p.buyerFeePaise - halfUp(p.buyerFeePaise * undone, price) : 0;
  return { price, undone, commission, included, earnings: price - commission - included - undone };
}

/** Razorpay took the money: paid, or (some of) it on its way back. Created, failed and expired captured nothing. */
export const captured = (p: Pick<PaymentRow, "status">) => p.status === "paid" || p.status === "refundPending" || p.status === "refunded";

/** Orbit's side of a payment Razorpay took. `fee` and `commission`: what it still holds of each once refunds handed some
 * back (a refund past the price hands back fee on top). `razorpay`: Razorpay's fee, its GST in it, 0 until it's reported.
 * `keeps`: the two less that. `note`: what `keeps` says of Razorpay's fee. */
export function orbitSide(d: Pick<PaymentDetail, "payment" | "refunds">) {
  const p = d.payment;
  const back = backOf(d);
  const host = saleMoney(p, back);
  const fee = p.amountPaise - host.price - (back.n - host.undone) + host.included; // the fee on top, 0 when it's in the price
  const razorpay = p.razorpayFeePaise ?? 0;
  const note = p.razorpayFeePaise == null ? "Razorpay’s fee not in yet" : razorpay ? "After Razorpay’s fee" : undefined;
  return { back, host, fee, commission: host.commission, razorpay, keeps: fee + host.commission - razorpay, note };
}
