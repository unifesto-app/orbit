import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type FeePlan, feeTerms, type RefundAsk } from '@orbit/contract';

import { ARM_FOR, ARM_WAIT, hostRefunds } from './cancel.ts';
import { askedAt, backNote, canDecline, doneRows, firstName, heading, ifRows, indiaAt, initials, nextOf, pick, queue, refundLabel, tap, whoLine, whose } from './refund.ts';

const paise = (s: string) => Math.round(Number(s.replace(/[₹,]/g, '').replace('−', '-')) * 100);
const NOW = Date.parse('2026-12-08T13:00:00Z'); // Tue 8 Dec, 6:30 PM in India

// An ask as the API builds it (refund-requests.ts asksWhere) from a sale on checkout's sums (contract feeTerms):
// amountPaise = paid − buyer fee − refunded before (backOf); earningsPaise = price − commission − any fee the host
// included − refunded (saleMoney).
function askOf(o: { price: number; plan: FeePlan; included: boolean; quantity?: number; before?: number }, over: Partial<RefundAsk> = {}): RefundAsk {
  const q = o.quantity ?? 1;
  const f = feeTerms(o.price, q, o.plan, o.included);
  const before = o.before ?? 0;
  const price = o.price * q;
  const undone = Math.min(before, price);
  const commission = f.commissionPaise - Math.round((f.commissionPaise * undone) / price);
  const included = o.included ? f.buyerFeePaise - Math.round((f.buyerFeePaise * undone) / price) : 0;
  return {
    id: 'a1', bookingId: 'b1', eventId: 'e1', eventTitle: 'The Late Show', startsAt: '2026-12-12T16:00:00Z', hostId: 'h1', hostName: 'Punchline',
    buyerName: 'Ananya Iyer', ticketTypeName: 'General', quantity: q, paidPaise: f.amountPaise, amountPaise: f.amountPaise - f.buyerFeePaise - before,
    earningsPaise: price - commission - included - undone, buyerFeePaise: f.buyerFeePaise, refundedBeforePaise: before,
    reason: 'Can’t make it, a work trip came up. Sorry!', status: 'open', decides: 'host',
    hostUntil: '2026-12-11T12:42:00Z', answer: null, decidedAs: null, decidedAt: null, createdAt: '2026-12-08T12:42:00Z', ...over,
  };
}
const EARNED = 3_811_400; // The Late Show's earnings on the board
// The note's figures add up to the amount: paid − each part.
const addsUp = (r: { note: string; amount: string }) => {
  const [paid, ...less] = r.note.split(' − ').map((x) => paise(x.split(' ')[0]!));
  assert.equal(paid! - less.reduce((n, x) => n + x, 0), paise(r.amount));
};

test('5% + 0%, fee on top: they get the price back, earnings lose the price (the board)', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: false });
  const [back, earn, until] = ifRows(a, EARNED, NOW);
  assert.deepEqual(back, { label: 'Ananya gets back', note: '₹523.95 paid − ₹24.95 buyer fee', amount: '₹499' });
  addsUp(back!);
  assert.deepEqual(earn, { label: 'Your earnings from it', note: '₹38,114 − ₹499', amount: '₹37,615' });
  assert.deepEqual(until, { label: 'Decide by', note: 'Then Orbit decides', amount: 'Fri 11 Dec, 6:12 PM' });
});

test('3% + 2%, fee on top: the price back, earnings lose the price less the commission', () => {
  const a = askOf({ price: 49_900, plan: '3+2', included: false });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.deepEqual([back!.note, back!.amount], ['₹513.97 paid − ₹14.97 buyer fee', '₹499']);
  assert.equal(earn!.note, '₹38,114 − ₹489.02');
  assert.equal(paise(earn!.amount), EARNED - 48_902);
});

test('5% + 0%, fee included: ₹475.24 back, the ₹23.76 fee kept; earnings lose the same', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: true });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.deepEqual([back!.note, back!.amount], ['₹499 paid − ₹23.76 buyer fee', '₹475.24']);
  addsUp(back!);
  assert.equal(earn!.note, '₹38,114 − ₹475.24');
});

