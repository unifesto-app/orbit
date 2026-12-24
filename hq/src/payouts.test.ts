import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type EventEarnings, feeTerms, type PayoutRow, type Payouts, type RefundAsk, type RefundRow, type VenueEarnings } from '@orbit/contract';

import { saleMoney, sumLines } from './money.ts';
import {
  accountWords,
  answerRefusal,
  askLines,
  askNote,
  askRow,
  askTitle,
  askWrite,
  canSettle,
  cancelPayoutWrite,
  earningLines,
  earningsHead,
  lost,
  made,
  mayHaveGone,
  newPayoutWrite,
  paidWrite,
  payLine,
  payoutAmount,
  payoutButton,
  payoutGroups,
  payoutLine,
  payoutPots,
  payoutRow,
  payTitle,
  refundRow,
  retryRefusal,
  retryWrite,
  settleRefusal,
  utrOk,
} from './payouts.ts';

// ---------- A refund ask, made as the API makes it ----------

// A sale's terms from contract's feeTerms, as the API freezes them on the payment.
type Sale = ReturnType<typeof feeTerms> & { quantity: number; unitPricePaise: number };
const sale = (unit: number, quantity: number, plan: '3+2' | '5+0', included: boolean): Sale => ({ ...feeTerms(unit, quantity, plan, included), quantity, unitPricePaise: unit });

// refund-requests.ts asksWhere for an open ask: amountPaise = max(0, paid − buyer fee − refunded before) (its backOf),
// earningsPaise = saleMoney(payment, refunds so far).earnings, refundedBeforePaise = refunded so far.
function apiAsk(s: Sale, before = 0): RefundAsk {
  return {
    id: 'a1', bookingId: 'b1', eventId: 'e1', eventTitle: 'Lakeside Jazz', startsAt: '2026-12-29T13:30:00.000Z', hostId: 'h1', hostName: 'Lakeside Jazz Collective',
    buyerName: 'Meera Iyer', ticketTypeName: 'General', quantity: s.quantity, paidPaise: s.amountPaise,
    amountPaise: Math.max(0, s.amountPaise - s.buyerFeePaise - before),
    earningsPaise: saleMoney(s, { n: before, cancel: false }).earnings,
    buyerFeePaise: s.buyerFeePaise, refundedBeforePaise: before, reason: 'The event moved to a Monday, I can’t make it.', status: 'open', decides: 'orbit',
    hostUntil: '2026-12-26T13:30:00.000Z', answer: null, decidedAs: null, decidedAt: null, createdAt: '2026-12-23T08:00:00.000Z',
  };
}

// Each worked by hand from the API's formulas (contract feeTerms, refund-requests.ts backOf, galaxy.ts saleMoney):
// back = paid − buyer fee − before; earnings = price − (commission − ⌊commission × before ÷ price⌉) − (included fee −
// ⌊fee × before ÷ price⌉) − before. The middle line is what's left: Orbit's share back, or what it keeps.
test('a refund ask, 3+2 with the fee on top: Orbit gives back its commission', () => {
  // ₹1,200: fee 3% on top ₹36 (paid ₹1,236), commission 2% ₹24. Back 123600 − 3600 = 120000; earnings 120000 − 2400.
  assert.deepEqual(askLines(apiAsk(sale(120000, 1, '3+2', false))), [
    { label: 'Off host earnings', paise: 117600 },
    { label: 'Orbit’s share back', paise: 2400 },
    { label: 'Back to buyer', paise: 120000, total: true },
  ]);
  // ₹50 refunded before: commission 2400 − 100 (2400 × 5000 ÷ 120000) = 2300.
  assert.deepEqual(askLines(apiAsk(sale(120000, 1, '3+2', false), 5000)), [
    { label: 'Off host earnings', paise: 112700 }, // 120000 − (2400 − 100) − 5000
    { label: 'Orbit’s share back', paise: 2300 },
    { label: 'Back to buyer', paise: 115000, total: true }, // 123600 − 3600 − 5000
  ]);
});

