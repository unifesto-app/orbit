// Refunds and Payouts (Refunds3, RefundAsk3, Payouts3, Earnings3, PayoutPaid3; Galaxy's /money/refunds and
// /money/payouts), pure for Node's tests (payouts.test.ts). All of these pages' money logic is here; the screens under
// app/(in)/(staff)/money/ only draw it. Money is the API's integer paise, summed as integers; typed rupees go through
// format.ts's paise() alone (money.ts's refundAmount). money.ts's helpers are reused, never copied.
import {
  type ApiError,
  type EventEarnings,
  type PayoutRow,
  type Payouts,
  type RefundAsk,
  type RefundRow,
  REFUND_STATUS_WORDS,
  type VenueEarnings,
} from '@orbit/contract';

import { initials } from './account.ts';
import { inr } from './format.ts';
import { refundAmount, refundHold, rupees, type StatementLine } from './money.ts';
import { sentLabel } from './requests.ts';
import { REFUND_TONES, type Tone } from './status.ts';

// ---------- Lost answers ----------

/** No answer (status 0: offline, timed out) or a server error: the write may have gone through. money.ts's rule. */
export const lost = refundHold;

/** A 2xx is made even when its body didn't read (the client's BROKEN keeps the status). */
export const made = (r: { ok: boolean; status?: number }) => r.ok || (r.status !== undefined && r.status >= 200 && r.status < 300);

/** A refusal that means a repeat of a write that already went through (its first answer was lost), so it's done:
 * approve or decline answered twice is `answered`; Send again on a refund already sent is `notFailed`; Mark paid or
 * Cancel on a payout no longer requested is `notOpen`. The page reads again after it, so the truth shows. */
export const DONE_ANYWAY = { answer: 'answered', retry: 'notFailed', settle: 'notOpen' } as const;
export const doneAnyway = (kind: keyof typeof DONE_ANYWAY, e: Pick<ApiError, 'error'>) => e.error === DONE_ANYWAY[kind];

/** The line a sheet shows while a lost answer is being read again: look first, then try. */
export const CHECKING_LINE = 'Couldn’t confirm that. Checking before you try again.';

// ---------- Refunds ----------

/** A Refunds3 "Asked for" row: the buyer, the event and their reason, and what an approve sends back. */
export const askRow = (a: RefundAsk) => ({
  face: initials(a.buyerName),
  title: a.buyerName ?? 'No name yet',
  sub: `${a.eventTitle} · ${a.reason}`,
  amount: inr(a.amountPaise),
});

/** RefundAsk3's title: "Meera Iyer · Lakeside Jazz". */
export const askTitle = (a: RefundAsk) => `${a.buyerName ?? 'No name yet'} · ${a.eventTitle}`;

/**
 * RefundAsk3's statement, ending in Back to buyer (the API's amountPaise: paid less the buyer fee less what came back
 * before, refund-requests.ts backOf). What it's made of: what this ticket earns the host now (earningsPaise, the API's
 * saleMoney, which an approve takes to ₹0), and the rest, which Orbit hands back (its commission, and with the fee in
 * the price that fee less the buyer fee it keeps). Both from the API's own fields.
 */
export function askLines(a: Pick<RefundAsk, 'amountPaise' | 'earningsPaise'>): StatementLine[] {
  return [
    { label: 'Off host earnings', paise: a.earningsPaise },
    { label: 'Orbit’s share back', paise: a.amountPaise - a.earningsPaise },
    { label: 'Back to buyer', paise: a.amountPaise, total: true },
  ];
}

/** The API's own sum for an open ask: paid − buyer fee − refunded before = back to buyer. Unknown (null) from an API
 * before 23 Dec, which sends neither the fee nor what came back before. */
export const askAddsUp = (a: Pick<RefundAsk, 'paidPaise' | 'amountPaise' | 'buyerFeePaise' | 'refundedBeforePaise'>) =>
  a.buyerFeePaise === undefined || a.refundedBeforePaise === undefined ? null : Math.max(0, a.paidPaise - a.buyerFeePaise - a.refundedBeforePaise) === a.amountPaise;

/** The line under RefundAsk3's statement: "They paid ₹1,224.00; the ₹24.00 buyer fee stays." and what came back before. */
export function askNote(a: Pick<RefundAsk, 'paidPaise' | 'buyerFeePaise' | 'refundedBeforePaise'>) {
  const paid = `They paid ${rupees(a.paidPaise)}`;
  if (a.buyerFeePaise === undefined) return `${paid}.`;
  const before = a.refundedBeforePaise ? `; ${rupees(a.refundedBeforePaise)} came back before` : '';
  return `${paid}; the ${rupees(a.buyerFeePaise)} buyer fee stays${before}.`;
}

