import type { MySlot, PayOrder } from "@orbit/contract";
import { isId, type Result } from "../../../../../../session.ts";
import { type Refusal, refusal, UNREACHED } from "../../../../../(home)/h/[slug]/venue.ts";
import type { Paid } from "../../../../checkout";
import type { Said } from "../../../../event/[slug]/book/next";
import { statusOf, verifyPaid } from "../../../../pay.ts";
import { canLetGo, canPay, isClear, type Money, moneyOf, stateOf, tried } from "./slot.ts";

// What a hold's page asks the API, and in what order (WEB53): the slot, then its money, then an order. The Server Actions
// (actions.ts) hand in `call`, null when nobody's signed in, so slot.test.ts runs every money case here on Node.

type Call = <T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown) => Promise<Result<T> | null>;

/** Their hold or booking as it stands; null when the API can't be read. Only reads. */
export async function mySlot(call: Call, hostId: string, claim: string): Promise<{ slot: MySlot } | { out: true } | { gone: true } | null> {
  if (!isId(hostId) || !isId(claim)) return { gone: true };
  const r = await call<MySlot>("GET", `/venues/${hostId}/holds/${claim}`);
  if (!r) return { out: true };
  return r.ok ? { slot: r.data } : r.status === 404 ? { gone: true } : null;
}

/** The slot and its money, as one answer. `order`: what Pay opens, only when nothing was taken on it. `no`: why there's
 * none. `tried`: what the last try at paying came to, when nothing was taken. `back`: why money just went back. */
export type Look = { slot: MySlot; money: Money; order?: PayOrder; no?: Refusal; tried?: Said; back?: string };
export type Out = { out: true } | { gone: true } | null;

// The slot once its order has settled: booked, or the money sent back. Not showing it yet (or not read): still confirming.
async function settled(call: Call, hostId: string, claim: string, was: MySlot | null, back?: string): Promise<Look | Out> {
  const r = await mySlot(call, hostId, claim);
  if (r && !("slot" in r)) return r;
  const slot = r?.slot ?? was;
  if (!slot) return null;
  return { slot, money: slot.status === "held" && !slot.paid ? "confirming" : "clear", back };
}
const backOf = (r: Awaited<ReturnType<typeof statusOf>>) => (r && r !== "bad" && r.ok && r.data.status !== "paid" ? (r.data.reason ?? "") : undefined);

/** Where the slot and its money stand and, while it can be paid for, the order Pay opens. Asked once the page is open and
 * again on Pay, never while a page is drawn: it can make an order (the API answers the same open one until the price
 * changes). An order already on it is asked about first, as the API would make another beside one with a UPI request
 * still open. `paid`: the order checkout said was paid, if it did. */
export async function look(call: Call, hostId: string, claim: string, paid?: string | null): Promise<Look | Out> {
  const r = await mySlot(call, hostId, claim);
  if (!r || !("slot" in r)) return r;
  let { slot } = r;
  if (slot.status !== "held") return { slot, money: "clear" };
  const asked = slot.order?.orderId;
  let money: Money = "clear";
  let says: Said | undefined;
  if (asked) {
    const p = await statusOf(call, asked);
    if (!p) return { out: true };
    const m = p === "bad" ? "unknown" : moneyOf(p, paid === asked);
    if (m === "settled") return settled(call, hostId, claim, slot, backOf(p));
    money = m;
    says = (p !== "bad" && tried(p, paid === asked)) || undefined;
  }
  if (!canPay(slot, money)) return { slot, money, tried: says };
  const o = await call<PayOrder>("POST", `/venues/${hostId}/holds/${claim}/pay`);
  if (!o) return { out: true };
  if (!o.ok) {
    if (o.status !== 409 || o.error.error === "hostClosed") return { slot, money, no: refusal(o.status, o.error) };
    // Run out, booked or free since it was read: it's drawn as it is now.
    const now = await mySlot(call, hostId, claim);
    if (!now || !("slot" in now)) return now;
    return canPay(now.slot, money) ? { slot: now.slot, money, no: refusal(o.status, o.error) } : { slot: now.slot, money: now.slot.order?.orderId === asked ? money : "unknown" };
  }
  slot = { ...slot, order: { orderId: o.data.orderId, amountPaise: o.data.amountPaise } };
  if (!o.data.already || o.data.orderId === asked) return { slot, money, order: o.data, tried: says };
  // Another tab's, made since: safe to open only if nothing was taken on it.
  const p = await statusOf(call, o.data.orderId);
  if (!p) return { out: true };
  const m = p === "bad" ? "unknown" : moneyOf(p, paid === o.data.orderId);
  if (m === "settled") return settled(call, hostId, claim, slot, backOf(p));
  return isClear(m) ? { slot, money: m, order: o.data } : { slot, money: m };
}

/** What came of checkout: it said paid (`paid`, checked by the API), or it closed. Signed out after paying is no answer
 * about the money, so that's said, and never sent straight off to sign in. */
export async function paidFor(call: Call, hostId: string, claim: string, orderId: string, paid: Paid | null): Promise<Look | { money: "signedOut" } | Out> {
  if (!isId(hostId) || !isId(claim)) return { gone: true };
  let p = paid ? await verifyPaid(call, orderId, paid) : await statusOf(call, orderId);
  let said = !!paid;
  // A signature that doesn't match says nothing about the money: where the order stands does.
  if (p && p !== "bad" && !p.ok && p.error.error === "badSignature") [p, said] = [await statusOf(call, orderId), false];
  if (!p) return paid ? { money: "signedOut" } : { out: true };
  const m = p === "bad" ? "unknown" : moneyOf(p, said);
  if (m === "settled") return settled(call, hostId, claim, null, backOf(p));
  const r = await mySlot(call, hostId, claim);
  if (!r || !("slot" in r)) return r && "out" in r && paid ? { money: "signedOut" } : r;
  // Settled in the moment between the two
  return { slot: r.slot, money: r.slot.status === "held" ? m : "clear", tried: (p !== "bad" && tried(p, said)) || undefined };
}

/** Lets a live hold go. One that's over already is gone just the same. `stale`: money may be on its way for it, or it's
 * booked, since the page read it, so nothing is let go and the page reads it again. Asked first because the API's DELETE
 * doesn't look at payments: this narrows that gap to milliseconds. */
export async function letGo(call: Call, hostId: string, claim: string): Promise<{ gone: true } | { out: true } | { stale: true } | Refusal> {
  const now = await mySlot(call, hostId, claim);
  if (!now) return UNREACHED;
  if (!("slot" in now)) return now;
  const state = stateOf(now.slot);
  if (state === "lapsed" || state === "letGo") return { gone: true };
  if (state !== "held") return { stale: true };
  let money: Money | "settled" = "clear";
  if (now.slot.order) {
    const p = await statusOf(call, now.slot.order.orderId);
    if (!p) return { out: true };
    money = p === "bad" ? "unknown" : moneyOf(p, false);
  }
  if (money === "settled" || !canLetGo(now.slot, money)) return { stale: true };
  const r = await call<null>("DELETE", `/venues/${hostId}/holds/${claim}`);
  if (!r) return { out: true };
  return r.ok || r.status === 404 ? { gone: true } : refusal(r.status, r.error);
}
