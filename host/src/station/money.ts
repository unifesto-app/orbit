// A venue's money in Play Partner, pure so money.test.ts runs it on Node.
// Money (plan NB28 PLAY9a; Play Partner canvas, page "New look", NewMoney, approved 23 Dec 2026) shows GET /hosts/:id/money
// as the API worked it, sale by sale with the plan each booking was made on: these only arrange its numbers.
// - Where the earnings are: in the bank, asked for, ready to ask, not open yet; the parts add up to the earnings.
// - How it adds up: slot sales less refunds, Orbit's commission and any buyer fee included, to the earnings.
// - Earned a day: the API's last 30 India days. Cash at the counter is the venue's own, never in earnings or payouts.
// - Ready to ask and Request: to a verified account, at most once a week (the API says when next).
// The rules both host apps share (rupees, the fee plans, the two-part split, the bank form) are in src/money.ts.
import { feeTerms, type HostMoney, type HostPayout, type PayoutAccount } from '@orbit/contract';

import { chargeOf, onPrice, type Plan, planName, rates, rupees, twoPart } from '../money.ts';
import { type Claim, dayLabel, HOUR, indiaMidnight, MIN, shortDay, type StationType } from './day.ts';

const IST = 330 * MIN;
const DAY = 24 * HOUR;
export type VenueMoney = NonNullable<HostMoney['venue']>;

/** An amount in a sum: "₹1,24,500", "₹0", or taken off with a spaced minus, "− ₹3,200". */
export const signed = (paise: number) => (paise < 0 ? `− ${rupees(-paise)}` : rupees(Math.abs(paise))); // never "-₹0"

export { shortDay }; // in day.ts, so src/money.ts's payout sheet uses it without importing this file

/** The venue's slot payouts, less any of its events' (an event's money is Event Partner's). */
export const slotPayouts = (payouts: readonly HostPayout[]) => payouts.filter((p) => !p.eventId);
const PAYOUTS_MAX = 100; // GET /hosts/:id/money sends the last 100 payouts, so a full list may not be all of them

export type Part = { part: 'paid' | 'asked' | 'ready' | 'waiting' | 'back' | 'slot'; label: string; note: string | null; paise: number };
/**
 * Where the venue's earnings are, the split card's parts in its order: in the bank (paid out), asked for and on its way,
 * ready to ask, and not open yet (slots not 3 days past their end, played or not; all open by `opensAt`). When refunds
 * came after an ask the API shows available as no less than 0, so what they took back is a part of its own. Parts at 0
 * are left out; the rest add up to the earnings. Only slot payouts count; with the API's last 100 the count is left out.
 * B50: `m` (GET /hosts/:id/money): what a cancel's charge holds back from the slot money (heldPaise, already off its
 * available) is still the slot money's earnings, so a part of its own, "Held back", not refunds; with none, as before.
 * (An event's charge is in its event's earnings, Event Partner's; the slot earnings here never carry it.)
 */
export function whereItIs(v: VenueMoney, payouts: readonly HostPayout[], now: number, m?: HostMoney): Part[] {
  const slots = slotPayouts(payouts);
  const paid = slots.filter((p) => p.status === 'paid').length;
  const asked = slots.find((p) => p.status === 'requested'); // the newest: the API lists them newest first
  const parts: Part[] = [
    { part: 'paid', label: 'In your bank', note: payouts.length < PAYOUTS_MAX ? `Paid out in ${paid} ${paid === 1 ? 'payout' : 'payouts'}` : null, paise: v.paidOutPaise },
    { part: 'asked', label: 'Asked, on its way', note: asked ? `Asked ${shortDay(asked.askedAt, now)}, by bank transfer` : 'By bank transfer', paise: v.requestedPaise },
    { part: 'ready', label: 'Ready to ask', note: 'Slots that ended 3+ days ago', paise: v.availablePaise },
    { part: 'waiting', label: v.opensAt ? `Opens by ${dayLabel(Date.parse(v.opensAt))}` : 'Not open yet', note: 'Slots not yet 3 days past their end', paise: v.waitingPaise },
  ];
  const held = m?.heldPaise ?? 0;
  const over = parts.reduce((s, p) => s + p.paise, 0) - v.earningsPaise;
  return [
    ...parts,
    { part: 'slot' as const, label: 'Held back', note: m && held ? `For ${chargeOf(m)}` : null, paise: held },
    { part: 'back' as const, label: 'Refunded since you asked', note: null, paise: -(over + held) },
  ].filter((p) => p.paise !== 0);
}