/** POST /galaxy/money/refund-requests/:rid/approve | decline {reason}, as Galaxy's answerAsk sends it. */
export const askWrite = (id: string, verdict: 'approve' | 'decline', reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/money/refund-requests/${encodeURIComponent(id)}/${verdict}`,
  body: { reason },
});

const KINDS = { auto: 'Automatic', staff: 'Staff', request: 'Asked for' } as const;

/** A Refunds3 Failed or On the way row. The API's refund carries no buyer or event, so: its reason, then Galaxy's kind
 * (and who), the tries and when; the amount and its status. */
export const refundRow = (r: RefundRow, now = Date.now()) => ({
  title: r.reason,
  sub: [`${KINDS[r.kind]}${r.byName ? `, ${r.byName}` : ''}`, `tried ${r.attempts} ${r.attempts === 1 ? 'time' : 'times'}`, sentLabel(r.createdAt, now)].join(' · '),
  amount: inr(r.amountPaise),
  tag: { text: REFUND_STATUS_WORDS[r.status], tone: REFUND_TONES[r.status] as Tone },
});

/** POST /galaxy/money/refunds/:id/retry {reason}, as Galaxy's retryRefund sends it. */
export const retryWrite = (id: string, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/money/refunds/${encodeURIComponent(id)}/retry`,
  body: { reason },
});

// ---------- Payouts ----------

/** Payouts3's chips: the payouts, Earnings by event, Slots by venue. */
export const PAYOUT_TABS = [
  { key: 'payouts', label: 'Payouts' },
  { key: 'earnings', label: 'Earnings' },
  { key: 'slots', label: 'Slots' },
] as const;

const GROUPS = [
  ['requested', 'Asked'],
  ['paid', 'Paid'],
  ['cancelled', 'Cancelled'],
] as const;

/** Payouts3's groups, in the API's order (newest first) within each: Asked, Paid, then Cancelled; empty ones dropped. */
export const payoutGroups = (ps: readonly PayoutRow[]) =>
  GROUPS.map(([status, title]) => ({ title, rows: ps.filter((p) => p.status === status) })).filter((g) => g.rows.length > 0);

const ACCOUNT = { checking: 'Account to check', verified: 'Account verified', rejected: 'Account rejected' } as const;

/** The host's bank account state in words (Galaxy's badge); the API refuses Mark paid unless it's verified. */
export const accountWords = (accounts: Payouts['accounts'], hostId: string) => {
  const a = accounts[hostId];
  return a ? ACCOUNT[a] : 'No account';
};

/** The last four of a UTR: "UTR …8890". */
const utrTail = (utr: string) => `UTR …${utr.slice(-4)}`;

/** A Payouts3 row: the host; the event (or Slots) with who asked and when while asked, or the UTR once paid; the
 * amount, and "Asked" or the day it was paid or cancelled. */
export function payoutRow(p: PayoutRow, now = Date.now()) {
  const what = p.eventTitle ?? 'Slots';
  const asker = p.fromHost ? (p.askedByName ?? 'Host') : 'Staff';
  return {
    face: initials(p.hostName),
    title: p.hostName,
    sub: p.status === 'requested' ? [what, asker, sentLabel(p.createdAt, now)].join(' · ') : p.utr ? `${what} · ${utrTail(p.utr)}` : what,
    amount: inr(p.amountPaise),
    tag: p.status === 'requested' ? { text: 'Asked', tone: 'act' as Tone } : undefined,
    side: p.status === 'requested' ? undefined : sentLabel(p.at, now),
  };
}

/** Galaxy offers Mark paid and Cancel on a requested payout only. */
export const canSettle = (p: Pick<PayoutRow, 'status'>) => p.status === 'requested';

/** PayoutPaid3's title and line: "Pay The Daily Grind", "₹24,942.58 · Open Mic Night · Account verified". */
export const payTitle = (p: PayoutRow) => `Pay ${p.hostName}`;
export const payLine = (p: PayoutRow, accounts: Payouts['accounts']) => `${rupees(p.amountPaise)} · ${p.eventTitle ?? 'Slots'} · ${accountWords(accounts, p.hostId)}`;

