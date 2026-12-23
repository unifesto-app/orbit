import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RefundAsk } from '@orbit/contract';

import { ARM_FOR, ARM_WAIT, hostRefunds, tapCancel } from './cancel.ts';
import { askedAt, canDecline, doneRows, heading, ifRows, indiaAt, initials, queue, refundLabel, whoLine, whose } from './refund.ts';

const paise = (s: string) => Math.round(Number(s.replace(/[₹,]/g, '').replace('−', '-')) * 100);
const NOW = Date.parse('2026-12-08T13:00:00Z'); // Tue 8 Dec, 6:30 PM in India

// An ask as the API builds it (refund-requests.ts asksWhere) from a sale: amountPaise = paid − buyer fee (backOf);
// earningsPaise = price − commission − any fee the host included (saleMoney, nothing refunded yet).
function askOf(o: { price: number; feeBps: number; commissionBps: number; feeIncluded: boolean }, over: Partial<RefundAsk> = {}): RefundAsk {
  const fee = Math.round((o.price * o.feeBps) / 10_000);
  const commission = Math.round((o.price * o.commissionBps) / 10_000);
  const paid = o.feeIncluded ? o.price : o.price + fee;
  return {
    id: 'a1', bookingId: 'b1', eventId: 'e1', eventTitle: 'The Late Show', startsAt: '2026-12-12T16:00:00Z', hostId: 'h1', hostName: 'Punchline',
    buyerName: 'Ananya Iyer', ticketTypeName: 'General', quantity: 1, paidPaise: paid, amountPaise: paid - fee,
    earningsPaise: o.price - commission - (o.feeIncluded ? fee : 0), reason: 'Can’t make it, a work trip came up. Sorry!', status: 'open', decides: 'host',
    hostUntil: '2026-12-11T12:42:00Z', answer: null, decidedAs: null, decidedAt: null, createdAt: '2026-12-08T12:42:00Z', ...over,
  };
}
const EARNED = 3_811_400; // The Late Show's earnings on the board

test('5% + 0%, fee on top: they get the price back, earnings lose the price (the board)', () => {
  const a = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: false });
  const [back, earn, until] = ifRows(a, EARNED, NOW);
  assert.deepEqual(back, { label: 'Ananya gets back', note: '₹523.95 paid − ₹24.95 buyer fee', amount: '₹499' });
  assert.deepEqual(earn, { label: 'Your earnings from it', note: '₹38,114 − ₹499', amount: '₹37,615' });
  assert.equal(paise(back!.note.split(' paid − ')[0]!) - paise(back!.note.split(' paid − ')[1]!.replace(' buyer fee', '')), paise(back!.amount));
  assert.deepEqual(until, { label: 'Decide by', note: 'Then Orbit decides', amount: 'Fri 11 Dec, 6:12 PM' });
});

test('3% + 2%, fee on top: the price back, earnings lose the price less the commission', () => {
  const a = askOf({ price: 49_900, feeBps: 300, commissionBps: 200, feeIncluded: false });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.equal(back!.amount, '₹499');
  assert.equal(back!.note, '₹513.97 paid − ₹14.97 buyer fee');
  assert.equal(earn!.note, '₹38,114 − ₹489.02');
  assert.equal(paise(earn!.amount), EARNED - 48_902);
});

test('fee included: the price less the fee in it back, earnings lose the same', () => {
  const a = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: true });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.equal(back!.amount, '₹474.05');
  assert.equal(back!.note, '₹499 paid − ₹24.95 buyer fee');
  assert.equal(earn!.note, '₹38,114 − ₹474.05');
  assert.equal(paise(earn!.amount), EARNED - 47_405);
});

test('without the event’s Money entry, the ticket’s own earnings go to ₹0', () => {
  const a = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: false });
  assert.deepEqual(ifRows(a, null, NOW)[1], { label: 'Your earnings from it', note: '₹499 − ₹499', amount: '₹0' });
});

