// Event Partner's money (Money tab, plan NB31 EVENT7), and the days and moments its pages read in India time. Amounts
// in whole paise. The rules both host apps share (rupees, the fee plans, the payout sheet) are in src/money.ts.
import { feeTerms, type HostMoney, type HostPayout, type PayoutAccount } from '@orbit/contract';

import { chargedFor, chargeOf, onPrice, type Plan, rates, rupees } from '../money.ts';
import { shortDay } from '../station/day.ts';
import { ticketCount } from './cancel.ts';

const IST = 19_800_000; // +05:30, all year

// A host's events' sales as Team's leave check reads them (launch/team.ts).
export type Sales = {
  eventId: string;
  endsAt: string; // the scheduled end; payouts open 3 days after it (Money decision 10)
  booked: number; // people with a ticket
  seats: number | null; // null = unlimited
  checkedIn: number;
  salesPaise: number; // what buyers paid for tickets, after coupons, before any fee
  commissionPaise: number; // Orbit's commission on these sales, less what refunds handed back
  feesPaise: number; // the plan's buyer fee, 3% or 5%
  feeBy: 'buyers' | 'host'; // buyers pay it on top, or the host includes it in its price (decision 19)
  refundedPaise: number;
  paidOutPaise: number;
  paidOn?: string; // the last payout's day, YYYY-MM-DD
  openRefundsPaise: number; // held back from Available while a request is open
  refundsWaiting: number;
};

// ---------- Money in the new look (plan NB31 EVENT7; event-partner-canvas Money, MoneySign) ----------
// GET /hosts/:id/money as the API worked it, sale by sale with the plan each ticket was sold on: these only sum its
// per-event fields and arrange them. What's ready is the API's readyPaise, never worked out here.

type EventMoney = HostMoney['events'][number];
const total = <T>(all: readonly T[], f: (e: T) => number) => all.reduce((n, e) => n + f(e), 0);
const events = (n: number) => `${n} ${n === 1 ? 'event' : 'events'}`;
const PAYOUTS_MAX = 100; // the API sends the last 100 payouts, so a full list may not be all of them
/** A ticket the Fee plan reads its plans on (Money board: "On ₹1,200 … you keep ₹1,200"). */
export const TICKET = 120_000;

export type Part = { part: 'paid' | 'asked' | 'ready' | 'waiting' | 'back' | 'owes' | 'slot'; label: string; note: string | null; paise: number };
/**
 * Your earnings split (Money board), in its order: in your bank (paid out), asked and on its way, ready to ask (the API's
 * readyPaise), and opens later (what's left of each event's available: not 3 days past its end, or held while an ask
 * for it is open). A Venue host's (readyPaise null: its events are asked for one by one) has no ready part: what's left
 * is "Not asked for yet". The API floors an event's available at 0 when refunds came after a payout or an ask, so then
 * the parts come to more than the earnings; that much is a part of its own, below 0, named for what went before it, and
 * the bar draws the rest. Parts at 0 are left out; the rest add up exactly to the earnings. Counts in the notes read the
 * phone's clock.
 * B50 (MoneyOwes, MoneyNetted): a cancel's charge takes its event's earnings below 0, which the API also floors. What it
 * holds back from ready money is off readyPaise already (the ready note says how much: heldPaise); what ready money
 * doesn't cover is "You owe Orbit" (owesPaise, below 0, in amber); on a Venue host what it took from slot money (its
 * heldPaise) is a part of its own, below 0, as slot money isn't in these events. Then over − owes − slot is exactly the
 * refunds-after-a-payout gap (≥ 0), so the parts still add up. With neither field (an API before B50), as before.
 */
