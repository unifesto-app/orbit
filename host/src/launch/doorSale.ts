// A walk-in at an event's Door pays on their own phone (EVENT15; plan docs/context/event15-walkin-pay-plan.md, boards
// DoorWalkIn and DoorPay), pure so doorSale.test.ts runs it on Node. doorWalkIn.tsx draws it, scan.tsx lets them in. Play
// Partner's walk-in at a venue is another thing (app/walkin.tsx).
// - The pick: one ticket type and how many, never past what a QR can take or what's left. The sum is feeTerms'.
// - The QR: heyorbit.in/door/<link>. The link is never logged, spoken or put in a route.
// - Following it: a read 2 seconds after each answer till it's paid, refunded or run out (`follower`), so a paid one is
//   told once and let in once.
// - Each state's words, and what X does in it: a QR nobody has taken is closed; anything later is only put aside.
import { type DoorGuest, type DoorSale, type DoorTickets, type EventFees, feeTerms, qr, qrPath } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';

import { rates, rupees } from '../money.ts';
import { noSignal, type Shown, tickets, type Tone } from './door.ts';

// ---------- The pick ----------

export type Ticket = DoorTickets['tickets'][number];
export type Picked = { id: string; n: number };

/** The most of a type one QR can take now; 0 is sold out. */
export const most = (t: Ticket) => Math.min(t.max, t.left ?? t.max);
/** The fewest its − goes to: 1 when it's the only type, else 0, which picks nothing. */
export const fewest = (types: readonly Ticket[]) => (types.length === 1 ? 1 : 0);
/** The pick as the types stand now, so a fresh read never leaves it past what's left. The only type is picked from the start. */
export function pickNow(types: readonly Ticket[], pick: Picked | null): Picked | null {
  const t = types.length === 1 ? types[0] : types.find((x) => x.id === pick?.id);
  if (!t || most(t) === 0) return null;
  return { id: t.id, n: Math.min(pick?.id === t.id ? pick.n : 1, most(t)) };
}
/** − or + on a type's row: a + on another type moves the pick there. */
export const setPick = (types: readonly Ticket[], t: Ticket, n: number): Picked | null => (n < 1 ? pickNow(types, null) : pickNow(types, { id: t.id, n }));

/** "₹299 · 9 left", "Free", "Sold out". */
export const typeLine = (t: Ticket) => (most(t) === 0 ? 'Sold out' : [t.pricePaise ? rupees(t.pricePaise) : 'Free', t.left !== null && `${t.left} left`].filter(Boolean).join(' · '));

/** The sum under the pick, null when it's free. `fee` is null when it's in the price. */
export function sumOf({ feePlan, feeIncluded }: EventFees, t: Ticket, n: number) {
  if (!t.pricePaise) return null;
  const f = feeTerms(t.pricePaise, n, feePlan, feeIncluded);
  return { math: `${n} × ${rupees(t.pricePaise)}`, price: rupees(f.pricePaise), fee: feeIncluded ? null : { rate: `${rates(feePlan).buyer}%`, amount: rupees(f.buyerFeePaise) }, total: rupees(f.amountPaise) };
}

export const NO_SIGNAL = 'No signal. A walk-in needs it.';
/** Why the types couldn't be read or the QR made, in the API's words. By the status, never the code: `tooMany` is both a
 * 409 (the ticket's limit) and a 429 (an hour's QRs). `reread`: the API said no, so the types may have moved. */
