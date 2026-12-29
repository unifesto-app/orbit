"use server";

import { type Answer, EventSlug, type FreeByCoupon, type Me, type MyTickets, type PayOrder, type PublicEvent, type Ticket, type Verified } from "@orbit/contract";
import { ask, isOut } from "../../../../../account";
import { API_URL } from "../../../../api";
import { now } from "../../../../(home)/event/[slug]/event";
import { type Result } from "../../../../../session";
import { statusOf, verifyPaid } from "../../../pay";
import type { Tier } from "./book";
import { type Asked, seatsOf } from "./names";
import { afterClosed, afterPaid, because, checkAfter, checkFirst, codeAfterBook, CONFIRMING, dropsCode, firstNext, have, type Next, type Opened, paise, pickOf, refusal, reopen, replacing, SIGNED_OUT, type Step, UNREACHED, waitingOn } from "./next";
import { bookOf, heldOf } from "./tiers";

// Booking an event on the web (heyorbit.in redesign, 7 Dec 2026: the Book artboard; P10.7): the app's booking API, as
// whoever is signed in. proxy.ts renews the session for this page's posts. What a browser sends is anyone's to make up,
// so every id is checked before it goes into a path, and the API checks the rest (seats, prices, who owns the order).
// The two payment checks are a venue slot's too ((flow)/pay.ts); what each answer means is next.ts.

const BAD: Next = { say: "Something went wrong. Reload the page and try again." };
// Signed out, or a session the API no longer takes: null.
async function asked<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T> | null> {
  const r = await ask<T>(method, path, body);
  return r && !isOut(r) ? r : null;
}

// Whether whoever is signed in is still who the page was drawn for (`me`): another tab, or a page the browser kept, can
// have someone else's order on it. Null when they are. Asked before an order, a booking, and before Pay opens checkout.
export async function other(me: string): Promise<Next | null> {
  const r = await asked<Me>("GET", "/me");
  if (!r) return { out: true };
  if (!r.ok) return { say: UNREACHED };
  return r.data.id === me ? null : { other: true };
}

// Continue on a paid pick: the order, made on the host's fee plan, so Review shows the fee and total before Pay.
// `names`: a fest group's (names.ts), only when the event asks; changed after Back, the API puts them on the same order. `teamName`: a hackathon team's (APP23), and
// `answers`: to the host's questions, [] too, only when the event has any (EVENT18), the same way. An
// order already open (another tab, or before a reload) opens only if nothing has been taken on it. `coupon` (EVENT19): a
// code just typed (`trying`) that's refused says why, and Review keeps the order it has; one that was on already and no
// longer fits is left out, so the answer is the order at full price, and why. One that makes the tickets free is no order.
// `opened`: the last order money may be on its way on (next.ts): replaced only if nothing is being paid on it.
export async function order(me: string, ...a: Parameters<typeof price>): Promise<Next> {
  return (await other(me)) ?? price(...a);
}

async function price(eventId: string, ticketTypeId: string, quantity: number, names?: string[], teamName?: string, answers?: Answer[], coupon?: string, trying = false, opened?: Opened): Promise<Next> {
  const seats = seatsOf(eventId, ticketTypeId, quantity, names, teamName, answers, coupon);
  if (!seats) return BAD;
  let clear = false; // `opened` read, with nothing taken on it
  if (checkFirst(opened, pickOf(ticketTypeId, quantity, coupon))) {
    const was = await statusOf(asked, opened.orderId);
    if (was === "bad") return BAD;
    const stays = firstNext(opened, was);
    if (stays && stays !== "ask") return waitingOn(opened, await ticket(stays));
    clear = !stays;
  }
  const r = await asked<PayOrder | FreeByCoupon>("POST", `/events/${eventId}/pay`, seats);
  if (!r?.ok) {
    const no = await refused(r, eventId, ticketTypeId);
    return "code" in no && dropsCode(no, coupon, trying) ? because(no.code, await price(eventId, ticketTypeId, quantity, names, teamName, answers, undefined, false, clear ? undefined : opened)) : no;
  }
  if (checkAfter(opened, clear, r.data)) {
    const was = await statusOf(asked, opened.orderId);
    if (was === "bad") return BAD;
    const stays = replacing(was, paise(opened.amountPaise));
    const s = stays && waitingOn(opened, await ticket(stays));
    if (s) return "say" in s ? { ...s, back: true } : s; // off Review: the order there was just replaced
  }
  if ("free" in r.data || !r.data.already) return { order: r.data };
  return waitingOn(r.data, await ticket(reopen(r.data, await asked<Verified>("GET", `/payments/${r.data.orderId}`), trying)));
}

