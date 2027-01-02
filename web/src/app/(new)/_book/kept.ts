import { CODE_MAX, codeOf, MAX_PER_BOOKING, type PayOrder } from "@orbit/contract";
import { isId } from "../../../session.ts";
import { ORDER } from "../../(flow)/pay.ts";
import { paise } from "./next.ts";
import type { On, Turn } from "./paying.ts";

// What this tab keeps of a booking, for its event and whoever is booking, and nowhere else: never in an address. Beside it
// in memory, so where storage is blocked it still lasts until a reload. Only the browser ever writes it.

const memory = new Map<string, string>();
const put = (key: string, value: string | undefined) => {
  if (value) memory.set(key, value);
  else memory.delete(key);
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {}
};
const get = (key: string): string | undefined => {
  const here = memory.get(key);
  if (here) return here;
  try {
    return sessionStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
};

/** Takes out of this tab what somebody else left in it: on a shared computer the next one to sign in has no business with what
 * they were paying for. If they come back, the API still knows of their order, and refuses a second. */
export function sweep(me: string) {
  const theirs = (k: string) => /^orbit\.(order|coupon)\./.test(k) && !k.startsWith(`orbit.order.${me}.`) && !k.startsWith(`orbit.coupon.${me}.`);
  for (const k of [...memory.keys()].filter(theirs)) memory.delete(k);
  try {
    for (const k of Object.keys(sessionStorage).filter(theirs)) sessionStorage.removeItem(k);
  } catch {}
}

// The coupon that's on (EVENT19): after a reload, or back from sign-in, it's in its field again, to be applied.
const coupon = (me: string, eventId: string) => `orbit.coupon.${me}.${eventId}`;
/** Keeps the code that's on, or forgets it when none is. */
export const keepCode = (me: string, eventId: string, code: string | undefined) => put(coupon(me, eventId), code);
export const keptCode = (me: string, eventId: string): string | undefined => get(coupon(me, eventId));

// The order money may be on its way on: a phone often drops the page while its UPI app is open. Kept from the moment
// checkout opens until an answer settles it. What was being paid for is only ever drawn: the API has the order itself.
/** `n` tickets of a type, at an order's own sums. */
export type Bill = { tierId: string; n: number; breakdown: PayOrder["breakdown"] };
/** `was`: it's paid for somewhere else, or earlier, and the page goes on saying so. */
export type Kept = { on: On; bill?: Bill; was?: "paying" | "lastOpen" };
const order = (me: string, eventId: string) => `orbit.order.${me}.${eventId}`;

export const keepOrder = (me: string, eventId: string, kept: Kept | null) => put(order(me, eventId), kept ? JSON.stringify(kept) : undefined);

/** After an answer: an order that's waited on is kept, and one that's settled forgotten. Signed out, or somebody else here,
 * it stays for them. */
export function keepAfter(me: string, eventId: string, r: Turn, bill?: Bill) {
  if ("wait" in r) keepOrder(me, eventId, { on: { orderId: r.orderId, amountPaise: r.amountPaise, paid: r.paid }, bill, was: r.wait === "paying" || r.wait === "lastOpen" ? r.wait : undefined });
  else if ("go" in r || "news" in r || "clear" in r) keepOrder(me, eventId, null);
}

const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
function billOf(b: Partial<Bill> | undefined): Bill | undefined {
  const d = b?.breakdown;
  if (!b || !d || !isId(b.tierId) || !whole(b.n) || b.n < 1 || b.n > MAX_PER_BOOKING || ![d.pricePaise, d.feePaise, d.amountPaise].every(whole)) return;
  const c = d.coupon && whole(d.coupon.offPaise) && whole(d.fullPaise) ? { code: codeOf(String(d.coupon.code)).slice(0, CODE_MAX), offPaise: d.coupon.offPaise, percent: whole(d.coupon.percent) ? d.coupon.percent : null } : undefined;
  return { tierId: b.tierId, n: b.n, breakdown: { pricePaise: d.pricePaise, feePaise: d.feePaise, feeIncluded: d.feeIncluded === true, amountPaise: d.amountPaise, ...(c && { fullPaise: d.fullPaise, coupon: c }) } };
}
/** The order kept, or null for none, or for anything that isn't one. */
export function keptOrder(me: string, eventId: string): Kept | null {
  try {
    const k = JSON.parse(get(order(me, eventId)) ?? "null") as Partial<Kept> | null;
    if (!k?.on || !ORDER.test(k.on.orderId)) return null;
    return { on: { orderId: k.on.orderId, amountPaise: paise(k.on.amountPaise), paid: k.on.paid === true }, bill: billOf(k.bill), was: k.was === "paying" || k.was === "lastOpen" ? k.was : undefined };
  } catch {
    return null;
  }
}
