import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { EventMoney } from '@orbit/contract';

import { addsUp, leadSums, payoutLine } from './lead.ts';

const money = (m: Partial<EventMoney> = {}): EventMoney => ({
  eventId: 'e',
  eventTitle: 'Open Mic Night',
  hostId: 'h',
  hostName: 'Punchline',
  endsAt: '2026-12-11T16:30:00Z',
  opensAt: '2026-12-14T16:30:00Z',
  salesPaise: 926_900,
  commissionPaise: 0,
  includedPaise: 0,
  refundedPaise: 0,
  chargePaise: 0,
  cancelledAs: null,
  earningsPaise: 926_900,
  ...m,
});

test('Open Mic Night as the board has it: sales, nothing off, Earned', () => {
  const { rows, earned } = leadSums(money());
  assert.deepEqual(
    rows.map((r) => [r.label, r.note, r.amount]),
    [
      ['Ticket sales', '', '₹9,269'],
      ['Refunded', 'None', '− ₹0'],
      ['Orbit commission', '', '− ₹0'],
    ],
  );
  assert.equal(earned, '₹9,269');
  assert.ok(addsUp(money()));
});

test('coupons are said, already off the sales, so the rows still add up', () => {
  const m = money({ salesPaise: 1_181_040, earningsPaise: 1_181_040, couponPaise: 95_760, tickets: 32 });
  assert.ok(addsUp(m));
  assert.deepEqual([leadSums(m).rows[0]!.note, leadSums(m).rows[0]!.amount, leadSums(m).earned], ['32 tickets, after ₹957.60 in coupons', '₹11,810.40', '₹11,810.40']);
  assert.equal(leadSums({ ...m, tickets: undefined }).rows[0]!.note, 'After ₹957.60 in coupons');
});

test('an included fee and a cancel charge show only when there was one, and the rows still add up', () => {
  const m = money({
    salesPaise: 100_000,
    refundedPaise: 10_000,
    commissionPaise: 2_250,
    includedPaise: 4_500,
    chargePaise: 1_000,
    cancelledAs: 'orbit',
    earningsPaise: 82_250,
  });
  assert.ok(addsUp(m));
  const { rows, earned } = leadSums(m);
  assert.deepEqual(
    rows.map((r) => r.label),
    ['Ticket sales', 'Refunded', 'Orbit commission', 'Buyer fee', 'Cancel charge'],
  );
  assert.equal(rows[4]!.note, 'Cancelled by Orbit');
  assert.equal(rows[2]!.amount, '− ₹22.50');
  assert.equal(earned, '₹822.50');
  assert.ok(!addsUp({ ...m, earningsPaise: 1 }));
});

test('the payout opens 3 days after the end; open once that day has come; nothing with no end', () => {
  assert.equal(payoutLine(money(), Date.parse('2026-12-08T00:00:00Z')), 'Opens Mon 14 Dec');
  assert.equal(payoutLine(money(), Date.parse('2026-12-15T00:00:00Z')), 'Open');
  assert.equal(payoutLine({ opensAt: null, earningsPaise: 100 }, 0), null);
});

test('a cancelled event: its charge takes Earned below nothing, the rows still add up, and no payout line shows', () => {
  const m = money({ salesPaise: 0, refundedPaise: 0, commissionPaise: 0, chargePaise: 5_000, cancelledAs: 'host', earningsPaise: -5_000 });
  assert.ok(addsUp(m));
  const { rows, earned } = leadSums(m);
  assert.deepEqual(rows.at(-1), { label: 'Cancel charge', note: 'Cancelled', amount: '− ₹50', off: true });
  assert.equal(earned, '−₹50');
  assert.equal(payoutLine(m, Date.parse('2026-12-08T00:00:00Z')), null);
});