export function whereItIs(m: HostMoney, now: number): Part[] {
  const ev = m.events;
  const ready = m.readyPaise ?? 0;
  const later = total(ev, (e) => e.availablePaise) - ready;
  const isOpen = (e: EventMoney) => !!e.opensAt && Date.parse(e.opensAt) <= now;
  const readyN = ev.filter((e) => isOpen(e) && !e.requestedPaise && e.availablePaise > 0).length;
  const laterN = ev.filter((e) => e.availablePaise > 0).length - readyN;
  const held = ev.some((e) => e.requestedPaise > 0 && e.availablePaise > 0);
  const one = m.readyPaise === null; // a Venue host: no ask across events
  const hold = m.heldPaise ?? 0;
  const owes = m.owesPaise ?? 0;
  const slot = one ? hold : 0; // a Venue's heldPaise is its slot money's
  const outs = eventPayouts(m.payouts); // a Venue host's slot payouts are Play Partner's
  const paidN = outs.filter((p) => p.status === 'paid').length;
  const asked = outs.find((p) => p.status === 'requested'); // the newest: the API lists them newest first
  const parts: Part[] = [
    { part: 'paid', label: 'In your bank', note: m.payouts.length < PAYOUTS_MAX ? `Paid out in ${paidN} ${paidN === 1 ? 'payout' : 'payouts'}` : null, paise: total(ev, (e) => e.paidOutPaise) },
    { part: 'asked', label: 'Asked, on its way', note: asked ? `Asked ${shortDay(asked.askedAt, now)}, by bank transfer` : 'By bank transfer', paise: total(ev, (e) => e.requestedPaise) },
    {
      part: 'ready',
      label: 'Ready to ask',
      note:
        !one && hold > 0
          ? `Less ${rupees(hold)} for ${chargedFor(m)}` // no count: a hold can swallow a whole ready event
          : readyN
            ? `${events(readyN)} that ended 3+ days ago`
            : 'Events that ended 3+ days ago',
      paise: ready,
    },
    one
      ? { part: 'waiting', label: 'Not asked for yet', note: 'Each event’s, from 3 days after it ends', paise: later }
      : { part: 'waiting', label: 'Opens later', note: `${laterN > 0 ? `${events(laterN)}, ` : ''}3 days after each ends${held ? ', or once its ask is paid' : ''}`, paise: later },
  ];
  const over = parts.reduce((n, p) => n + p.paise, 0) - total(ev, (e) => e.earningsPaise);
  // Which went before the refunds on the events floored at 0: money paid out, an ask still open, or both (a cancel's
  // charge taking it below 0 is owed, not this).
  const floored = ev.filter((e) => e.paidOutPaise + e.requestedPaise + e.availablePaise > e.earningsPaise + (e.chargePaise ?? 0));
  const paid = floored.some((e) => e.paidOutPaise > 0);
  const open = floored.some((e) => e.requestedPaise > 0);
  const back = `Refunded after ${paid && open ? 'a payout or ask' : paid ? 'a payout' : 'an ask'}`;
  const charge = chargeOf(m);
  return [
    ...parts,
    { part: 'back' as const, label: back, note: null, paise: -(over - owes - slot) },
    { part: 'slot' as const, label: 'Taken from slot money', note: charge, paise: -slot },
    { part: 'owes' as const, label: 'You owe Orbit', note: charge, paise: -owes },
  ].filter((p) => p.paise !== 0);
}

/**
 * How it adds up, all time: ticket sales, less refunds, Orbit's commission and any buyer fee the host included, to its
 * earnings, each as the API summed it. The commission and an included fee show their rates only when those give exactly
 * the API's figures (one plan, prices to the rupee); else they say they're worked per ticket.
 */
