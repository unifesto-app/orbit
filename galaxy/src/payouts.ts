import { type EventEarnings, type Payouts, PAYOUTS_MAX, type VenueEarnings } from "@orbit/contract";

// The Payouts page's sums (HQ30), in whole paise. Pure.

type Pot = EventEarnings | VenueEarnings;

/** A row's amounts, what comes off below 0: sales, commission, refunded and charge add up to `earnings`; that with waiting,
 * paidOut and toPay to `left`. The commission has a fee the host put in the price in it. */
export const moneyOf = (e: Pot) => ({
  sales: e.salesPaise,
  commission: -(e.commissionPaise + e.includedPaise),
  refunded: -e.refundedPaise,
  charge: -("chargePaise" in e ? (e.chargePaise ?? 0) : 0),
  earnings: e.earningsPaise,
  waiting: -("waitingPaise" in e ? e.waitingPaise : 0),
  paidOut: -e.paidOutPaise,
  toPay: -e.requestedPaise,
  left: e.availablePaise,
});

const DAY = 24 * 3600_000;
const IST = 330 * 60_000;
/** The last 7 India days, today in them: the Dashboard's week (api/src/analytics.ts weeksOf). */
const weekStart = (now: number) => (Math.floor((now + IST) / DAY) - 6) * DAY - IST;
const total = (all: number[]) => all.reduce((n, x) => n + x, 0);

/** The three numbers. What's to pay and what's left come from the earnings, which the API sums over every payout; the
 * payouts themselves are the newest PAYOUTS_MAX, so `capped` says a count of them isn't the total. What's left counts
 * each event and venue from 0: one below 0 is said in `below`, never taken off another host's money. */
export function payoutTotals({ payouts, earnings, venues }: Pick<Payouts, "payouts" | "earnings" | "venues">, now: number) {
  const pots: Pot[] = [...earnings, ...venues];
  const some = (e: Pot) => e.availablePaise > 0;
  const below = pots.filter((e) => e.availablePaise < 0);
  const paid = payouts.filter((p) => p.status === "paid" && Date.parse(p.at) >= weekStart(now));
  return {
    capped: payouts.length >= PAYOUTS_MAX,
    toPay: { paise: total(pots.map((e) => e.requestedPaise)), payouts: payouts.filter((p) => p.status === "requested").length },
    left: { paise: total(pots.filter(some).map((e) => e.availablePaise)), events: earnings.filter(some).length, venues: venues.filter(some).length },
    below: { paise: -total(below.map((e) => e.availablePaise)), pots: below.length },
    paidWeek: { paise: total(paid.map((p) => p.amountPaise)), payouts: paid.length },
  };
}
