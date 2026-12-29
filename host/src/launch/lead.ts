// An Event lead's Money (EVENT13, plan NB31; board LeadMoney, approved 8 Dec): one event's statement from GET
// /events/:id/money (API1's EventMoney). Only the server's amounts, never a rate (EventMoney has no plan); the rows less
// what came off them make Earned exactly. Never Request, the bank or the fee plan: an Admin asks. Pure, for node:test.
import { type EventMoney, indiaDay } from '@orbit/contract';

import { inr, ticketCount } from './cancel.ts';

export type Sum = { label: string; note: string; amount: string; off: boolean };

/** How it adds up: sales, then refunds and the commission (shown even at nothing, as the board does), an included
 * buyer fee and a cancel's charge only when there was one, to Earned. */
export function leadSums(m: EventMoney): { rows: Sum[]; earned: string } {
  const off = (label: string, note: string, paise: number): Sum => ({
    label,
    note,
    amount: `− ${inr(paise)}`,
    off: true,
  });
  return {
    rows: [
      {
        label: 'Ticket sales',
        note: m.couponPaise ? `${m.tickets ? `${ticketCount(m.tickets)}, after` : 'After'} ${inr(m.couponPaise)} in coupons` : '', // EVENT19: already off the sales
        amount: inr(m.salesPaise),
        off: false,
      },
      off('Refunded', m.refundedPaise ? '' : 'None', m.refundedPaise),
      off('Orbit commission', '', m.commissionPaise),
      ...(m.includedPaise ? [off('Buyer fee', 'Out of the ticket prices', m.includedPaise)] : []),
      ...(m.chargePaise ? [off('Cancel charge', m.cancelledAs === 'orbit' ? 'Cancelled by Orbit' : 'Cancelled', m.chargePaise)] : []),
    ],
    earned: inr(m.earningsPaise),
  };
}

/** The statement holds: sales less what came off is what the server says was earned. */
export const addsUp = (m: EventMoney) => m.salesPaise - m.refundedPaise - m.commissionPaise - m.includedPaise - m.chargePaise === m.earningsPaise;

/** The payout's line: when it opens (3 days after the end), or open; null with no end set yet, or nothing earned. */
export const payoutLine = (m: Pick<EventMoney, 'opensAt' | 'earningsPaise'>, now: number) =>
  !m.opensAt || m.earningsPaise <= 0 ? null : Date.parse(m.opensAt) > now ? `Opens ${indiaDay(m.opensAt)}` : 'Open';
