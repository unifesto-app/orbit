// A buyer's refund request, the sheet an Admin answers it in (EVENT11, plan NB31; board Refund in
// docs/context/artifacts/event-partner-canvas, approved 8 Dec, restyled 23 Dec 2026), the parts that are rules, not
// drawing. Pure, so node:test runs it (refund.test.ts).
//
// The money follows the API (api/src/payments/refund-requests.ts, galaxy.ts saleMoney), never its own sums:
// - they get back the ask's `amountPaise`: what they paid less the buyer fee (Orbit's) less anything already refunded.
//   With the fee on top that's the ticket price; with the fee in the price, the price less the fee in it.
//   The note shows the math from the ask's buyerFeePaise and refundedBeforePaise.
// - an approve is a "request" refund, which undoes the whole sale: the ticket's earnings (`earningsPaise`, the price less
//   commission and any fee the host included) go to ₹0, so the event's earnings after are its earnings less that.
// Free tickets can't be asked for (the API wants a paid Razorpay payment), so every ask here has money on it.
import { indiaDay, indiaWhen, type RefundAsk } from '@orbit/contract';
import { plural } from '@orbit/mobile/format';

import { inr, type Line, tapCancel } from './cancel.ts';

/** "Fri 11 Dec, 6:12 PM" in India time. */
export const indiaAt = (at: string) => `${indiaDay(at)}, ${indiaWhen(at).split(' · ')[1]}`;

const indiaDate = (ms: number) => new Date(ms + 19_800_000).toISOString().slice(0, 10);
/** When they asked: "Today, 6:12 PM", "Yesterday, 6:12 PM", else "Tue 8 Dec, 6:12 PM" (India days). */
export function askedAt(at: string, now: number): string {
  const day = indiaDate(Date.parse(at));
  const word = day === indiaDate(now) ? 'Today' : day === indiaDate(now - 86_400_000) ? 'Yesterday' : indiaDay(at);
  return `${word}, ${indiaWhen(at).split(' · ')[1]}`;
}

export const nameOf = (a: Pick<RefundAsk, 'buyerName'>) => a.buyerName?.trim() || 'The buyer';
export const firstName = (a: Pick<RefundAsk, 'buyerName'>) => a.buyerName?.trim().split(/\s+/)[0] || 'The buyer';
export const initials = (a: Pick<RefundAsk, 'buyerName'>) =>
  (a.buyerName?.trim() || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase())
    .join('');

/** "Ananya Iyer · General, 1 ticket · The Late Show". */
export const whoLine = (a: RefundAsk) => `${nameOf(a)} · ${a.ticketTypeName}, ${a.quantity} ${plural(a.quantity, 'ticket')} · ${a.eventTitle}`;

/** Whose call it is now: the API's `decides`, and Orbit's once `hostUntil` passes while the sheet is open; null once
 * it isn't open (answered, or closed another way). */
export function whose(a: Pick<RefundAsk, 'status' | 'decides' | 'hostUntil'>, now: number): 'host' | 'orbit' | null {
  if (a.status !== 'open' || !a.decides) return null;
  return a.decides === 'host' && now < Date.parse(a.hostUntil) ? 'host' : 'orbit';
}

/** The open asks in the order the sheet takes them: the host's, soonest Decide by first, then Orbit's. */
export function queue(asks: readonly RefundAsk[], now: number): RefundAsk[] {
  const rank = (a: RefundAsk) => (whose(a, now) === 'host' ? 0 : 1);
  return asks.filter((a) => a.status === 'open').sort((x, y) => rank(x) - rank(y) || Date.parse(x.hostUntil) - Date.parse(y.hostUntil));
}

/** The ask the sheet shows: the one pinned when first shown, whatever the queue does since; else the queue's first. */
export const pick = (asks: readonly RefundAsk[], pinned: string | null, now: number): RefundAsk | undefined =>
  asks.find((a) => a.id === pinned) ?? queue(asks, now)[0];

/** The next ask that is the host's to answer, after `a`. */
export const nextOf = (asks: readonly RefundAsk[], a: RefundAsk, now: number) => queue(asks, now).find((x) => x.id !== a.id && whose(x, now) === 'host');