// Register: a free ticket, booked at once. With the `coupon` that made it free (EVENT19); if it can't any more, the
// booking's order, still on that code when it only takes less off now, and why.
export async function register(me: string, eventId: string, ticketTypeId: string, quantity: number, names?: string[], teamName?: string, answers?: Answer[], coupon?: string): Promise<Next> {
  const seats = seatsOf(eventId, ticketTypeId, quantity, names, teamName, answers, coupon);
  if (!seats) return BAD;
  const no = await other(me);
  if (no) return no;
  const r = await asked<Ticket>("POST", `/events/${eventId}/book`, seats);
  if (!r?.ok) {
    const no = await refused(r, eventId, ticketTypeId);
    const then = codeAfterBook(r?.error.error ?? "", coupon);
    return "code" in no && then.ask ? because(no.code, await price(eventId, ticketTypeId, quantity, names, teamName, answers, then.code)) : no;
  }
  return r.data.link ? { link: r.data.link } : BAD;
}

// Razorpay's checkout said paid: the API checks the signature and asks Razorpay before it gives a ticket. Ids not as
// Razorpay writes them: where the order stands instead.
export async function verify(orderId: string, paymentId: string, signature: string, amountPaise?: number): Promise<Next> {
  const r = await verifyPaid(asked, orderId, { paymentId, signature });
  return r === "bad" ? BAD : ticket(afterPaid(r, paise(amountPaise)));
}

// Where the order stands: after checkout closed without saying paid (`closed`), or on Check again while confirming.
export async function check(orderId: string, closed: boolean, amountPaise?: number): Promise<Next> {
  const r = await statusOf(asked, orderId);
  return r === "bad" ? BAD : ticket(closed ? afterClosed(r, paise(amountPaise)) : afterPaid(r, paise(amountPaise)));
}

// The ticket types as they stand now, read again when an order ends with nothing booked (W30), so one that sold out
// says so, and every type is off once nothing can be booked. Only the types: Book stays, with its line about the money,
// whatever the read finds. Null when the event can't be read, and Book keeps the types it has. The person's tickets are
// read beside it, so a type they hold stays "Already yours" (W31); if those can't be read, the plain types. The host's
// questions come with them, as they may have changed too (EVENT18).
export async function fresh(slug: string): Promise<{ tiers: Tier[]; questions: Asked[] } | null> {
  if (!EventSlug.safeParse(slug).success) return null;
  const [res, mine] = await Promise.all([
    fetch(`${API_URL}/public/events/${slug}`, { signal: AbortSignal.timeout(3000) }).catch(() => null),
    // ponytail: the same 3 s as the event read, so a slow tickets read never holds Book's next action behind it
    Promise.race([asked<MyTickets>("GET", "/me/tickets").catch(() => null), new Promise<null>((r) => setTimeout(r, 3000, null))]),
  ]);
  const e: PublicEvent | null = res?.ok ? await res.json().catch(() => null) : null;
  return e?.tiers ? { tiers: bookOf(e, now(), mine?.ok ? heldOf(mine.data, e.id) : {}).tiers, questions: e.questions ?? [] } : null;
}

// A paid booking: its link, from the payer's own tickets.
async function ticket(s: Step): Promise<Next> {
  if (!("ticket" in s)) return s;
  const t = await asked<Ticket>("GET", `/me/tickets/${s.ticket}`);
  if (!t?.ok) return { wait: t ? CONFIRMING : SIGNED_OUT };
  return t.data.link ? { link: t.data.link } : { say: "That ticket has been cancelled.", restart: true, done: true };
}

// Not booked: signed out, or the API's own line. Already holding this ticket type (W31, BookHave): which, and its link
// too, so they can open it; that order is done, so Book reads the types again and marks it. Every other line is next.ts's.
async function refused(r: Result<unknown> | null, eventId: string, ticketTypeId: string): Promise<Next> {
  if (!r) return { out: true };
  if (r.ok) return BAD;
  if (r.error.error !== "booked") return refusal(r.status, r.error);
  const mine = await asked<MyTickets>("GET", "/me/tickets");
  const held = mine?.ok ? mine.data.upcoming.find((t) => t.event.id === eventId && t.ticketType.id === ticketTypeId && t.link) : undefined;
  return { say: held ? have(held.ticketType.name) : r.error.message, link: held?.link ?? undefined, restart: true };
}