test('a refund ask, 3+2 with the fee in the price: Orbit gives back its commission', () => {
  // ₹1,000: fee 100000 × 300 ÷ 10300 = 2912.6 → 2913 inside it; commission 2% of 97087 = 1941.7 → 1942.
  assert.deepEqual(askLines(apiAsk(sale(100000, 1, '3+2', true))), [
    { label: 'Off host earnings', paise: 95145 }, // 100000 − 1942 − 2913
    { label: 'Orbit’s share back', paise: 1942 },
    { label: 'Back to buyer', paise: 97087, total: true }, // 100000 − 2913
  ]);
});

test('a refund ask, fee in the price with an earlier refund: the fee Orbit keeps outweighs its commission', () => {
  // The same ₹1,000 sale, ₹500 back before: commission 1942 − 971 = 971; fee 2913 − 1457 (1456.5 up) = 1456.
  assert.deepEqual(askLines(apiAsk(sale(100000, 1, '3+2', true), 50000)), [
    { label: 'Off host earnings', paise: 47573 }, // 100000 − 971 − 1456 − 50000
    { label: 'Orbit keeps', paise: -486 }, // taken off, never a negative "share back"
    { label: 'Back to buyer', paise: 47087, total: true }, // 100000 − 2913 − 50000
  ]);
  // 5+0, 2 × ₹299 in the price: fee 29900 × 500 ÷ 10500 = 1423.8 → 1424 a seat, 2848; no commission. ₹100 back before:
  // fee kept 2848 − 476 (⌊2848 × 10000 ÷ 59800⌉ = 476.25 → 476) = 2372.
  assert.deepEqual(askLines(apiAsk(sale(29900, 2, '5+0', true), 10000)), [
    { label: 'Off host earnings', paise: 47428 }, // 59800 − 0 − 2372 − 10000
    { label: 'Orbit keeps', paise: -476 },
    { label: 'Back to buyer', paise: 46952, total: true }, // 59800 − 2848 − 10000
  ]);
});

test('a refund ask: the note says what was paid and that the buyer fee stays', () => {
  assert.equal(askNote(apiAsk(sale(120000, 1, '3+2', false))), 'They paid ₹1,236.00; the ₹36.00 buyer fee stays.');
});

test('a refund ask: the note says what came back before; an old API’s ask says only what was paid', () => {
  const a = apiAsk(sale(120000, 1, '3+2', false), 5000);
  assert.equal(askNote(a), 'They paid ₹1,236.00; the ₹36.00 buyer fee stays; ₹50.00 came back before.');
  const { buyerFeePaise: _f, refundedBeforePaise: _r, ...old } = a;
  assert.equal(askNote(old), 'They paid ₹1,236.00.');
});

test('a refund ask row and title', () => {
  const a = apiAsk(sale(120000, 1, '3+2', false));
  assert.deepEqual(askRow(a), { face: 'MI', title: 'Meera Iyer', sub: 'Lakeside Jazz · The event moved to a Monday, I can’t make it.', amount: '₹1,200' });
  assert.equal(askTitle({ ...a, buyerName: null }), 'No name yet · Lakeside Jazz');
});

