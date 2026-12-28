"use server";

import { type Answer, EventSlug, type MyTickets, type PayOrder, type PublicEvent, type Ticket, type Verified } from "@orbit/contract";
import { ask, isOut } from "../../../../../account";
import { API_URL } from "../../../../api";
import { now } from "../../../../(home)/event/[slug]/event";
import { type Result } from "../../../../../session";
import type { Tier } from "./book";
import { type Asked, seatsOf } from "./names";
import { afterClosed, afterPaid, CONFIRMING, have, type Next, paise, reopen, SIGNED_OUT, type Step } from "./next";
import { bookOf, heldOf } from "./tiers";

// Booking an event on the web (heyorbit.in redesign, 7 Dec 2026: the Book artboard; P10.7): the app's booking API, as
// whoever is signed in. proxy.ts renews the session for this page's posts. What a browser sends is anyone's to make up,
// so every id is checked before it goes into a path, and the API checks the rest (seats, prices, who owns the order).
// What each answer means is next.ts.

const ORDER = /^order_[A-Za-z0-9]{1,40}$/;
const PAYMENT = /^pay_[A-Za-z0-9]{1,40}$/;
const SIGNATURE = /^[a-f0-9]{64}$/;
const BAD: Next = { say: "Something went wrong. Reload the page and try again." };
// Signed out, or a session the API no longer takes: null.
async function asked<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T> | null> {
  const r = await ask<T>(method, path, body);
  return r && !isOut(r) ? r : null;
}

// Continue on a paid pick: the order, made on the host's fee plan, so Review shows the fee and total before Pay.
// `names`: a fest group's (names.ts), only when the event asks; changed after Back, the API puts them on the same order. `teamName`: a hackathon team's (APP23), and
// `answers`: to the host's questions, [] too, only when the event has any (EVENT18), the same way. An
// order already open (another tab, or before a reload) opens only if nothing has been taken on it.
export async function order(eventId: string, ticketTypeId: string, quantity: number, names?: string[], teamName?: string, answers?: Answer[]): Promise<Next> {
  const seats = seatsOf(eventId, ticketTypeId, quantity, names, teamName, answers);
  if (!seats) return BAD;
  const r = await asked<PayOrder>("POST", `/events/${eventId}/pay`, seats);
  if (!r?.ok) return refused(r, eventId, ticketTypeId);
  if (!r.data.already) return { order: r.data };
  const s = await ticket(reopen(r.data, await asked<Verified>("GET", `/payments/${r.data.orderId}`)));
  return "wait" in s ? { ...s, orderId: r.data.orderId, amountPaise: r.data.amountPaise } : s; // Check again needs the order, which Book never held
}

// Register: a free ticket, booked at once.
export async function register(eventId: string, ticketTypeId: string, quantity: number, names?: string[], teamName?: string, answers?: Answer[]): Promise<Next> {
  const seats = seatsOf(eventId, ticketTypeId, quantity, names, teamName, answers);
  if (!seats) return BAD;
  const r = await asked<Ticket>("POST", `/events/${eventId}/book`, seats);
  if (!r?.ok) return refused(r, eventId, ticketTypeId);
  return r.data.link ? { link: r.data.link } : BAD;
}

// Razorpay's checkout said paid: the API checks the signature and asks Razorpay before it gives a ticket. Ids not as
// Razorpay writes them: where the order stands instead.
export async function verify(orderId: string, paymentId: string, signature: string, amountPaise?: number): Promise<Next> {
  if (!ORDER.test(orderId)) return BAD;
  if (!PAYMENT.test(paymentId) || !SIGNATURE.test(signature)) return check(orderId, false, amountPaise);
  return ticket(afterPaid(await asked<Verified>("POST", `/payments/${orderId}/verify`, { paymentId, signature }), paise(amountPaise)));
}

// Where the order stands: after checkout closed without saying paid (`closed`), or on Check again while confirming.
export async function check(orderId: string, closed: boolean, amountPaise?: number): Promise<Next> {
  if (!ORDER.test(orderId)) return BAD;
  const r = await asked<Verified>("GET", `/payments/${orderId}`);
  return ticket(closed ? afterClosed(r, paise(amountPaise)) : afterPaid(r, paise(amountPaise)));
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
  return t.data.link ? { link: t.data.link } : { say: "That ticket has been cancelled.", restart: true };
}

// Not booked: signed out, or the API's own line. Already holding this ticket type (W31, BookHave): which, and its link
// too, so they can open it; that order is done, so Book reads the types again and marks it. A name it won't take is
// changed where it's typed.
async function refused(r: Result<unknown> | null, eventId: string, ticketTypeId: string): Promise<Next> {
  if (!r) return { out: true };
  if (r.ok) return BAD;
  if (["teamTaken", "notAllowed"].includes(r.error.error)) return { say: r.error.message, back: true };
  // The host changed their questions: they're read again, and what still answers them is kept (EVENT18).
  if (r.error.error === "answers") return { say: r.error.message, back: true, reread: true };
  // Fewer left, or another team size, than the page shows: the types are read again.
  if (["fewLeft", "teamSize"].includes(r.error.error)) return { say: r.error.message, restart: true };
  if (r.error.error !== "booked") return { say: r.error.message };
  const mine = await asked<MyTickets>("GET", "/me/tickets");
  const held = mine?.ok ? mine.data.upcoming.find((t) => t.event.id === eventId && t.ticketType.id === ticketTypeId && t.link) : undefined;
  return { say: held ? have(held.ticketType.name) : r.error.message, link: held?.link ?? undefined, restart: true };
}