/**
 * How it adds up, all time: slot sales, less refunds, Orbit's commission and any buyer fee the venue included, to its
 * earnings, each as the API summed it. The commission and an included fee show their rates only when those give exactly
 * the API's figures (one plan, prices to the rupee); else they say they're worked per booking.
 */
export function addsUp(v: VenueMoney, plan: Plan, feeIncluded: boolean) {
  const { buyer, host } = rates(plan);
  const base = v.salesPaise - v.refundedPaise - v.includedPaise;
  const exact = feeTerms(base, 1, plan, false).commissionPaise === v.commissionPaise;
  const feeExact = feeTerms(v.salesPaise - v.refundedPaise, 1, plan, true).buyerFeePaise === v.includedPaise;
  const after = v.includedPaise ? 'after refunds and the fee' : 'after refunds';
  return {
    rows: [
      { label: 'Slot sales', note: `${v.bookings} ${v.bookings === 1 ? 'booking' : 'bookings'}`, paise: v.salesPaise },
      { label: 'Refunded', note: null, paise: -v.refundedPaise },
      { label: 'Orbit commission', note: !exact ? `On each booking, ${after}` : host ? `${host}% of ${rupees(base)}, ${after}` : `None on ${planName(plan)}`, paise: -v.commissionPaise },
      { label: 'Buyer fee', note: feeIncluded ? (feeExact ? `${buyer}%, out of your prices` : 'Out of your prices, per booking') : v.includedPaise ? 'Out of your prices on earlier bookings' : `${buyer}%, paid by players on top`, paise: -v.includedPaise },
    ],
    total: v.earningsPaise,
  };
}

/** Earned a day: the API's 30 days as bars (oldest first, today last), their total, and today's. */
export function earnedDays(days: VenueMoney['days']) {
  return {
    bars: days.map((d) => ({ day: d.day, count: d.earningsPaise })),
    total: days.reduce((s, d) => s + d.earningsPaise, 0),
    today: days[days.length - 1]?.earningsPaise ?? 0,
  };
}

/**
 * The wide button under Ready to ask and the line above it: Add where you get paid with no account, Replace a rejected
 * one, Request with money ready on a verified one, else why not (the API's next ask day, or nothing yet). `go`: the sheet
 * it opens, if any (the bank sheet replaces an account there is). The line names the account only once it's verified.
 */
export function askOf(v: VenueMoney | null, account: PayoutAccount | null) {
  const to = account ? `${account.bankName} ••${account.last4}` : '';
  const line =
    v && v.availablePaise > 0 && account?.state === 'verified'
      ? `Ready to ask · to ${to}`
      : v && v.waitingPaise > 0 && v.opensAt
        ? `Ready to ask · ${rupees(v.waitingPaise)} more by ${dayLabel(Date.parse(v.opensAt))}`
        : 'Ready to ask';
  const button: { label: string; go: 'bank' | 'payout' | null } = !account
    ? { label: 'Add where you get paid', go: 'bank' }
    : account.state === 'rejected'
      ? { label: 'Replace your bank account', go: 'bank' }
      : account.state !== 'verified'
        ? { label: 'Ask once your account is verified', go: null }
        : v?.nextAskAt
          ? { label: `Next ask from ${dayLabel(Date.parse(v.nextAskAt))}`, go: null }
          : v && v.availablePaise > 0
            ? { label: `Request ${rupees(v.availablePaise)}`, go: 'payout' }
            : { label: 'Nothing to ask for yet', go: null };
  return { line, ...button };
}

/** A payout as its row says it: "Paid 3 Dec" with its UTR, "Asked today" on its way, or "Cancelled" with why. */
export function payoutRow(p: HostPayout, account: PayoutAccount | null, now: number) {
  if (p.status === 'paid') return { title: `Paid ${shortDay(p.at, now)}`, line: `UTR ${p.utr ?? ''}` };
  if (p.status === 'requested') return { title: `Asked ${shortDay(p.askedAt, now)}`, line: account ? `On its way to ${account.bankName} ••${account.last4}` : 'Orbit pays it by bank transfer' };
  return { title: `Cancelled ${shortDay(p.at, now)}`, line: p.reason ?? '' };
}

/** The hour Fee plan reads its plans on: the venue's first kind with a price, an hour of it. None before one is priced. */
export const sampleHour = (types: readonly StationType[]) => types.find((t) => t.price > 0) ?? null;