/** Galaxy's UTR rule, as its field's pattern and the API's PayoutPaid: 6 to 40 letters and digits, after a trim. */
export const utrOk = (text: string) => /^[A-Za-z0-9]{6,40}$/.test(text.trim());

/** POST /galaxy/money/payouts/:id/paid {utr, reason}, as Galaxy's payoutPaid sends it (the UTR trimmed). */
export const paidWrite = (id: string, utr: string, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/money/payouts/${encodeURIComponent(id)}/paid`,
  body: { utr: utr.trim(), reason },
});

/** POST /galaxy/money/payouts/:id/cancel {reason}, as Galaxy's cancelPayout sends it. */
export const cancelPayoutWrite = (id: string, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/money/payouts/${encodeURIComponent(id)}/cancel`,
  body: { reason },
});

// ---------- Earnings ----------

type Pot = EventEarnings | VenueEarnings;
const isVenue = (e: Pot): e is VenueEarnings => !('eventId' in e);

/** An Earnings3 group's heading: the event and its host, or a venue's name alone (Slots). */
export const earningsHead = (e: Pot) => (isVenue(e) ? { title: e.hostName } : { title: e.eventTitle ?? 'Slots', host: e.hostName });

/**
 * An Earnings3 group, the API's earningsOf (api/src/payments/galaxy.ts tally) line by line, from its own fields:
 * sales, less the commission and any fee the host included, less what was refunded (earnings), less what's paid out,
 * asked for and (slots) still waiting to be played, ending in Left to pay (availablePaise). The board's four lines
 * always show; the included fee, Asked for and Waiting only when there's some, so the group adds up. Left to pay can be
 * below 0 (refunds after an ask), as the API sends it.
 */
export function earningLines(e: Pot): StatementLine[] {
  const waiting = isVenue(e) ? e.waitingPaise : 0;
  return [
    { label: isVenue(e) ? `Slots · ${e.bookings}` : 'Tickets', paise: e.salesPaise },
    { label: 'Commission', paise: -e.commissionPaise },
    ...(e.includedPaise ? [{ label: 'Fee in the price', paise: -e.includedPaise }] : []),
    { label: 'Refunds off earnings', paise: -e.refundedPaise },
    { label: 'Paid out', paise: -e.paidOutPaise },
    ...(e.requestedPaise ? [{ label: 'Asked for', paise: -e.requestedPaise }] : []),
    ...(waiting ? [{ label: 'Waiting', paise: -waiting }] : []),
    { label: 'Left to pay', paise: e.availablePaise, total: true },
  ];
}

// ---------- New payout ----------

/** Where a new payout can come from: an event's money or a venue's slot money with some left (Galaxy offers New
 * payout only where availablePaise > 0). `key` is the picker's; `target` is the body's eventId or hostId. */
export function payoutPots(d: Pick<Payouts, 'earnings' | 'venues'>) {
  return [
    ...d.earnings
      .filter((e) => e.eventId && e.availablePaise > 0)
      .map((e) => ({ key: `e:${e.eventId}`, label: `${e.eventTitle ?? 'Event'} · ${e.hostName}`, left: e.availablePaise, target: { eventId: e.eventId! } })),
    ...d.venues
      .filter((v) => v.availablePaise > 0)
      .map((v) => ({ key: `v:${v.hostId}`, label: `Slots · ${v.hostName}`, left: v.availablePaise, target: { hostId: v.hostId } })),
  ];
}
export type PayoutPot = ReturnType<typeof payoutPots>[number];

/** The typed amount as paise, through paise(text, left) alone (a leading ₹ allowed): null when refused, 0, or over
 * what's left. Exactly what's left is allowed. */
export const payoutAmount = (text: string, left: number) => refundAmount(text, left);

/** The sheet's line: what's left on the chosen pot. */
export const payoutLine = (pot: PayoutPot | undefined) => (pot ? `Up to ${rupees(pot.left)} left.` : 'Choose where it’s from.');

/** The sheet's button: "New payout ₹24,942.58" once the amount reads. */
export const payoutButton = (amount: number | null) => (amount ? `New payout ${rupees(amount)}` : 'New payout');

/** POST /galaxy/money/payouts {eventId | hostId, amountPaise, reason}, as Galaxy's newPayout sends it. */
export const newPayoutWrite = (target: { eventId: string } | { hostId: string }, amountPaise: number, reason: string) => ({
  method: 'POST' as const,
  path: '/galaxy/money/payouts',
  body: { ...target, amountPaise, reason },
});
