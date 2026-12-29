import type { MySlot, PayOrder } from "@orbit/contract";
import { isId, type Result } from "../../../../../../session.ts";
import { type Refusal, refusal, UNREACHED } from "../../../../../(home)/h/[slug]/venue.ts";
import type { Paid } from "../../../../checkout";
import type { Said } from "../../../../event/[slug]/book/next";
import { statusOf, verifyPaid } from "../../../../pay.ts";
import { BACK_CHANGED, canLetGo, canPay, isClear, type Money, moneyOf, notCancelled, stateOf, tried } from "./slot.ts";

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

/** The order a page opened checkout on, until the API says nothing was taken on it. `paid`: checkout said the money went. */
export type Mine = { orderId: string; paid: boolean };
/** The slot and its money, as one answer. `order`: what Pay opens, only when nothing was taken on any it knows of. `no`:
 * why there's none. `on`: the order that isn't clear. `tried`: what the last try at paying came to, when nothing was
 * taken. `back`: why money went back. `said` false: checkout said paid, but its signature didn't match.
 * `cancelled`: the API took a cancel of theirs (WEB54). */
export type Look = { slot: MySlot; money: Money; order?: PayOrder; no?: Refusal; on?: string; tried?: Said; back?: string; said?: boolean; cancelled?: boolean };
export type Out = { out: true } | { gone: true } | null;
type Asked = Awaited<ReturnType<typeof statusOf>>;

const backOf = (p: Asked) => (p && p !== "bad" && p.ok && (p.data.status === "refundPending" || p.data.status === "refunded") ? (p.data.reason ?? "") : undefined);

/** Where the slot and its money stand and, while it can be paid for, the order Pay opens. Asked once the page is open,
 * after checkout and again on Pay, never while a page is drawn: it can make an order (the API answers the same open one
 * until the price changes, or it fails). Every order the page knows of is asked about first, the newest on the hold and
 * `mine`: the price changing in another tab puts a new one beside an order this page's money may still be on, and the
 * API would make another beside one with a UPI request open. */
export async function look(call: Call, hostId: string, claim: string, mine?: Mine | null): Promise<Look | Out> {
  const r = await mySlot(call, hostId, claim);
  if (!r || !("slot" in r)) return r;
  const { slot } = r;
  // Booked, or over: only whether this page's payment was a second one, which goes back. Still on its way, it's asked about
  // again next time.
  if (slot.status !== "held") {
    const p = mine ? await statusOf(call, mine.orderId) : "bad";
    const m = !p ? "unknown" : p === "bad" ? "clear" : moneyOf(p, !!mine?.paid);
    return { slot, money: "clear", back: backOf(p), on: m === "settled" || isClear(m) ? undefined : mine!.orderId };
  }

  let money: Money = "clear";
  let says: Said | undefined;
  // Whether nothing was taken on this order; what to answer when that isn't so.
  const ask = async (orderId: string): Promise<Look | Out | "clear"> => {
    const p = await statusOf(call, orderId);
    if (!p) return { out: true };
    const paid = !!mine?.paid && mine.orderId === orderId;
    const m = p === "bad" ? "unknown" : moneyOf(p, paid);
    if (m === "settled") {
      // Booked, or sent back: the slot says which. Not showing it yet, or not read: still confirming.
      const now = await mySlot(call, hostId, claim);
      if (now && !("slot" in now)) return now;
      const s = now?.slot ?? slot;
      return s.status === "held" && !s.paid ? { slot: s, money: "confirming", on: orderId } : { slot: s, money: "clear", back: backOf(p) };
    }
    if (!isClear(m)) return { slot, money: m, on: orderId };
    if (m === "failed") money = m;
    says ??= (p !== "bad" && tried(p, paid)) || undefined;
    return "clear";
  };
  const known = new Set([mine?.orderId, slot.order?.orderId].filter((id) => id !== undefined));
  for (const id of known) {
    const a = await ask(id);
    if (a !== "clear") return a;
  }
  if (!canPay(slot, money)) return { slot, money, tried: says };

  const o = await call<PayOrder>("POST", `/venues/${hostId}/holds/${claim}/pay`);
  if (!o) return { out: true };
  if (!o.ok) {
    if (o.status !== 409 || o.error.error === "hostClosed") return { slot, money, no: refusal(o.status, o.error), tried: says };
    // Run out, booked or free since it was read: it's drawn as it is now.
    const now = await mySlot(call, hostId, claim);
    if (!now || !("slot" in now)) return now;
    const newer = now.slot.order?.orderId;
    if (newer && !known.has(newer)) return { slot: now.slot, money: "unknown", on: newer }; // another tab's: asked about next
    return canPay(now.slot, money) ? { slot: now.slot, money, no: refusal(o.status, o.error) } : { slot: now.slot, money };
  }
  // Another tab's, made since: safe to open only if nothing was taken on it.
  if (o.data.already && !known.has(o.data.orderId)) {
    const a = await ask(o.data.orderId);
    if (a !== "clear") return a;
  }
  return { slot: { ...slot, order: { orderId: o.data.orderId, amountPaise: o.data.amountPaise } }, money, order: o.data, tried: says };
}

