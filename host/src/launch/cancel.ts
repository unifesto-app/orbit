// An event's page and its Cancel sheet (EVENT5, plan NB31; boards Event, EventMore, CancelFee, CancelFeeKept,
// CancelFeeDone in docs/context/artifacts/event-partner-canvas, approved 23 Dec 2026), the parts that are rules, not
// drawing. Pure, so node:test runs it (cancel.test.ts).
// ponytail: the Cancel sheet's "Your earnings from it" group (CancelFeeKept: earned, ticket prices back, the buyer fee
// from earnings, Orbit keeps its commission) waits on API2: no response sends what a cancel charges the host yet, and the
// app never works it out. Only the buyers' group shows, from GET /events/:id/stats's `paid`.
import { type EventStats, eventStatus, indiaWhen, type RefundAsk, type TeamEvent, type TicketType } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

/** Paise as the sheet writes rupees: ₹38,114, or ₹38,114.50 with paise. */
export function inr(paise: number): string {
  const p = Math.round(Math.abs(paise));
  const rest = p % 100;
  return `${paise < 0 ? '−' : ''}₹${whole((p - rest) / 100)}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

export type Line = { label: string; note: string; amount: string };
export type Group = { rows: Line[]; total: Line; sumPaise: number };

/** Buyers get back: the ticket prices and the buyer fee they paid on top, every ticket in full. The total is the rows
 * added up, so the statement always adds up. */
export function buyersGroup(p: EventStats['paid']): Group {
  const sumPaise = p.pricesPaise + p.buyerFeesPaise;
  return {
    rows: [
      { label: 'Ticket prices', note: `${p.tickets} ${p.tickets === 1 ? 'ticket' : 'tickets'}`, amount: inr(p.pricesPaise) },
      { label: 'Buyer fee', note: 'Paid on top', amount: inr(p.buyerFeesPaise) },
    ],
    total: { label: 'Buyers get back', note: 'Every ticket in full', amount: inr(sumPaise) },
    sumPaise,
  };
}

/** Once cancelled (CancelFeeDone): the tickets gone, and what goes back to buyers. */
export function doneGroup(p: EventStats['paid']): Group {
  const sumPaise = p.pricesPaise + p.buyerFeesPaise;
  return {
    rows: [{ label: 'Tickets cancelled', note: 'Every holder told, with your reason', amount: String(p.tickets) }],
    total: { label: 'Going back to buyers', note: 'Prices and the fee', amount: inr(sumPaise) },
    sumPaise,
  };
}

/** Cancel goes only with a reason: every ticket holder reads it. */
export const canSend = (why: string) => why.trim().length > 0;

/** The Cancel button: what it refunds, then "Tap again to cancel" once armed. */
export const cancelLabel = (armed: boolean, backPaise: number) => (armed ? 'Tap again to cancel' : `Cancel and refund ${inr(backPaise)}`);

/** Cancel event in the menu: an Admin's only, on a published event that hasn't ended (as the API's stageOf). */
export function canCancel(admin: boolean, e: Pick<TeamEvent, 'status' | 'endsAt'>, now: number): boolean {
  return admin && e.status === 'published' && !(e.endsAt && Date.parse(e.endsAt) <= now);
}

type Types = EventStats['types'];
const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

/** Tickets sold over every type. */
export const soldOf = (types: Types) => sum(types, (t) => t.sold);

/** Seats in all, when every type has a limit; null otherwise. */
export const capacityOf = (types: Types) => (types.length && types.every((t) => t.quantity !== null) ? sum(types, (t) => t.quantity!) : null);

/** The hero's line: "Sold of 120 · Filling fast", from the one status (contract/src/status.ts). */
export function soldLine(e: TeamEvent, types: Types, tickets: TicketType[], now: number): string {
  const cap = capacityOf(types);
  const words = cap === null ? 'Sold' : `Sold of ${cap}`;
  if (!e.startsAt) return words;
  const every = <K extends 'salesStartAt' | 'salesEndAt'>(k: K) => tickets.length > 0 && tickets.every((t) => !!t[k]);
  const at = (k: 'salesStartAt' | 'salesEndAt') => tickets.map((t) => Date.parse(t[k]!));
  const st = eventStatus(
    {
      startsAt: e.startsAt,
      endsAt: e.endsAt ?? undefined,
      announced: e.publishedAt ?? e.startsAt,
      pricePaise: Math.max(0, ...tickets.map((t) => t.pricePaise)),
      cancelled: e.status === 'cancelled',
      ...(cap !== null && { capacity: cap, left: cap - soldOf(types) }),
      ...(every('salesStartAt') && { salesOpen: new Date(Math.min(...at('salesStartAt'))).toISOString() }),
      ...(every('salesEndAt') && { salesClose: new Date(Math.max(...at('salesEndAt'))).toISOString() }),
      tiers: types.map((t) => ({ soldOut: t.quantity !== null && t.sold >= t.quantity })),
    },
    now,
  );
  return `${words} · ${st.label}`;
}

/** The facts line: "Sat 12 Dec · 9:30 PM · Punchline Studio". */
export function factsLine(e: Pick<TeamEvent, 'startsAt' | 'place' | 'online'>): string {
  const where = e.place?.venue ?? (e.online ? 'Online' : '');
  return [e.startsAt ? indiaWhen(e.startsAt) : '', where].filter(Boolean).join(' · ');
}

/** A ticket type's row: its price line ("₹299 · sold out") and count ("40 of 40", or "12" with no limit). */
export function ticketRow(t: Types[number], price: number | undefined): { price: string; value: string; share: number | null } {
  const out = t.quantity !== null && t.sold >= t.quantity;
  const p = price === undefined ? '' : price === 0 ? 'Free' : inr(price);
  return {
    price: [p, out ? 'sold out' : ''].filter(Boolean).join(' · '),
    value: t.quantity === null ? String(t.sold) : `${t.sold} of ${t.quantity}`,
    share: t.quantity ? Math.min(1, t.sold / t.quantity) : null,
  };
}

/** Refund asks on this event that are the host's to answer now. */
export const hostRefunds = (asks: readonly RefundAsk[]) => asks.filter((a) => a.status === 'open' && a.decides === 'host').length;