/**
 * The Fee plan row: "3% from players, 2% from you" ("3% out of your prices, …" with the fee included), and what the
 * venue keeps on the sample hour, if there is one.
 */
export function planLine(plan: Plan, feeIncluded: boolean, hour: StationType | null) {
  const { buyer, host } = rates(plan);
  return {
    label: `${buyer}% ${feeIncluded ? 'out of your prices' : 'from players'}, ${host}% from you`,
    note: hour ? `On a ${rupees(hour.price)} hour you keep ${rupees(onPrice(hour.price, plan, feeIncluded).gets)}` : null,
  };
}

// ---------- The mock venues' money (fixtures.ts' mockMoney, tests only): worked here before the money API landed ----------

export const WAIT = 3 * DAY; // after a booking's end, before its money can be asked for
export const WEEK = 7 * DAY; // between a venue's payout asks

export type Terms = { plan: Plan; feeIncluded: boolean };
export type Payout = { id: string; asked: number; paise: number; status: 'requested' | 'paid' | 'cancelled'; paid?: number; utr?: string; why?: string };

function offPeakAt(t: StationType, at: number): boolean {
  if (!t.offPeak) return false;
  const d = new Date(at + IST);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const weekday = d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
  return hour >= t.offPeak.from && hour < t.offPeak.to && (!t.offPeak.weekdays || weekday);
}
/**
 * What a booking cost: each 30-minute step at half its hourly price in force, for each station.
 * ponytail: no co-op price yet (the people app has the PS5's for two); add it with the slots API's booking shape.
 */
export function priceOf(t: StationType, c: Claim): number {
  let paise = 0;
  for (let at = c.start; at < c.end; at += 30 * MIN) paise += ((offPeakAt(t, at) ? t.offPeak!.price : t.price) / 2) * c.count;
  return Math.round(paise);
}

/**
 * One booking's money: its price, the buyer fee (on top, or included), and the plan's commission, on what's left after
 * an included fee (Money decision 19: ₹299 on 3% + 2% → fee ₹8.71, commission on ₹290.29). A refunded booking hands
 * its commission back and the player gets the whole price; an included fee stays the venue's cost (decision 13).
 */
export function split(t: StationType, c: Claim, terms: Terms) {
  const price = priceOf(t, c);
  return { price, ...twoPart(price, terms.plan, terms.feeIncluded, !!c.refunded) };
}

export type Sold = { t: StationType; c: Claim };
/** The first five numbers over bookings: ticket sales, commission, buyer fee you included, refunded, your earnings. */
export function numbers(sold: readonly Sold[], terms: Terms) {
  const n = { bookings: 0, sales: 0, commission: 0, included: 0, refunded: 0, earnings: 0 };
  for (const { t, c } of sold) {
    if (c.kind !== 'booking') continue; // cash walk-ins and blocks stay off Orbit
    const s = split(t, c, terms);
    n.bookings += 1;
    n.sales += s.price;
    n.commission += s.commission;
    n.included += s.included;
    n.refunded += s.refunded;
    n.earnings += s.earnings;
  }
  return n;
}

/**
 * What can be asked for now (available: earnings from bookings that ended 3 or more days ago, less paid out and less
 * what's asked for and not yet paid), what's still waiting its 3 days and when the last of it opens, and when the venue
 * may ask next: from the start of the day a week after its last ask. An ask still waiting to be paid blocks nothing more.
 */
export function balance(sold: readonly Sold[], terms: Terms, payouts: readonly Payout[], now: number) {
  let ready = 0;
  let waiting = 0;
  let opensBy = 0;
  for (const x of sold) {
    if (x.c.kind !== 'booking' || x.c.end > now) continue;
    const e = split(x.t, x.c, terms).earnings;
    if (x.c.end + WAIT <= now) ready += e;
    else {
      waiting += e;
      opensBy = Math.max(opensBy, x.c.end + WAIT);
    }
  }
  const sum = (s: Payout['status']) => payouts.filter((p) => p.status === s).reduce((a, p) => a + p.paise, 0);
  const paidOut = sum('paid');
  const asked = sum('requested');
  const last = Math.max(0, ...payouts.filter((p) => p.status !== 'cancelled').map((p) => p.asked));
  return { available: Math.max(ready - paidOut - asked, 0), waiting, opensBy, paidOut, asked, nextAsk: last ? indiaMidnight(last + WEEK) : now };
}