export function addsUp(m: HostMoney) {
  const ev = m.events;
  const { buyer, host } = rates(m.plan);
  const sales = total(ev, (e) => e.salesPaise);
  const refunded = total(ev, (e) => e.refundedPaise);
  const commission = total(ev, (e) => e.commissionPaise);
  const included = total(ev, (e) => e.includedPaise);
  const base = sales - refunded - included;
  const exact = feeTerms(base, 1, m.plan, false).commissionPaise === commission;
  const feeExact = feeTerms(sales - refunded, 1, m.plan, true).buyerFeePaise === included;
  const after = included ? 'after refunds and the fee' : 'after refunds';
  const sold = ev.filter((e) => e.salesPaise > 0);
  const coupons = total(ev, (e) => e.couponPaise ?? 0); // EVENT19: already off the sales, so it's said and never subtracted
  // An event with no coupon used doesn't send its tickets, so they're counted only when every one that sold did.
  const tickets = coupons && sold.every((e) => e.tickets !== undefined) ? total(sold, (e) => e.tickets!) : 0;
  // B50: what cancels charged (CancelFeeDone: "The Late Show, cancelled"; owner's Choice 2: "cancelled by Orbit").
  const cut = ev.filter((e) => (e.chargePaise ?? 0) > 0);
  const byOrbit = cut.filter((e) => e.cancelledAs === 'orbit').length;
  const cutNote =
    cut.length === 1
      ? `${cut[0]!.eventTitle}, cancelled${byOrbit ? ' by Orbit' : ''}`
      : `${events(cut.length)} cancelled${byOrbit ? `, ${byOrbit === cut.length ? 'all' : byOrbit} by Orbit` : ''}`;
  return {
    rows: [
      { label: 'Ticket sales', note: `${tickets ? ticketCount(tickets) : events(sold.length)}${coupons ? `, after ${rupees(coupons)} in coupons` : ''}`, paise: sales },
      { label: 'Refunded', note: null, paise: -refunded },
      { label: 'Orbit commission', note: !exact ? `On each ticket, ${after}` : host ? `${host}% of ${rupees(base)}, ${after}` : `${host}% on your plan`, paise: -commission },
      { label: 'Buyer fee', note: m.feeIncluded ? (feeExact ? `${buyer}%, out of your prices` : 'Out of your prices, per ticket') : included ? 'Out of your prices on earlier tickets' : `${buyer}%, paid by buyers on top`, paise: -included },
      ...(cut.length ? [{ label: 'Cancel charge', note: cutNote, paise: -total(cut, (e) => e.chargePaise!) }] : []),
    ],
    total: total(ev, (e) => e.earningsPaise),
  };
}

/**
 * The line under Ready to ask and the wide button (Money, MoneySign): Add where you get paid with no account, Replace a
 * rejected one, else Request the API's readyPaise with any account, checking or verified (MoneySign: the payout sheet
 * says what waits). After an ask, Request is off until something more is ready (owner, Q2). `go`: the sheet it opens.
 * The line names the account once something is ready, or says when the next event opens. `owes` (B50, MoneyOwes): what
 * the host owes Orbit past its ready money, the big figure then, in amber, with what it comes off.
 * A Venue host (readyPaise null) asks event by event, as before EVENT7: `byEvent`, each event with money left, its
 * Request on once its payout is open with no ask on it (the API checks again), else why not yet; null for event hosts.
 */
