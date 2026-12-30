// Money (hq-canvas/Money.dc.html): what buyers paid, a day and this week, and the money queues. Amounts are paise.
// Failed webhooks has no count in the dashboard yet, so it's left out.
import type { DashboardStats } from '@orbit/contract';
import { rupees, rupeesWhole, whole } from '@orbit/mobile/format';

import type { SectionModel } from './model.ts';
import { drawn, factsBlock, last14 } from './parts.ts';

export const FEES = '3%+2% · 5%'; // the two fee plans a host picks from (Fees page)

export function money(d: DashboardStats): SectionModel {
  const { revenue, bookings, waiting } = d;
  const asks = waiting?.refundAsks;
  const refunds = waiting?.refunds;
  const payouts = waiting?.payouts;
  const accounts = waiting?.payoutAccounts;
  const paidToday = revenue?.today ?? revenue?.days?.at(-1)?.count; // the last day is today's
  const today = paidToday === undefined ? null : `${rupeesWhole(paidToday)} today`;
  return {
    ...(revenue && {
      hero: { value: rupeesWhole(revenue.week), sub: `Paid this week · ${rupeesWhole(revenue.orbitWeek)} in fees`, change: { now: revenue.week, last: revenue.prevWeek } },
    }),
    ...(revenue && drawn(revenue.days) && {
      graph: {
        title: 'Paid a day',
        ...(today && { right: { text: today } }),
        days: last14(revenue.days),
        show: rupeesWhole,
        label: 'Rupees paid a day for the last 14 days',
      },
    }),
    blocks: factsBlock('To do', [
      asks !== undefined && { value: whole(asks), key: 'Refund asks', words: 'to answer' },
      refunds !== undefined && { value: whole(refunds), key: 'Refunds', words: 'failed' },
      payouts !== undefined && { value: whole(payouts), key: 'Payouts', words: 'asked' },
      accounts !== undefined && { value: whole(accounts), key: 'Payout accounts', words: 'to check' },
    ]),
    pages: {
      ...(revenue && { Payments: rupees(revenue.week) }),
      ...(bookings && { 'Bookings and tickets': whole(bookings.week) }),
      ...(refunds !== undefined && { Refunds: `${asks ? `${whole(asks)} to answer · ` : ''}${whole(refunds)} failed` }),
      ...(payouts !== undefined && { Payouts: `${whole(payouts)} asked` }),
      ...(accounts !== undefined && { 'Payout accounts': `${whole(accounts)} to check` }),
      Fees: FEES,
    },
  };
}