test('3% + 2%, fee included: ₹484.47 back; earnings lose ₹474.78 (the price less the fee and the commission)', () => {
  const a = askOf({ price: 49_900, plan: '3+2', included: true });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.deepEqual([back!.note, back!.amount], ['₹499 paid − ₹14.53 buyer fee', '₹484.47']);
  assert.equal(earn!.note, '₹38,114 − ₹474.78');
  assert.equal(paise(earn!.amount), EARNED - 47_478);
});

test('partly refunded before: the note names it; an older API words it neutrally', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: false, before: 10_000 });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.deepEqual([back!.note, back!.amount], ['₹523.95 paid − ₹24.95 buyer fee − ₹100 refunded before', '₹399']);
  addsUp(back!);
  assert.equal(earn!.note, '₹38,114 − ₹399');
  const { buyerFeePaise: _f, refundedBeforePaise: _r, ...old } = a;
  assert.equal(backNote(old), '₹523.95 paid − ₹124.95 fee and earlier refunds');
  addsUp({ note: backNote(old), amount: back!.amount });
});

test('two tickets on one ask: both prices back, both fees kept', () => {
  const a = askOf({ price: 49_900, plan: '3+2', included: false, quantity: 2 });
  const [back, earn] = ifRows(a, EARNED, NOW);
  assert.deepEqual([back!.note, back!.amount], ['₹1,027.94 paid − ₹29.94 buyer fee', '₹998']);
  assert.equal(earn!.note, '₹38,114 − ₹978.04');
  assert.equal(whoLine(a), 'Ananya Iyer · General, 2 tickets · The Late Show');
});

test('Money not read again: no earnings row, never an old figure', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: false });
  assert.deepEqual(ifRows(a, null, NOW).map((r) => r.label), ['Ananya gets back', 'Decide by']);
});

test('past hostUntil, or Orbit’s, reads If Orbit refunds with no Decide by; answered, nobody decides', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: false });
  assert.equal(whose(a, NOW), 'host');
  const late = Date.parse(a.hostUntil);
  assert.equal(whose(a, late), 'orbit');
  assert.deepEqual(ifRows(a, EARNED, late).map((r) => r.label), ['Ananya gets back', 'Your earnings from it']);
  assert.equal(heading(a, late), 'If Orbit refunds');
  assert.equal(whose({ ...a, decides: 'orbit' }, NOW), 'orbit');
  const done = { ...a, status: 'approved' as const, decides: null };
  assert.equal(whose(done, NOW), null);
  assert.equal(heading(done, NOW), 'Refunded');
  assert.equal(whose({ ...a, status: 'declined', decides: null }, NOW), null);
  assert.equal(hostRefunds([a, { ...a, decides: 'orbit' }, done]), 1);
});

test('Refunded: earnings after from Money read again (the ticket already off); Declined keeps the ticket', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: false });
  const after = { ...a, status: 'approved' as const, decides: null, earningsPaise: 0 };
  const [back, earn] = doneRows(after, a.earningsPaise, EARNED - a.earningsPaise);
  assert.deepEqual(back, { label: 'Ananya gets back', note: 'Banks take 5 to 7 working days', amount: '₹499' });
  assert.deepEqual([earn!.note, earn!.amount], ['₹38,114 − ₹499', '₹37,615']);
  assert.equal(doneRows(after, null, EARNED).length, 1); // answered elsewhere
  assert.equal(doneRows(after, a.earningsPaise, null).length, 1); // Money not read again
  assert.deepEqual(doneRows({ ...a, status: 'declined', decides: null }, null, null)[0], { label: 'Ananya', note: 'Told, with your reason', amount: 'Keeps the ticket' });
});

test('a second ask on the same event: earnings after the first come off the second', () => {
  const one = askOf({ price: 49_900, plan: '5+0', included: false });
  const two = askOf({ price: 49_900, plan: '5+0', included: false }, { id: 'a2', buyerName: 'Rohan Rao' });
  const afterFirst = EARNED - one.earningsPaise; // Money read again after the first approve
  assert.deepEqual(ifRows(two, afterFirst, NOW)[1], { label: 'Your earnings from it', note: '₹37,615 − ₹499', amount: '₹37,116' });
  const list = [{ ...one, status: 'approved' as const, decides: null }, two];
  assert.equal(nextOf(list, list[0]!, NOW)?.id, 'a2');
  assert.equal(nextOf(list, two, NOW), undefined);
});