export function askOf(m: HostMoney, now: number) {
  const a = m.account;
  const ready = m.readyPaise ?? 0;
  const next = m.events
    .filter((e) => e.availablePaise > 0 && e.opensAt && Date.parse(e.opensAt) > now)
    .reduce<number | null>((n, e) => Math.min(n ?? Infinity, Date.parse(e.opensAt!)), null);
  const owes = m.owesPaise ?? 0; // B50 (MoneyOwes): with it, nothing is ready (all ready money went to it)
  const line =
    owes > 0
      ? `You owe Orbit · comes off what opens ${next !== null ? dayLabel(istDate(next)) : 'next'}`
      : ready > 0 && a && a.state !== 'rejected'
      ? `Ready to ask · to ${a.bankName} ••${a.last4}`
      : next !== null
        ? `Ready to ask · next opens ${dayLabel(istDate(next))}`
        : 'Ready to ask';
  const button: { label: string; go: 'bank' | 'payout' | null } = !a
    ? { label: 'Add where you get paid', go: 'bank' }
    : a.state === 'rejected'
      ? { label: 'Replace your bank account', go: 'bank' }
      : ready > 0
          ? { label: `Request ${rupees(ready)}`, go: 'payout' }
          : { label: 'Nothing to ask for yet', go: null };
  const can = !!a && a.state !== 'rejected';
  const byEvent =
    m.readyPaise !== null
      ? null
      : m.events
          .filter((e) => e.availablePaise > 0)
          .map((e) => {
            const open = !!e.opensAt && Date.parse(e.opensAt) <= now;
            const note = e.requestedPaise > 0 ? 'Once its ask is paid' : open ? 'Ready to ask' : e.opensAt ? `Opens ${dayLabel(istDate(Date.parse(e.opensAt)))}` : 'Opens 3 days after it ends';
            return { eventId: e.eventId, title: e.eventTitle, note, paise: e.availablePaise, go: can && open && !e.requestedPaise };
          });
  return { ready, ...(owes > 0 && { owes }), line, ...button, byEvent };
}

/** A host's event payouts, less a Venue host's slot payouts (those are Play Partner's: its slotPayouts). */
export const eventPayouts = (payouts: readonly HostPayout[]) => payouts.filter((p) => p.eventId);

export type PayoutLine = { key: string; status: HostPayout['status']; title: string; line: string; paise: number };
/**
 * Payouts as their rows say them: "Paid 30 Nov" with the event and its UTR, "Cancelled" with why, and one ask across
 * events (its payouts share the moment it was asked) as one row, "Asked today · 2 events · to HDFC Bank ••4821".
 */
export function payoutRows(payouts: readonly HostPayout[], a: PayoutAccount | null, now: number): PayoutLine[] {
  const to = a ? `to ${a.bankName} ••${a.last4}` : 'by bank transfer';
  const out: PayoutLine[] = [];
  const mine = eventPayouts(payouts);
  for (const p of mine) {
    const what = p.eventTitle ?? 'Slots';
    if (p.status !== 'requested') {
      const line = p.status === 'paid' ? `${what} · UTR ${p.utr ?? ''}` : `${what}${p.reason ? ` · ${p.reason}` : ''}`;
      out.push({ key: p.id, status: p.status, title: `${p.status === 'paid' ? 'Paid' : 'Cancelled'} ${shortDay(p.at, now)}`, line, paise: p.amountPaise });
      continue;
    }
    const key = `ask|${p.askedAt}`;
    const all = mine.filter((o) => o.status === 'requested' && o.askedAt === p.askedAt);
    if (out.some((o) => o.key === key)) continue;
    out.push({ key, status: p.status, title: `Asked ${shortDay(p.askedAt, now)}`, line: `${all.length > 1 ? events(all.length) : what} · ${to}`, paise: total(all, (o) => o.amountPaise) });
  }
  return out;
}

/** The Fee plan row: "5% from buyers, 0% from you" ("… out of your prices" with the fee included), and what a ₹1,200 ticket keeps. */
export function planLine(plan: Plan, feeIncluded: boolean) {
  const { buyer, host } = rates(plan);
  return {
    label: `${buyer}% ${feeIncluded ? 'out of your prices' : 'from buyers'}, ${host}% from you`,
    note: `On ${rupees(TICKET)} you keep ${rupees(onPrice(TICKET, plan, feeIncluded).gets)}`,
  };
}

// A day, YYYY-MM-DD in India time, as "Mon 18 Jan".
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayLabel(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}
// A moment's day in India time, YYYY-MM-DD.
export const istDate = (t: number) => new Date(t + IST).toISOString().slice(0, 10);
// A moment as "Mon 23 Nov, 11 PM" in India time (minutes only when there are some).
export function momentLabel(t: number) {
  const at = new Date(t + IST);
  const h = at.getUTCHours();
  const m = at.getUTCMinutes();
  return `${dayLabel(istDate(t))}, ${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
