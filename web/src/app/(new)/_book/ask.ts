import type { Answer, FreeByCoupon, Me, MyTickets, PayOrder, Ticket, Verified } from "@orbit/contract";
import type { Result } from "../../../session.ts";
import type { Paid } from "../../(flow)/checkout.ts";
import { statusOf, ticketOf, verifyPaid } from "../../(flow)/pay.ts";
import { seatsOf } from "./names.ts";
import { because, checkAfter, checkFirst, codeAfterBook, dropsCode, firstNext, type Opened, paise, pickOf, reopen, replacing } from "./next.ts";
import { BAD, linked, type On, refused, standing, type Turn, type Wait } from "./paying.ts";

// What the Book page asks the API, and in what order. The Server Actions (actions.ts) hand in `call`, null when nobody's
// signed in, so booking.test.ts runs every case here on Node. An order is made only by a tap: Pay, Apply, or a code that no
// longer makes it free. What a browser sends is anyone's to make up, so every id is checked before it goes into a path, and
// the API checks the rest (seats, prices, who owns the order).

type Call = <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<Result<T> | null>;
/** What's being booked. `names`, `teamName` and `answers`: only on an event that asks. */
export type Want = { eventId: string; ticketTypeId: string; quantity: number; names?: string[]; teamName?: string; answers?: Answer[]; coupon?: string };
/** `trying`: the code was just typed. `opened`: the last order money may be on its way on, asked about before it's replaced. */
type How = { trying?: boolean; opened?: Opened };

const seats = (w: Want) => seatsOf(w?.eventId, w?.ticketTypeId, w?.quantity, w?.names, w?.teamName, w?.answers, w?.coupon);

/** Null while whoever is signed in is still who the page was drawn for (`me`): another tab, or a page the browser kept, can
 * have someone else's order on it. */
export async function still(call: Call, me: string): Promise<Turn | null> {
  const r = await call<Me>("GET", "/me");
  if (!r) return { out: true };
  if (!r.ok) return { news: { at: "offline" } };
  return r.data.id === me ? null : { other: true };
}

/** The order Pay opens, or what a code makes of it. */
export async function order(call: Call, me: string, w: Want, how: How = {}): Promise<Turn> {
  return (await still(call, me)) ?? price(call, w, how);
}

async function price(call: Call, w: Want, { trying = false, opened }: How): Promise<Turn> {
  const body = seats(w);
  if (!body) return BAD;
  let clear = false; // `opened` read, with nothing taken on it
  if (checkFirst(opened, pickOf(w.ticketTypeId, w.quantity, w.coupon))) {
    const was = await statusOf(call, opened.orderId);
    if (was === "bad") return BAD;
    const stays = firstNext(opened, was);
    if (stays && stays !== "ask") return last(call, was, opened);
    clear = !stays;
  }
  const r = await call<PayOrder | FreeByCoupon>("POST", `/events/${w.eventId}/pay`, body);
  if (!r) return { out: true };
  if (!r.ok) {
    const no = await refusedBy(call, r, w);
    // One that was on already and no longer fits is left out: the order at full price, and why
    return "code" in no && dropsCode(no, w.coupon, trying) ? because(no.code, await price(call, { ...w, coupon: undefined }, { opened: clear ? undefined : opened })) : no;
  }
  const o = r.data;
  if (checkAfter(opened, clear, o)) {
    const was = await statusOf(call, opened.orderId);
    if (was === "bad") return BAD;
    if (replacing(was)) return last(call, was, opened);
  }
  if ("free" in o || !o.already) return { order: o };
  // Open already: another tab's, or this page's before its answer was lost. Only one with nothing taken on it opens.
  const was = await statusOf(call, o.orderId);
  if (was === "bad") return BAD;
  if ("order" in reopen(o, was, trying)) return { order: o };
  const on = { orderId: o.orderId, amountPaise: o.amountPaise, paid: false };
  if (was && !was.ok && trying) return { news: { at: "offline" }, opened: o.orderId };
  if (was && (!was.ok || was.data.status === "pending")) return { wait: "paying", ...on, of: o };
  const t = await settle(call, was, on);
  return "wait" in t ? { ...t, of: o } : t;
}

/** The order before this one, which something may still be taken on. */
async function last(call: Call, was: Result<Verified> | null, opened: Opened): Promise<Turn> {
  if (was && !was.ok) return { news: { at: "offline" } };
  return settle(call, was, { orderId: opened.orderId, amountPaise: paise(opened.amountPaise), paid: false }, "lastOpen");
}

/** A free ticket, booked at once. With the `coupon` that made it free; if it can't any more, the booking's order, still on
 * that code when it only takes less off now, and why. */
export async function register(call: Call, me: string, w: Want): Promise<Turn> {
  const body = seats(w);
  if (!body) return BAD;
  const no = await still(call, me);
  if (no) return no;
  const r = await call<Ticket>("POST", `/events/${w.eventId}/book`, body);
  if (!r) return { out: true };
  if (r.ok) return r.data.link ? { go: r.data.link, qr: r.data.qr } : BAD;
  const why = await refusedBy(call, r, w);
  const then = codeAfterBook(r.error.error, w.coupon);
  return "code" in why && then.ask ? because(why.code, await price(call, { ...w, coupon: then.code }, {})) : why;
}

/** Checkout said paid (`paid`), it closed, or a wait is checked: where the order stands, for whoever paid it (`me`). Not
 * knowing who's here is as not reading it: still a wait. */
export async function check(call: Call, me: string, sent: On, how: { paid?: Paid; was?: Wait } = {}): Promise<Turn> {
  const on: On = { orderId: sent.orderId, amountPaise: paise(sent.amountPaise), paid: sent.paid === true };
  const who = await call<Me>("GET", "/me");
  if (!who?.ok) return settle(call, who as Result<never> | null, on, how.was);
  if (who.data.id !== me) return { other: true };
  const r = how.paid ? await verifyPaid(call, on.orderId, how.paid) : await statusOf(call, on.orderId);
  return r === "bad" ? BAD : settle(call, r, on, how.was);
}

async function settle(call: Call, r: Result<Verified> | null, on: On, was?: Wait): Promise<Turn> {
  const s = standing(r, on, was);
  if (!("ticket" in s)) return s;
  let qr: string | null = null; // for the page's last move
  const t = linked(await ticketOf(async <T>(...a: Parameters<Call>) => {
    const x = await call<T>(...a);
    if (x?.ok) qr = (x.data as Ticket).qr;
    return x;
  }, s), on);
  return "go" in t ? { ...t, qr } : t;
}

// Already theirs: the page is read again, and says which and opens it.
async function refusedBy(call: Call, r: Result<unknown> & { ok: false }, w: Want): Promise<Turn> {
  if (r.error.error !== "booked") return refused(r.status, r.error);
  const mine = await call<MyTickets>("GET", "/me/tickets");
  const here = mine?.ok && mine.data.upcoming.some((t) => t.event.id === w.eventId && t.status === "confirmed" && t.link);
  return { news: here ? { at: "booked" } : { at: "said", message: r.error.message }, reread: true };
}