test('writes: bodies and paths as Galaxy sends them, ids encoded', () => {
  assert.deepEqual(askWrite('a/1', 'approve', 'ok then'), { method: 'POST', path: '/galaxy/money/refund-requests/a%2F1/approve', body: { reason: 'ok then' } });
  assert.deepEqual(askWrite('a1', 'decline', 'no'), { method: 'POST', path: '/galaxy/money/refund-requests/a1/decline', body: { reason: 'no' } });
  assert.deepEqual(retryWrite('r1', 'again'), { method: 'POST', path: '/galaxy/money/refunds/r1/retry', body: { reason: 'again' } });
  assert.deepEqual(paidWrite('o1', '  hdfc1234 ', 'paid'), { method: 'POST', path: '/galaxy/money/payouts/o1/paid', body: { utr: 'hdfc1234', reason: 'paid' } });
  assert.deepEqual(cancelPayoutWrite('o1', 'wrong'), { method: 'POST', path: '/galaxy/money/payouts/o1/cancel', body: { reason: 'wrong' } });
  assert.deepEqual(newPayoutWrite({ eventId: 'e1' }, 2494258, 'week'), { method: 'POST', path: '/galaxy/money/payouts', body: { eventId: 'e1', amountPaise: 2494258, reason: 'week' } });
  assert.deepEqual(newPayoutWrite({ hostId: 'h1' }, 100, 'slots'), { method: 'POST', path: '/galaxy/money/payouts', body: { hostId: 'h1', amountPaise: 100, reason: 'slots' } });
});

test('lost answers: none or a server error may have gone through; a 2xx is made', () => {
  for (const s of [0, 500, 502, 504]) assert.equal(lost(s), true, String(s));
  for (const s of [200, 201, 400, 403, 404, 409]) assert.equal(lost(s), false, String(s));
  assert.equal(made({ ok: true }), true);
  assert.equal(made({ ok: false, status: 201 }), true); // made, its body unread
  assert.equal(made({ ok: false, status: 409 }), false);
});

test('a refund row: reason, kind and who, tries, and its status', () => {
  const r: RefundRow = {
    id: 'r1', paymentId: 'p1', razorpayPaymentId: 'pay_1', amountPaise: 59800, reason: 'Event cancelled', kind: 'staff', status: 'failed',
    razorpayRefundId: null, attempts: 3, nextAttemptAt: null, byName: 'Asha', createdAt: '2026-12-20T05:00:00.000Z', updatedAt: '2026-12-20T05:00:00.000Z',
  };
  const now = Date.parse('2026-12-23T05:00:00.000Z');
  const x = refundRow(r, now);
  assert.equal(x.title, 'Event cancelled');
  assert.match(x.sub, /^Staff, Asha · tried 3 times · /);
  assert.equal(x.amount, '₹598');
  assert.deepEqual(x.tag, { text: 'Failed', tone: 'bad' });
  assert.match(refundRow({ ...r, kind: 'auto', byName: null, attempts: 1 }, now).sub, /^Automatic · tried 1 time · /);
});

// ---------- Payouts ----------

const payout = (over: Partial<PayoutRow> = {}): PayoutRow => ({
  id: 'o1', hostId: 'h1', hostName: 'The Daily Grind', eventId: 'e1', eventTitle: 'Open Mic Night', amountPaise: 2494258, status: 'requested', utr: null,
  reason: null, fromHost: true, askedByName: 'Ananya R.', byName: null, createdAt: '2026-12-23T04:00:00.000Z', at: '2026-12-23T04:00:00.000Z', ...over,
});

test('payouts: Asked, Paid, Cancelled groups, empty ones dropped; rows as Payouts3', () => {
  const ps = [payout({ id: 'a' }), payout({ id: 'b', status: 'paid', utr: 'HDFC00008890' }), payout({ id: 'c', status: 'requested' })];
  assert.deepEqual(
    payoutGroups(ps).map((g) => [g.title, g.rows.map((r) => r.id)]),
    [
      ['Asked', ['a', 'c']],
      ['Paid', ['b']],
    ],
  );
  const now = Date.parse('2026-12-23T10:00:00.000Z');
  const asked = payoutRow(payout(), now);
  assert.equal(asked.face, 'TG');
  assert.match(asked.sub, /^Open Mic Night · Ananya R\. · /);
  assert.equal(asked.amount, '₹24,942.58');
  assert.deepEqual(asked.tag, { text: 'Asked', tone: 'act' });
  const paid = payoutRow(payout({ status: 'paid', utr: 'HDFC00008890', eventId: null, eventTitle: null, fromHost: false }), now);
  assert.equal(paid.sub, 'Slots · UTR …8890');
  assert.equal(paid.tag, undefined);
  assert.ok(paid.side);
  assert.match(payoutRow(payout({ fromHost: false }), now).sub, /· Staff ·/);
  assert.equal(canSettle(payout()), true);
  assert.equal(canSettle(payout({ status: 'paid' })), false);
  assert.equal(canSettle(payout({ status: 'cancelled' })), false);
});