test('the pin: the ask shown stays when the queue reorders across hostUntil', () => {
  const base = askOf({ price: 49_900, plan: '5+0', included: false });
  const list = [
    { ...base, id: 'soon', hostUntil: '2026-12-08T13:00:01Z' },
    { ...base, id: 'later', hostUntil: '2026-12-11T14:00:00Z' },
  ];
  assert.equal(pick(list, null, NOW)!.id, 'soon');
  const past = NOW + 2000; // 'soon' is Orbit's now, so the queue puts 'later' first
  assert.deepEqual(queue(list, past).map((a) => a.id), ['later', 'soon']);
  assert.equal(pick(list, 'soon', past)!.id, 'soon');
  assert.equal(pick(list, 'gone', past)!.id, 'later');
});

test('the queue: the host’s first, soonest Decide by first; answered ones out', () => {
  const base = askOf({ price: 49_900, plan: '5+0', included: false });
  const list = [
    { ...base, id: 'orbit', decides: 'orbit' as const },
    { ...base, id: 'later', hostUntil: '2026-12-11T14:00:00Z' },
    { ...base, id: 'soon', hostUntil: '2026-12-10T14:00:00Z' },
    { ...base, id: 'done', status: 'approved' as const, decides: null },
  ];
  assert.deepEqual(queue(list, NOW).map((a) => a.id), ['soon', 'later', 'orbit']);
});

test('arming is per ask and per button: a second tap on another ask arms it, never answers it', () => {
  const one = tap(null, 'a1', 'approve', 0);
  assert.deepEqual([one.fire, one.armed], [false, { id: 'a1', what: 'approve', at: 0 }]);
  assert.equal(tap(one.armed, 'a1', 'approve', ARM_WAIT - 1).armed, one.armed); // the double-tap guard keeps it as it was
  assert.equal(tap(one.armed, 'a1', 'approve', ARM_WAIT).fire, true);
  const other = tap(one.armed, 'a2', 'approve', ARM_WAIT);
  assert.deepEqual([other.fire, other.armed], [false, { id: 'a2', what: 'approve', at: ARM_WAIT }]);
  assert.equal(tap(one.armed, 'a1', 'decline', ARM_WAIT).fire, false);
  assert.equal(tap(one.armed, 'a1', 'approve', ARM_FOR).fire, false);
});

test('Decide by and when asked read in India time across midnight', () => {
  // 18:42 UTC on 11 Dec is 12:12 AM on Sat 12 Dec in India.
  assert.equal(indiaAt('2026-12-11T18:42:00Z'), 'Sat 12 Dec, 12:12 AM');
  // Asked 11:50 PM on the 8th, read 12:10 AM on the 9th: yesterday.
  assert.equal(askedAt('2026-12-08T18:20:00Z', Date.parse('2026-12-08T18:40:00Z')), 'Yesterday, 11:50 PM');
  assert.equal(askedAt('2026-12-08T18:40:00Z', Date.parse('2026-12-09T05:00:00Z')), 'Today, 12:10 AM');
  assert.equal(askedAt('2026-12-06T10:00:00Z', NOW), 'Sun 6 Dec, 3:30 PM');
});

test('names, labels and Why', () => {
  const a = askOf({ price: 49_900, plan: '5+0', included: false });
  assert.equal(whoLine({ ...a, buyerName: null }), 'The buyer · General, 1 ticket · The Late Show');
  assert.deepEqual([firstName({ buyerName: null }), firstName({ buyerName: '  ' }), firstName(a)], ['The buyer', 'The buyer', 'Ananya']);
  assert.deepEqual([initials(a), initials({ buyerName: null }), initials({ buyerName: '😀 Kiran' })], ['AI', '?', '😀K']);
  assert.equal(refundLabel(false, a), 'Refund ₹499');
  assert.equal(refundLabel(true, a), 'Tap again to refund');
  assert.equal(canDecline('  no'), false);
  assert.equal(canDecline('Sold out, no swaps'), true);
});