test('past hostUntil, or Orbit’s, reads With Orbit; answered, nobody decides', () => {
  const a = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: false });
  assert.equal(whose(a, NOW), 'host');
  const late = Date.parse(a.hostUntil);
  assert.equal(whose(a, late), 'orbit');
  assert.equal(ifRows(a, EARNED, late)[2]!.label, 'With Orbit');
  assert.equal(heading(a, late), 'If Orbit refunds');
  assert.equal(whose({ ...a, decides: 'orbit' }, NOW), 'orbit');
  const done = { ...a, status: 'approved' as const, decides: null };
  assert.equal(whose(done, NOW), null);
  assert.equal(heading(done, NOW), 'Refunded');
  assert.equal(whose({ ...a, status: 'declined', decides: null }, NOW), null);
  assert.equal(hostRefunds([a, { ...a, decides: 'orbit' }, done]), 1);
});

test('Refunded keeps the numbers as answered; Declined keeps the ticket', () => {
  const a = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: false });
  // The API's answer: approved, earnings already ₹0 (saleMoney undoes the sale).
  const after = { ...a, status: 'approved' as const, decides: null, earningsPaise: 0 };
  const [back, earn] = doneRows(after, { ask: a, eventEarnings: EARNED });
  assert.deepEqual(back, { label: 'Ananya gets back', note: 'Banks take 5 to 7 working days', amount: '₹499' });
  assert.equal(earn!.amount, '₹37,615');
  assert.equal(doneRows(after, null).length, 1);
  assert.equal(doneRows({ ...a, status: 'declined', decides: null }, null)[0]!.amount, 'Keeps the ticket');
});

test('Decide by and when asked read in India time across midnight', () => {
  // 18:42 UTC on 11 Dec is 12:12 AM on Sat 12 Dec in India.
  assert.equal(indiaAt('2026-12-11T18:42:00Z'), 'Sat 12 Dec, 12:12 AM');
  // Asked 11:50 PM on the 8th, read 12:10 AM on the 9th: yesterday.
  assert.equal(askedAt('2026-12-08T18:20:00Z', Date.parse('2026-12-08T18:40:00Z')), 'Yesterday, 11:50 PM');
  assert.equal(askedAt('2026-12-08T18:40:00Z', Date.parse('2026-12-09T05:00:00Z')), 'Today, 12:10 AM');
  assert.equal(askedAt('2026-12-06T10:00:00Z', NOW), 'Sun 6 Dec, 3:30 PM');
});

test('the queue: the host’s first, soonest Decide by first; answered ones out', () => {
  const base = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: false });
  const list = [
    { ...base, id: 'orbit', decides: 'orbit' as const },
    { ...base, id: 'later', hostUntil: '2026-12-11T14:00:00Z' },
    { ...base, id: 'soon', hostUntil: '2026-12-10T14:00:00Z' },
    { ...base, id: 'done', status: 'approved' as const, decides: null },
  ];
  assert.deepEqual(queue(list, NOW).map((a) => a.id), ['soon', 'later', 'orbit']);
});

test('lines and labels', () => {
  const a = askOf({ price: 49_900, feeBps: 500, commissionBps: 0, feeIncluded: false });
  assert.equal(whoLine(a), 'Ananya Iyer · General, 1 ticket · The Late Show');
  assert.equal(whoLine({ ...a, buyerName: null, quantity: 2 }), 'The buyer · General, 2 tickets · The Late Show');
  assert.equal(initials(a), 'AI');
  assert.equal(refundLabel(false, a), 'Refund ₹499');
  assert.equal(refundLabel(true, a), 'Tap again to refund');
  assert.equal(canDecline('  no'), false);
  assert.equal(canDecline('Sold out, no swaps'), true);
});

test('two taps, with the double-tap guard (cancel.ts)', () => {
  const t1 = tapCancel(null, 0);
  assert.equal(t1.fire, false);
  assert.equal(tapCancel(t1.armedAt, ARM_WAIT - 1).fire, false);
  assert.equal(tapCancel(t1.armedAt, ARM_WAIT).fire, true);
  assert.equal(tapCancel(t1.armedAt, ARM_FOR).fire, false);
});