test('Mark paid or Cancel refused as notOpen: done only when a fresh read shows this sheet’s own lost act', () => {
  const notOpen = { error: 'notOpen', message: 'Only a requested payout can be marked paid.' };
  const paidMine = payout({ status: 'paid', utr: 'HDFC00008890' });
  // Its own lost Mark paid, and the read has it paid with the UTR typed (any case, spaces round it): done.
  assert.equal(settleRefusal('paid', notOpen, true, paidMine, ' hdfc00008890 '), null);
  // A colleague cancelled it while this one was at the bank: refused, whatever was tried before.
  for (const lostBefore of [true, false])
    assert.deepEqual(settleRefusal('paid', notOpen, lostBefore, payout({ status: 'cancelled' }), 'HDFC00008890'), {
      error: 'notOpen',
      message: 'This payout was cancelled. Your UTR wasn’t saved.',
    });
  // Paid by someone else (another UTR, or no lost try of this sheet's own): refused, with the UTR it has.
  assert.deepEqual(settleRefusal('paid', notOpen, true, paidMine, 'ICIC00001234'), { error: 'notOpen', message: 'This payout is already paid, UTR HDFC00008890. Your UTR wasn’t saved.' });
  // Paid with exactly the UTR typed is this transfer, whoever's try saved it (a UTR is on one payout only): done.
  assert.equal(settleRefusal('paid', notOpen, false, paidMine, 'HDFC00008890'), null);
  // The read failed or doesn't have it: after its own lost try it may be saved, so it says to check; else the API's message.
  for (const now of [null, undefined])
    assert.deepEqual(settleRefusal('paid', notOpen, true, now, 'HDFC00008890'), { error: 'notOpen', message: 'Couldn’t check this payout. Close this and pull down to see if it’s paid.' });
  assert.equal(settleRefusal('paid', notOpen, false, null, 'HDFC00008890')?.message, 'Only a requested payout can be marked paid. Your UTR wasn’t saved.');
  assert.equal(settleRefusal('cancel', { error: 'notOpen', message: 'Only a requested payout can be cancelled.' }, true, null, '')?.message, 'Only a requested payout can be cancelled.');
  // Cancel: done only after its own lost Cancel and a cancelled read; marked paid meanwhile is refused.
  const notOpenC = { error: 'notOpen', message: 'Only a requested payout can be cancelled.' };
  assert.equal(settleRefusal('cancel', notOpenC, true, payout({ status: 'cancelled' }), ''), null);
  assert.deepEqual(settleRefusal('cancel', notOpenC, false, payout({ status: 'cancelled' }), ''), { error: 'notOpen', message: 'This payout was cancelled.' });
  assert.deepEqual(settleRefusal('cancel', notOpenC, true, paidMine, ''), { error: 'notOpen', message: 'This payout is already paid, UTR HDFC00008890.' });
  // Any other refusal as the API sent it.
  const utrUsed = { error: 'utrUsed', message: 'That UTR is already on another payout.' };
  assert.equal(settleRefusal('paid', utrUsed, true, paidMine, 'HDFC00008890'), utrUsed);
});

