import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TeamEvent } from '@orbit/contract';

import { ARM_FOR, ARM_WAIT, buyersGroup, canCancel, cancelLabel, canSend, capacityOf, doneGroup, factsLine, hostRefunds, inr, soldLine, tapCancel, ticketRow, todayCount } from './cancel.ts';

// The Late Show on the board: 86 tickets, ₹38,114 in prices, the 5% buyer fee on top.
const paid = { tickets: 86, pricesPaise: 3_811_400, buyerFeesPaise: 190_570, backPaise: 4_001_970 };
const paise = (s: string) => Math.round(Number(s.replace(/[₹,]/g, '')) * 100);

// Every row's amount added up must be the total the server sends back.
const addsUp = (g: ReturnType<typeof buyersGroup>, back: number) => {
  assert.ok(g?.total);
  assert.equal(paise(g.total.amount), back);
  assert.equal(g.rows.reduce((n, r) => n + paise(r.amount), 0), back);
};

test('ticket prices plus buyer fees are what buyers get back', () => {
  const g = buyersGroup(paid);
  addsUp(g, paid.backPaise);
  assert.deepEqual(g!.total, { label: 'Buyers get back', note: 'Every ticket in full', amount: '₹40,019.70' });
  assert.equal(g!.rows[0]!.note, '86 tickets');
  assert.equal(doneGroup(paid, 86).total!.amount, '₹40,019.70');
});

test('a host that includes the fee: no fee row, prices are what goes back', () => {
  const incl = { tickets: 1, pricesPaise: 49_900, buyerFeesPaise: 0, backPaise: 49_900 };
  const g = buyersGroup(incl);
  addsUp(g, incl.backPaise);
  assert.deepEqual(g!.rows.map((r) => r.label), ['Ticket prices']);
  assert.equal(g!.rows[0]!.note, '1 ticket');
  assert.equal(doneGroup(incl, 1).total!.note, 'Every ticket in full');
});

test('a free event: no money rows, Cancel event, and every ticket counted as cancelled', () => {
  const free = { tickets: 0, pricesPaise: 0, buyerFeesPaise: 0, backPaise: 0 };
  assert.equal(buyersGroup(free), null);
  assert.equal(cancelLabel(false, 0), 'Cancel event');
  assert.deepEqual(doneGroup(free, 25), { rows: [{ label: 'Tickets cancelled', note: 'Every holder told, with your reason', amount: '25' }], total: null });
});

test('a mixed event: free tickets are cancelled too, only the paid ones go back', () => {
  const mixed = { tickets: 10, pricesPaise: 299_000, buyerFeesPaise: 14_950, backPaise: 313_950 };
  addsUp(buyersGroup(mixed), mixed.backPaise);
  assert.equal(buyersGroup(mixed)!.rows[0]!.note, '10 tickets');
  assert.equal(doneGroup(mixed, 30).rows[0]!.amount, '30');
});

test('two taps: a double tap does nothing more, a second tap cancels, a late one arms again', () => {
  const t = 1_000_000;
  assert.deepEqual(tapCancel(null, t), { armedAt: t, fire: false });
  assert.deepEqual(tapCancel(t, t + ARM_WAIT - 1), { armedAt: t, fire: false });
  assert.deepEqual(tapCancel(t, t + ARM_WAIT), { armedAt: null, fire: true });
  assert.deepEqual(tapCancel(t, t + ARM_FOR), { armedAt: t + ARM_FOR, fire: false });
});

test('+N today only when the last day is today in India', () => {
  const now = Date.parse('2026-12-10T20:00:00Z'); // 1:30 AM on 11 Dec in India
  assert.equal(todayCount([{ day: '2026-12-10', tickets: 4 }, { day: '2026-12-11', tickets: 9 }], now), 9);
  assert.equal(todayCount([{ day: '2026-12-10', tickets: 4 }], now), 0);
  assert.equal(todayCount([], now), 0);
});

test('capacity only when every type has a limit', () => {
  assert.equal(capacityOf([{ id: 'a', name: 'A', sold: 1, quantity: 40 }, { id: 'b', name: 'B', sold: 2, quantity: 60 }]), 100);
  assert.equal(capacityOf([{ id: 'a', name: 'A', sold: 1, quantity: 40 }, { id: 'b', name: 'Door', sold: 2, quantity: null }]), null);
  assert.equal(capacityOf([]), null);
});

test('rupees with paise only when there are some', () => {
  assert.equal(inr(3_811_400), '₹38,114');
  assert.equal(inr(190_570), '₹1,905.70');
  assert.equal(inr(5), '₹0.05');
  assert.equal(inr(-100), '−₹1');
});

test('Cancel stays off with no reason, and says what it refunds', () => {
  assert.equal(canSend(''), false);
  assert.equal(canSend('   \n'), false);
  assert.equal(canSend('The venue flooded'), true);
  assert.equal(cancelLabel(false, paid.backPaise), 'Cancel and refund ₹40,019.70');
  assert.equal(cancelLabel(true, paid.backPaise), 'Tap again to cancel');
});

test('Cancel event shows on a published event that has not ended', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const later = '2026-12-12T18:00:00Z';
  assert.equal(canCancel({ status: 'published', endsAt: later }, now), true);
  assert.equal(canCancel({ status: 'published', endsAt: null }, now), true);
  assert.equal(canCancel({ status: 'draft', endsAt: later }, now), false);
  assert.equal(canCancel({ status: 'cancelled', endsAt: later }, now), false);
  assert.equal(canCancel({ status: 'published', endsAt: '2026-12-10T12:00:00Z' }, now), false);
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
