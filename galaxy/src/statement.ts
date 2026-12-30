import { captured, orbitSide, type PaymentDetail } from "@orbit/contract";
import { inr } from "./app/(console)/money/paid.ts";

/** A line of a statement. `n`: the figures after the words. `side`: Orbit's fee beside the price, in the quieter colour. */
export type Line = { what: string; n: string; paise: number; side?: true };
const sum = (rows: Line[]) => rows.reduce((total, r) => total + r.paise, 0);

/** One payment as its page draws it (boards G3 and HQCoupon). Pure.
 * `paid`: the seats at full price, what a coupon took off them (EVENT19: unitPricePaise is the price after it) and the
 * buyer fee when it's on top. `total` is the API's own charge, never our sum; `adds`: the rows come to it. `included`: the
 * buyer fee when it's in the price, said beside the total and never summed.
 * `fees`, on a payment Razorpay took: the buyer fee and the commission as they were frozen (the commission is on the price
 * less a fee that's in it), and what refunds handed back of them; `keeps` is their sum. `razorpay`: its fee, null until
 * it's in, and `after`, what's left after it, which is the HQ app's "Orbit keeps" (orbitSide). */
export function statement(d: Pick<PaymentDetail, "payment" | "refunds">) {
  const p = d.payment;
  const off = p.couponOffPaise ?? 0; // each ticket's
  const price = p.unitPricePaise * p.quantity;
  const times = (each: number) => `${p.quantity} × ${inr(each)}`;
  const share = (bps: number, of: number) => `${bps / 100}% of ${inr(of)}`;
  const rows: Line[] = [
    p.kind === "slot" // its price is the whole booking's, hours and courts in it
      ? { what: "Slot", n: "", paise: price }
      : { what: "Seats,", n: times(p.unitPricePaise + off), paise: price + off * p.quantity },
    ...(p.couponCode ? [{ what: `Coupon ${p.couponCode},`, n: times(off), paise: -off * p.quantity }] : []),
    ...(p.feeIncluded ? [] : [{ what: "Buyer fee,", n: share(p.buyerFeeBps, price), paise: p.buyerFeePaise, side: true as const }]),
  ];
  const paid = { rows, total: p.amountPaise, adds: sum(rows) === p.amountPaise, included: p.feeIncluded ? p.buyerFeePaise : null };
  if (!captured(p)) return { paid, fees: null }; // nothing captured, nothing kept

  const o = orbitSide(d);
  const back = p.buyerFeePaise + p.commissionPaise - o.fee - o.commission;
  const feeRows: Line[] = [
    { what: p.feeIncluded ? "Buyer fee, in the price" : "Buyer fee", n: "", paise: p.buyerFeePaise },
    { what: "Commission,", n: share(p.commissionBps, price - (paid.included ?? 0)), paise: p.commissionPaise },
    ...(back ? [{ what: "Given back with refunds", n: "", paise: -back }] : []),
  ];
  const razorpay = p.razorpayFeePaise == null ? null : { feePaise: p.razorpayFeePaise, taxPaise: p.razorpayTaxPaise, after: o.keeps };
  return { paid, fees: { rows: feeRows, keeps: sum(feeRows), razorpay } };
}