test('Approve or Decline refused as answered: done only after its own lost verdict and a read without the ask', () => {
  const answered = { error: 'answered', message: 'This ask has already been answered.' };
  assert.equal(answerRefusal(answered, true, false), null);
  for (const [lostBefore, stillOpen] of [[false, false], [true, true], [true, null], [false, null]] as const)
    assert.deepEqual(answerRefusal(answered, lostBefore, stillOpen), answered, `${lostBefore} ${stillOpen}`);
  const withHost = { error: 'withHost', message: 'The host answers this ask until 26 Dec, 7:00 pm.' };
  assert.equal(answerRefusal(withHost, true, false), withHost);
});

test('a lost answer may have gone through, unless it is paymentsOff, sent before anything is written', () => {
  assert.equal(mayHaveGone({ status: 0, error: { error: 'offline' } }), true);
  assert.equal(mayHaveGone({ status: 502, error: { error: 'server' } }), true);
  assert.equal(mayHaveGone({ status: 503, error: { error: 'paymentsOff' } }), false);
  assert.equal(mayHaveGone({ status: 409, error: { error: 'answered' } }), false);
});

test('Send again refused as notFailed: done only when its own lost try explains it, else the API’s message', () => {
  const notFailed = { error: 'notFailed', message: 'This refund is not waiting to be sent again.' };
  assert.equal(retryRefusal(notFailed, true), null);
  assert.equal(retryRefusal(notFailed, false), notFailed);
  const off = { error: 'paymentsOff', message: 'Refunds aren’t working right now.' };
  assert.equal(retryRefusal(off, true), off);
});

test('Mark paid: the sheet’s words and the account state', () => {
  const accounts: Payouts['accounts'] = { h1: 'verified', h2: 'checking' };
  assert.equal(payTitle(payout()), 'Pay The Daily Grind');
  assert.equal(payLine(payout(), accounts), '₹24,942.58 · Open Mic Night · Account verified');
  assert.equal(accountWords(accounts, 'h2'), 'Account to check');
  assert.equal(accountWords(accounts, 'h3'), 'No account');
});

test('Mark paid needs a UTR: 6 to 40 letters and digits, Galaxy’s and the API’s rule', () => {
  for (const ok of ['ABC123', 'hdfc00008890', '  UTIB12345678  ', 'A'.repeat(40)]) assert.equal(utrOk(ok), true, ok);
  for (const no of ['', '     ', 'ABC12', 'A'.repeat(41), 'ABC-123', 'ABC 123', 'ÀBC123', '१२३४५६']) assert.equal(utrOk(no), false, no);
});

// ---------- Earnings, made as the API's tally makes them ----------

type S = Parameters<typeof saleMoney>[0];
// api/src/payments/galaxy.ts tally, for one pot: each sale through saleMoney, then the payouts, then available.
function apiTally(sales: [S, { n: number; cancel: boolean }][], outs: { paid: number; requested: number }, waiting = 0) {
  const e = { salesPaise: 0, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, earningsPaise: 0 };
  for (const [p, r] of sales) {
    const m = saleMoney(p, r);
    e.salesPaise += m.price;
    e.commissionPaise += m.commission;
    e.includedPaise += m.included;
    e.refundedPaise += m.undone;
    e.earningsPaise += m.earnings;
  }
  return { ...e, paidOutPaise: outs.paid, requestedPaise: outs.requested, waitingPaise: waiting, availablePaise: e.earningsPaise - outs.paid - outs.requested - waiting };
}
const event = (t: ReturnType<typeof apiTally>): EventEarnings => {
  const { waitingPaise: _w, ...rest } = t;
  return { eventId: 'e1', eventTitle: 'Open Mic Night', hostId: 'h1', hostName: 'The Daily Grind', ...rest };
};
const venue = (t: ReturnType<typeof apiTally>, bookings: number): VenueEarnings => ({ hostId: 'v1', hostName: 'Smash Arena', bookings, opensAt: null, nextAskAt: null, ...t });