/** No slot to show with it: signed out after paying, or the hold can't be read and checkout's word didn't check out. */
export type Unread = { money: "signedOut" | "unknown"; on: string; said: boolean };

/** What came of checkout on an order: it said paid (`paid`, whose signature the API checks), or it closed. Then where it
 * all stands. Signed out after paying is no answer about the money, so that's said, and never sent straight off to sign
 * in. */
export async function paidFor(call: Call, hostId: string, claim: string, orderId: string, paid: Paid | null): Promise<Look | Unread | Out> {
  if (!isId(hostId) || !isId(claim)) return { gone: true };
  let said = false;
  if (paid) {
    const p = await verifyPaid(call, orderId, paid);
    if (!p) return { money: "signedOut", on: orderId, said: true };
    // A signature that doesn't match says nothing about the money: where the order stands does.
    said = p === "bad" || p.ok || p.error.error !== "badSignature";
  }
  const r = await look(call, hostId, claim, { orderId, paid: said });
  if (!paid) return r;
  if (!r) return said ? null : { money: "unknown", on: orderId, said };
  return "out" in r ? { money: "signedOut", on: orderId, said } : "slot" in r ? { ...r, said } : r;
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

/** Cancels a booked slot (WEB54), then where it stands: that is what's drawn, never the cancel's own answer, which can be
 * lost, or come second to another tab's. Read first too, so nothing is sent for one that's over already, or when what
 * comes back isn't what they agreed to (`backPaise`). `no`: why it's still booked. Past the cut-off it's sent all the
 * same: the API's refusal says when that was. */
export async function cancel(call: Call, hostId: string, claim: string, mine: Mine | null, backPaise: number): Promise<Look | Refusal | Out> {
  const was = await mySlot(call, hostId, claim);
  if (!was || !("slot" in was)) return was;
  const { slot } = was;
  const booked = stateOf(slot) === "booked";
  const changed = booked && slot.cancelUntil !== null && (slot.paid?.backPaise ?? 0) !== backPaise;
  const r = booked && !changed ? await call<{ refundPaise: number }>("POST", `/venues/${hostId}/holds/${claim}/cancel`) : undefined;
  if (r === null) return { out: true };
  const now = await look(call, hostId, claim, mine);
  if (now && !("slot" in now)) return now;
  if (r?.ok) {
    if (now) return { ...now, cancelled: true };
    // Done, but it can't be read: as the API's cancel leaves it. `on` keeps a payment still being followed.
    const paid = slot.paid && { ...slot.paid, backPaise: 0, askedBackPaise: slot.paid.askedBackPaise + r.data.refundPaise };
    return { slot: { ...slot, status: paid ? "refunded" : "released", qr: null, code: null, cancelUntil: null, paid }, money: "clear", on: mine?.orderId, cancelled: true };
  }
  const no = r ? notCancelled(r.status, r.error) : changed ? BACK_CHANGED : undefined;
  if (!now) return no ?? null;
  const state = stateOf(now.slot);
  return state === "booked" || state === "in" ? { ...now, no } : now;
}