export const refusedSale = (r: { status: number; error: { error: string; message: string } }) => ({
  why: r.status === 0 && noSignal(r.error) ? NO_SIGNAL : r.error.message.replace(/'/g, '’'),
  reread: r.status >= 400 && r.status < 500,
});

// ---------- The QR ----------

const QUIET = 4; // the standard's margin, in modules
/** The QR as a path in a box `size` modules wide, its quiet zone in it, and where the path starts. */
export function doorQr(link: string) {
  const m = qr(doorUrl(link));
  return { path: qrPath(m), size: m.length + 2 * QUIET, at: QUIET };
}
export const doorUrl = (link: string) => `https://heyorbit.in/door/${link}`;
/** What it costs them: "₹627.90", or "Free". */
export const totalOf = (s: DoorSale) => (s.breakdown ? rupees(s.breakdown.amountPaise) : 'Free');

// ---------- Following it ----------

export const EVERY_MS = 2000;
export const SLOW_MS = 60_000;
export type Over = Extract<DoorSale, { state: 'paid' | 'refunded' }>;
/** A 404 is a sale nobody can pay or read here any more: its ticket type was deleted, or this door has closed. It's shown
 * as run out, so the reads stop and the QR goes. */
export const readAs = (r: Result<DoorSale>, { id, link, ticketType, quantity, breakdown }: DoorSale): Result<DoorSale> =>
  !r.ok && r.status === 404 ? { ok: true, data: { id, link, ticketType, quantity, breakdown, state: 'ended' } } : r;
const done = (s: DoorSale) => s.state === 'paid' || s.state === 'refunded' || s.state === 'ended';

/** Reads a sale EVERY_MS after each answer, one read at a time, between `start` and `stop`, till it's done. After `drop`,
 * or while stopped, an answer still on its way is let go. `got` never hears again from one that's done, so it tells
 * "paid" once. */
export function follower(first: DoorSale, read: () => Promise<Result<DoorSale>>, got: (r: Result<DoorSale>, was: DoorSale) => void) {
  let last = first;
  let on = false;
  let out = false; // a read is on its way
  let dropped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const over = () => dropped || done(last);
  const later = () => void (timer = setTimeout(ask, EVERY_MS));
  const ask = async () => {
    out = true;
    const r = readAs(await read(), last);
    out = false;
    if (!on || over()) return;
    const was = last;
    if (r.ok) last = r.data;
    got(r, was);
    if (on && !over()) later();
  };
  const stop = () => {
    on = false;
    clearTimeout(timer);
  };
  return {
    last: () => last,
    start() {
      if (on || over()) return;
      on = true;
      if (!out) later(); // one still out goes on from its answer
    },
    stop,
    drop() {
      dropped = true;
      stop();
    },
  };
}
export type Follower = ReturnType<typeof follower>;

/** A sale as it's shown: `since` is when it came to its state, `now` when it was last looked at. */
export type Seen = { sale: DoorSale; since: number; now: number };
export const seenSale = (s: Seen | null, r: Result<DoorSale>, now: number): Seen | null =>
  r.ok ? { sale: r.data, since: s?.sale.state === r.data.state ? s.since : now, now } : s && { ...s, now };

/** A state's words, its colour, and whether the QR is still up (its words then go under it). `again`: New QR is offered. */
export type Says = { word: string; line?: string; tone: Tone; qr?: boolean; again?: boolean };
export function saysOf({ sale: s, since, now }: Seen): Says {
  const who = 'payer' in s ? s.payer : null;
  const theirs = who ? `${who}’s` : 'Their';
  switch (s.state) {
    case 'waiting':
      return { word: 'Waiting for them to scan', tone: 'in', qr: true };
    case 'failed':
      return { word: `${theirs} payment didn’t go through`, line: 'They can try again on their phone.', tone: 'amber' };
    case 'ended':
      return { word: 'This QR has run out', tone: 'amber', again: true };
    default: // paying; and paid, for the moment it takes to let them in
      if (s.state === 'paying' && now - since > SLOW_MS) return { word: 'Not paid yet', line: `Scan others. ${theirs} ticket works once it’s paid.`, tone: 'amber' };
      return { word: who ? `${who} is paying` : 'They’re paying', line: 'On their own phone', tone: 'in' };
  }
}
/** A change felt here; paid and refunded are felt with the scanner's card. */
export const buzzes = (was: DoorSale, s: DoorSale) => was.state !== s.state && (s.state === 'failed' || s.state === 'ended');

/** X, Android's back, or leaving the Door: whether that closes the QR. Once someone has it, it's theirs. */
export const closes = (s: DoorSale) => s.state === 'waiting';

// ---------- When it's over ----------

/** The In card's line after their name: "paid ₹627.90", or "2 tickets" when it was free. */
export const paidSays = (s: DoorSale) => (s.breakdown ? `paid ${totalOf(s)}` : tickets(s.quantity));

const BACK: Record<string, string> = { fewLeft: 'Sold out', booked: 'They already have a ticket', doorLate: 'Paid too late' };
/** The red card when the money went back. */
export const wentBack = (reason?: string): Shown => ({ kind: 'no', word: BACK[reason ?? ''] ?? 'Not booked', message: 'Their money is on its way back.', amber: false, find: false });

/** The head's counts with a ticket sold here, and whoever on it is in already, till the next read. */
export const sold = <C extends { booked: number; in: number }>(n: C, g: DoorGuest): C => ({ ...n, booked: n.booked + g.quantity, in: n.in + g.admitted });
