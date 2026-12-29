import type { Verified } from "@orbit/contract";
import type { Result } from "../../session";
import type { Paid } from "./checkout";

// The two questions about a payment, for event Book's Server Actions and a venue slot's (WEB53). What a browser sends is
// anyone's to make up, so an id goes into a path only when it's written as Razorpay writes them. What each answer means
// is the page's (book/next.ts; h/[slug]/book/[claim]/slot.ts). `call`: the page's way of asking the API as whoever is
// signed in, null when nobody is.

const ORDER = /^order_[A-Za-z0-9]{1,40}$/;
const PAYMENT = /^pay_[A-Za-z0-9]{1,40}$/;
const SIGNATURE = /^[a-f0-9]{64}$/;

type Call = <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<Result<T> | null>;
type Answer = Result<Verified> | null | "bad"; // "bad": not an order's id, so nothing was asked

/** Where the order stands. */
export async function statusOf(call: Call, orderId: string): Promise<Answer> {
  return ORDER.test(orderId) ? call<Verified>("GET", `/payments/${orderId}`) : "bad";
}

/** Checkout said paid: the API checks the signature and asks Razorpay. Ids not as Razorpay writes them: where the order
 * stands instead. */
export async function verifyPaid(call: Call, orderId: string, p: Paid): Promise<Answer> {
  if (!ORDER.test(orderId)) return "bad";
  if (!PAYMENT.test(p?.paymentId) || !SIGNATURE.test(p?.signature)) return statusOf(call, orderId);
  return call<Verified>("POST", `/payments/${orderId}/verify`, { paymentId: p.paymentId, signature: p.signature });
}
