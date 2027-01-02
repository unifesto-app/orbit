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
/** Whether checkout is here, fetching its script when it isn't. One tag at a time: one that failed goes, and is asked for
 * again the next time, which next/script never does. One that's only slow stays, as it still runs when it comes: past
 * `limit` the answer is no, and the next time it's the same one that's waited for. */
export function loadCheckout(limit = 10_000): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  coming ??= new Promise<boolean>((done) => {
    const el = document.createElement("script");
    const end = () => {
      const here = !!window.Razorpay;
      if (!here) el.remove();
      coming = null;
      done(here);
    };
    el.src = CHECKOUT_JS;
    el.onload = el.onerror = end;
    document.head.append(el);
  });
  let timer: ReturnType<typeof setTimeout>;
  const slow = new Promise<boolean>((done) => void (timer = setTimeout(() => done(!!window.Razorpay), limit)));
  return Promise.race([coming, slow]).finally(() => clearTimeout(timer));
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
