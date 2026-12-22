import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TeamEvent } from '@orbit/contract';

import { buyersGroup, canCancel, cancelLabel, canSend, doneGroup, factsLine, hostRefunds, inr, soldLine, ticketRow } from './cancel.ts';

// The Late Show on the board: 86 tickets, ₹38,114 in prices, the 5% buyer fee on top.
const paid = { tickets: 86, pricesPaise: 3_811_400, buyerFeesPaise: 190_570, backPaise: 4_001_970 };
const paise = (s: string) => Math.round(Number(s.replace(/[₹,]/g, '')) * 100);

test('ticket prices plus buyer fees are what buyers get back, before and after', () => {
  for (const g of [buyersGroup(paid), doneGroup(paid)]) assert.equal(g.sumPaise, paid.backPaise);
  const g = buyersGroup(paid);
  assert.equal(paise(g.rows[0]!.amount) + paise(g.rows[1]!.amount), paise(g.total.amount));
  assert.deepEqual(g.total, { label: 'Buyers get back', note: 'Every ticket in full', amount: '₹40,019.70' });
  assert.equal(g.rows[0]!.note, '86 tickets');
  assert.equal(buyersGroup({ tickets: 1, pricesPaise: 0, buyerFeesPaise: 0, backPaise: 0 }).rows[0]!.note, '1 ticket');
});

test('rupees with paise only when there are some', () => {
  assert.equal(inr(3_811_400), '₹38,114');
  assert.equal(inr(190_570), '₹1,905.70');
  assert.equal(inr(5), '₹0.05');
  assert.equal(inr(-100), '−₹1');
});

test('Cancel stays off with no reason, and asks for a second tap', () => {
  assert.equal(canSend(''), false);
  assert.equal(canSend('   \n'), false);
  assert.equal(canSend('The venue flooded'), true);
  assert.equal(cancelLabel(false, paid.backPaise), 'Cancel and refund ₹40,019.70');
  assert.equal(cancelLabel(true, paid.backPaise), 'Tap again to cancel');
});

test('Cancel event shows for an Admin on a published event that has not ended', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const later = '2026-12-12T18:00:00Z';
  assert.equal(canCancel(true, { status: 'published', endsAt: later }, now), true);
  assert.equal(canCancel(true, { status: 'published', endsAt: null }, now), true);
  assert.equal(canCancel(false, { status: 'published', endsAt: later }, now), false);
  assert.equal(canCancel(true, { status: 'draft', endsAt: later }, now), false);
  assert.equal(canCancel(true, { status: 'cancelled', endsAt: later }, now), false);
  assert.equal(canCancel(true, { status: 'published', endsAt: '2026-12-10T12:00:00Z' }, now), false);
});

test('the page lines', () => {
  const e = {
    status: 'published', startsAt: '2026-12-12T16:00:00Z', endsAt: '2026-12-12T18:00:00Z', publishedAt: '2026-11-25T06:00:00Z',
    place: { venue: 'Punchline Studio' }, online: false,
  } as unknown as TeamEvent;
  const types = [
    { id: 'a', name: 'Early bird', sold: 40, quantity: 40 },
    { id: 'b', name: 'General', sold: 38, quantity: 60 },
    { id: 'c', name: 'Front row', sold: 8, quantity: 20 },
  ];
  const tickets = [{ pricePaise: 29_900 }, { pricePaise: 49_900 }, { pricePaise: 89_900 }].map((t) => ({ ...t, salesStartAt: null, salesEndAt: null })) as never;
  assert.equal(soldLine(e, types, tickets, Date.parse('2026-12-10T12:00:00Z')), 'Sold of 120 · Filling fast');
  assert.equal(soldLine(e, [{ id: 'a', name: 'Free', sold: 3, quantity: null }], [], Date.parse('2026-12-10T12:00:00Z')), 'Sold · Registration open');
  assert.equal(factsLine(e), 'Sat 12 Dec · 9:30 PM · Punchline Studio');
  assert.deepEqual(ticketRow(types[0]!, 29_900), { price: '₹299 · sold out', value: '40 of 40', share: 1 });
  assert.deepEqual(ticketRow({ id: 'd', name: 'Door', sold: 12, quantity: null }, 0), { price: 'Free', value: '12', share: null });
});

test('the refund pill counts only the asks that are the host’s to answer', () => {
  const ask = (status: string, decides: string | null) => ({ status, decides }) as never;
  assert.equal(hostRefunds([ask('open', 'host'), ask('open', 'orbit'), ask('approved', null), ask('open', 'host')]), 2);
});
