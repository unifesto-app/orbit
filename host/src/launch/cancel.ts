// An event's page and its Cancel sheet (EVENT5, plan NB31; boards Event, EventMore, CancelFee, CancelFeeKept,
// CancelFeeDone in docs/context/artifacts/event-partner-canvas, approved 23 Dec 2026), the parts that are rules, not
// drawing. Pure, so node:test runs it (cancel.test.ts).
// The "Your earnings from it" group (EVENT5b) shows only the server's numbers (API2's earningsPaise, chargePaise,
// earningsAfterPaise); the app never works out a fee or charge. APIs before API2 send none: then only the buyers' group.
import { type EventStats, eventStatus, indiaWhen, type RefundAsk, type TeamEvent, type TicketType } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

/** Paise as the sheet writes rupees: ₹38,114, or ₹38,114.50 with paise. */
export function inr(paise: number): string {
  const p = Math.round(Math.abs(paise));
  const rest = p % 100;
  return `${paise < 0 ? '−' : ''}₹${whole((p - rest) / 100)}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

export type Line = { label: string; note: string; amount: string };
export type Group = { rows: Line[]; total: Line | null };
type Paid = EventStats['paid'];
export const ticketCount = (n: number) => `${n} ${n === 1 ? 'ticket' : 'tickets'}`;

/** Buyers get back (CancelFee): the ticket prices and the buyer fee they paid on top, to the server's backPaise, every
 * ticket in full. No fee row when there was none (a host that includes the fee); null when nothing goes back (free). */
export function buyersGroup(p: Paid): Group | null {
  if (!p.backPaise) return null;
  return {
    rows: [
      { label: 'Ticket prices', note: ticketCount(p.tickets), amount: inr(p.pricesPaise) },
      ...(p.buyerFeesPaise ? [{ label: 'Buyer fee', note: 'Paid on top', amount: inr(p.buyerFeesPaise) }] : []),
    ],
    total: { label: 'Buyers get back', note: 'Every ticket in full', amount: inr(p.backPaise) },
  };
}

/** Your earnings from it (CancelFeeKept): earned now, less the ticket prices and the buyer fee that go back, to the
 * server's earnings after (= earningsPaise − backPaise), the charge (chargePaise) the host bears inside it. Null when the API sends none of it (before API2) or nothing goes back. */
export function earningsGroup(p: Paid): Group | null {
  const { earningsPaise: now, chargePaise: charge, earningsAfterPaise: after } = p;
  if (now === undefined || charge === undefined || after === undefined || !p.backPaise) return null;
  return {
    rows: [
      { label: 'Earned from it', note: charge ? '' : 'So far', amount: inr(now) },
      { label: 'Ticket prices back', note: ticketCount(p.tickets), amount: inr(-p.pricesPaise) },
      ...(p.buyerFeesPaise ? [{ label: 'Buyer fee', note: 'From your earnings', amount: inr(-p.buyerFeesPaise) }] : []),
    ],
    total: { label: 'Your earnings from it', note: after < 0 ? 'Taken from your next payouts' : 'Yours after the cancel', amount: inr(after) },
  };
}

/** The cancel's second tap reads the numbers again: it goes only if what the sheet shows still holds (tickets, what
 * goes back, and the charge and earnings after when sent); otherwise the sheet reloads and asks again. */
export const sameNumbers = (a: Paid, b: Paid) =>
  a.tickets === b.tickets && a.backPaise === b.backPaise && a.chargePaise === b.chargePaise && a.earningsAfterPaise === b.earningsAfterPaise;

/** Once cancelled (CancelFeeDone): every ticket gone (`sold`, free ones too), and what goes back to buyers, if anything. */
export function doneGroup(p: Paid, sold: number): Group {
  return {
    rows: [{ label: 'Tickets cancelled', note: 'Every holder told, with your reason', amount: String(sold) }],
    total: p.backPaise ? { label: 'Going back to buyers', note: p.buyerFeesPaise ? 'Prices and the fee' : 'Every ticket in full', amount: inr(p.backPaise) } : null,
  };
}

/** Cancel goes only with a reason: every ticket holder reads it. */
export const canSend = (why: string) => why.trim().length > 0;

/** The Cancel button: what it refunds ("Cancel event" when nothing goes back), then "Tap again to cancel" once armed. */
export const cancelLabel = (armed: boolean, backPaise: number) => (armed ? 'Tap again to cancel' : backPaise ? `Cancel and refund ${inr(backPaise)}` : 'Cancel event');

// The two taps: the first arms; a second within ARM_WAIT is the rest of a double tap and does nothing; a second after
// that and before ARM_FOR cancels; later, it arms again (the screen also disarms at ARM_FOR).
export const ARM_WAIT = 350;
export const ARM_FOR = 3000;
export function tapCancel(armedAt: number | null, now: number): { armedAt: number | null; fire: boolean } {
  if (armedAt === null || now - armedAt >= ARM_FOR) return { armedAt: now, fire: false };
  if (now - armedAt < ARM_WAIT) return { armedAt, fire: false };
  return { armedAt: null, fire: true };
}

/** Cancel event in the menu (the page is Admins' only): a published event that hasn't ended (as the API's stageOf). */
export function canCancel(e: Pick<TeamEvent, 'status' | 'endsAt'>, now: number): boolean {
  return e.status === 'published' && !(e.endsAt && Date.parse(e.endsAt) <= now);
}

/** "+9 today": the last day's tickets when that day is today in India (days stop at the end once it has ended). */
export function todayCount(days: EventStats['days'], now: number): number {
  const last = days[days.length - 1];
  return last && last.day === new Date(now + 19_800_000).toISOString().slice(0, 10) ? last.tickets : 0;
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
      pricePaise: tickets.length ? Math.min(...tickets.map((t) => t.pricePaise)) : 0, // the lowest, as the public card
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