export type Verdict = 'approve' | 'decline';
export type Armed = { id: string; what: Verdict; at: number } | null;
/** Two taps (cancel.ts tapCancel) on one ask and one verdict: a tap on another ask or the other button arms afresh. A
 * tap inside the double-tap guard keeps the same armed object, so the timer and the announcement don't restart. */
export function tap(armed: Armed, id: string, what: Verdict, now: number): { armed: Armed; fire: boolean } {
  const mine = armed && armed.id === id && armed.what === what ? armed : null;
  const t = tapCancel(mine?.at ?? null, now);
  return { armed: t.armedAt === null ? null : mine && t.armedAt === mine.at ? mine : { id, what, at: t.armedAt }, fire: t.fire };
}

/** The math behind what they get back: "₹523.95 paid − ₹24.95 buyer fee − ₹100 refunded before" (the last only when
 * something was). From an API that doesn't send the fee yet: "₹523.95 paid − ₹24.95 fee and earlier refunds". */
export function backNote(a: Pick<RefundAsk, 'paidPaise' | 'amountPaise' | 'buyerFeePaise' | 'refundedBeforePaise'>): string {
  const paid = `${inr(a.paidPaise)} paid`;
  if (a.buyerFeePaise === undefined || a.refundedBeforePaise === undefined)
    return a.paidPaise > a.amountPaise ? `${paid} − ${inr(a.paidPaise - a.amountPaise)} fee and earlier refunds` : paid;
  return [paid, a.buyerFeePaise ? `${inr(a.buyerFeePaise)} buyer fee` : '', a.refundedBeforePaise ? `${inr(a.refundedBeforePaise)} refunded before` : '']
    .filter(Boolean)
    .join(' − ');
}

/** Your earnings after an approve: the event's earnings now (Money's entry) less this ticket's, which an approve takes
 * to ₹0. */
export const earningsLine = (ticket: number, eventEarnings: number): Line => ({
  label: 'Your earnings from it',
  note: `${inr(eventEarnings)} − ${inr(ticket)}`,
  amount: inr(eventEarnings - ticket),
});

/** "If you refund" (or "If Orbit refunds" once it's Orbit's): what they get back, your earnings after with the math
 * (none when Money couldn't be read again: never an old figure), and, while it's the host's, Decide by. */
export function ifRows(a: RefundAsk, eventEarnings: number | null, now: number): Line[] {
  return [
    { label: `${firstName(a)} gets back`, note: backNote(a), amount: inr(a.amountPaise) },
    ...(eventEarnings === null ? [] : [earningsLine(a.earningsPaise, eventEarnings)]),
    ...(whose(a, now) === 'host' ? [{ label: 'Decide by', note: 'Then Orbit decides', amount: indiaAt(a.hostUntil) }] : []),
  ];
}

/** After an answer: Refunded or Declined. Refunded shows your earnings after only when answered here (`ticket`: the
 * ticket's earnings as shown then) and Money was read again since (`eventEarnings`, which already has it taken off). */
export function doneRows(a: RefundAsk, ticket: number | null, eventEarnings: number | null): Line[] {
  if (a.status === 'declined') return [{ label: firstName(a), note: 'Told, with your reason', amount: 'Keeps the ticket' }];
  if (a.status === 'closed') return [{ label: firstName(a), note: 'Cancelled or refunded another way', amount: 'Nothing to answer' }];
  const back = { label: `${firstName(a)} gets back`, note: 'Banks take 5 to 7 working days', amount: inr(a.amountPaise) };
  return ticket !== null && eventEarnings !== null ? [back, earningsLine(ticket, eventEarnings + ticket)] : [back];
}

/** The heading over the rows. */
export function heading(a: RefundAsk, now: number): string {
  if (a.status === 'approved') return 'Refunded';
  if (a.status === 'declined') return 'Declined';
  if (a.status === 'closed') return 'Closed';
  return whose(a, now) === 'host' ? 'If you refund' : 'If Orbit refunds';
}

export const refundLabel = (armed: boolean, a: Pick<RefundAsk, 'amountPaise'>) => (armed ? 'Tap again to refund' : `Refund ${inr(a.amountPaise)}`);
export const declineLabel = (armed: boolean) => (armed ? 'Tap again to decline' : 'Decline');
/** The API's MoneyReason: 3 to 500 characters, trimmed. */
export const canDecline = (why: string) => why.trim().length >= 3;