test('Earnings: each group ends in Left to pay, and its lines add up to it', () => {
  const a = sale(29900, 2, '3+2', false), b = sale(34900, 1, '5+0', true), c = sale(33333, 3, '3+2', true);
  const cases = [
    apiTally([[a, { n: 0, cancel: false }]], { paid: 0, requested: 0 }),
    apiTally([[a, { n: 10000, cancel: false }], [b, { n: 0, cancel: false }], [c, { n: 99999, cancel: false }]], { paid: 20000, requested: 5000 }),
    apiTally([[a, { n: 59800, cancel: true }], [c, { n: 1, cancel: false }]], { paid: 0, requested: 200000 }), // refunds after an ask: below 0
  ];
  for (const t of cases) {
    const ev = earningLines(event(t));
    assert.deepEqual(ev.at(-1), { label: 'Left to pay', paise: t.availablePaise, total: true });
    assert.equal(sumLines(ev), t.availablePaise);
    const vn = earningLines(venue(apiTally([[a, { n: 0, cancel: false }]], { paid: 100, requested: 200 }, 3000), 4));
    assert.equal(vn[0]!.label, 'Slots · 4');
    assert.ok(vn.some((l) => l.label === 'Waiting' && l.paise === -3000));
    assert.equal(sumLines(vn), vn.at(-1)!.paise);
  }
  assert.ok(cases[2]!.availablePaise < 0);
});

test('Earnings: the board’s four lines always, the rest only when there is some', () => {
  const t = apiTally([[sale(29900, 86, '3+2', false), { n: 0, cancel: false }]], { paid: 0, requested: 0 });
  assert.deepEqual(
    earningLines(event(t)).map((l) => l.label),
    ['Tickets', 'Commission', 'Refunds off earnings', 'Paid out', 'Left to pay'],
  );
  assert.deepEqual(earningsHead(event(t)), { title: 'Open Mic Night', host: 'The Daily Grind' });
  assert.deepEqual(earningsHead(venue(t, 1)), { title: 'Smash Arena' });
});

// ---------- New payout ----------

test('New payout: pots with money left, events by eventId, slot money by hostId', () => {
  const t = apiTally([[sale(29900, 2, '3+2', false), { n: 0, cancel: false }]], { paid: 0, requested: 0 });
  const pots = payoutPots({
    earnings: [event(t), { ...event(t), eventId: 'e2', availablePaise: 0 }, { ...event(t), eventId: 'e3', availablePaise: -5 }],
    venues: [venue(t, 2), { ...venue(t, 1), hostId: 'v2', availablePaise: 0 }],
  });
  assert.deepEqual(
    pots.map((p) => [p.key, p.left, p.target]),
    [
      ['e:e1', t.availablePaise, { eventId: 'e1' }],
      ['v:v1', t.availablePaise, { hostId: 'v1' }],
    ],
  );
  assert.equal(payoutLine(pots[0]), 'Up to ₹586.04 left.'); // 59800 − 2 × 598 commission
  assert.equal(payoutLine(undefined), 'Choose where it’s from.');
});

test('New payout takes at most what is left, in exact paise: all of it allowed, 0 and a float’s guess refused', () => {
  const left = 2494258;
  assert.equal(payoutAmount('24942.58', left), left);
  assert.equal(payoutAmount('₹24,942.58', left), left);
  assert.equal(payoutAmount('24942.59', left), null);
  assert.equal(payoutAmount('0', left), null);
  assert.equal(payoutAmount('0.00', left), null);
  assert.equal(payoutAmount('0.1', left), 10);
  assert.equal(payoutAmount('610.00', left), 61000);
  assert.equal(payoutAmount('1.005', left), null);
  assert.equal(payoutAmount('-5', left), null);
  assert.equal(payoutAmount('1e3', left), null);
  assert.equal(payoutAmount('610,50', left), null);
  assert.equal(payoutAmount('', left), null);
  assert.equal(payoutButton(left), 'New payout ₹24,942.58');
  assert.equal(payoutButton(null), 'New payout');
});
