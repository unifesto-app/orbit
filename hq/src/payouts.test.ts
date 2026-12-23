import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type EventEarnings, feeTerms, type PayoutRow, type Payouts, type RefundAsk, type RefundRow, type VenueEarnings } from '@orbit/contract';

import { saleMoney, sumLines } from './money.ts';
import {
  accountWords,
  askAddsUp,
  askLines,
  askNote,
  askRow,
  askTitle,
  askWrite,
  canSettle,
  cancelPayoutWrite,
  doneAnyway,
  earningLines,
  earningsHead,
  lost,
  made,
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
  retryWrite,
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

const SALES: [string, Sale][] = [
  ['3+2 on top', sale(120000, 1, '3+2', false)],
  ['3+2 in the price', sale(120000, 1, '3+2', true)],
  ['5+0 on top', sale(34900, 3, '5+0', false)],
  ['5+0 in the price', sale(29900, 2, '5+0', true)],
  ['odd paise', sale(33333, 7, '3+2', false)],
];

test('a refund ask: its lines add up to Back to buyer, by the API’s own maths, refunded before or not', () => {
  for (const [name, s] of SALES)
    for (const before of [0, 1, 5000, 33333]) {
      const a = apiAsk(s, before);
      const lines = askLines(a);
      assert.deepEqual(lines.at(-1), { label: 'Back to buyer', paise: a.amountPaise, total: true }, name);
      assert.equal(sumLines(lines), a.amountPaise, `${name}, ${before} before`);
      assert.equal(askAddsUp(a), true, `${name}: paid − fee − before = back`);
      for (const l of lines) assert.ok(Number.isSafeInteger(l.paise), `${name}: ${l.label} whole paise`);
    }
});

test('a refund ask with nothing refunded: Orbit’s share is the commission it holds (with the fee on top)', () => {
  const s = sale(120000, 1, '3+2', false); // ₹1,200, fee 3% on top ₹36, commission 2% ₹24
  const a = apiAsk(s);
  const m = saleMoney(s, { n: 0, cancel: false });
  assert.deepEqual(askLines(a), [
    { label: 'Off host earnings', paise: m.earnings },
    { label: 'Orbit’s share back', paise: m.commission },
    { label: 'Back to buyer', paise: 120000, total: true },
  ]);
  assert.equal(askNote(a), `They paid ₹1,236.00; the ₹36.00 buyer fee stays.`);
});

test('a refund ask: the note says what came back before; an old API’s ask says only what was paid', () => {
  const a = apiAsk(sale(120000, 1, '3+2', false), 5000);
  assert.equal(askNote(a), 'They paid ₹1,236.00; the ₹36.00 buyer fee stays; ₹50.00 came back before.');
  const { buyerFeePaise: _f, refundedBeforePaise: _r, ...old } = a;
  assert.equal(askNote(old), 'They paid ₹1,236.00.');
  assert.equal(askAddsUp(old), null);
  assert.equal(askAddsUp({ ...a, amountPaise: a.amountPaise + 1 }), false);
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

test('lost answers: none or a server error may have gone through; a repeat refused by status is done', () => {
  for (const s of [0, 500, 502, 504]) assert.equal(lost(s), true, String(s));
  for (const s of [200, 201, 400, 403, 404, 409]) assert.equal(lost(s), false, String(s));
  assert.equal(made({ ok: true }), true);
  assert.equal(made({ ok: false, status: 201 }), true); // made, its body unread
  assert.equal(made({ ok: false, status: 409 }), false);
  assert.equal(doneAnyway('answer', { error: 'answered' }), true);
  assert.equal(doneAnyway('answer', { error: 'withHost' }), false);
  assert.equal(doneAnyway('retry', { error: 'notFailed' }), true);
  assert.equal(doneAnyway('settle', { error: 'notOpen' }), true);
  assert.equal(doneAnyway('settle', { error: 'utrUsed' }), false);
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
  assert.equal(payoutLine(pots[0]), `Up to ₹${(t.availablePaise / 100).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ',')} left.`);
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
