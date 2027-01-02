import type { PayOrder } from "@orbit/contract";
import { palette } from "@orbit/tokens";
import type { Said } from "../(new)/_book/next";

// Razorpay's checkout, opened on an order the API made: event Book's and a venue slot's (WEB53). The page loads its script
// (CHECKOUT_JS) and acts on what comes back; whether money moved is only ever the API's to say (pay.ts).

export const CHECKOUT_JS = "https://checkout.razorpay.com/v1/checkout.js";
type Rzp = { open(): void };
declare global {
  interface Window {
    Razorpay?: new (o: object) => Rzp;
  }
}

let coming: Promise<boolean> | null = null;
/** Whether checkout is here, fetching its script when it isn't. One at a time, and one that failed is asked for again the next
 * time, which next/script never does. */
export function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return (coming ??= new Promise<boolean>((done) => {
    const el = document.createElement("script");
    const end = () => {
      const here = !!window.Razorpay;
      if (!here) el.remove();
      coming = null;
      done(here);
    };
    el.src = CHECKOUT_JS;
    el.onload = el.onerror = end;
    setTimeout(end, 10_000);
    document.head.append(el);
  }));
}

/** What checkout hands back when it says paid: checked by the API before anything's booked. */
export type Paid = { paymentId: string; signature: string };

/** Opens it. `paid`: checkout says the money went; `closed`: it closed without saying so. The answer is null once it's
 * open, else what to say, and then neither is called. */
export function openCheckout(
  o: PayOrder,
  what: string,
  me: { name: string | null; email: string | null; phone: string | null },
  on: { paid: (p: Paid) => void; closed: () => void },
): Said | null {
  if (!window.Razorpay) return ["Razorpay’s checkout hasn’t loaded", "Check your connection and try again."];
  try {
    new window.Razorpay({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amountPaise,
      currency: "INR",
      name: "Orbit",
      description: what,
      prefill: { name: me.name ?? undefined, email: me.email ?? undefined, contact: me.phone ?? undefined },
      theme: { color: palette.indigo },
      handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => on.paid({ paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
      modal: { ondismiss: on.closed },
    }).open();
    return null;
  } catch {
    return ["Razorpay’s checkout didn’t open", "Try again in a minute."];
  }
}
