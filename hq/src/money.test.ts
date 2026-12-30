import assert from 'node:assert/strict';
import { test } from 'node:test';

import { backOf, feeTerms, type PaymentDetail, type PaymentRow, type RefundRow, type Staff, type StaffBooking } from '@orbit/contract';

import {
  bookingChips,
  bookingRow,
  bookingSearch,
  bookingsPath,
  canCancel,
  cancelled,
  cancelLine,
  cancelWrite,
  alreadyCancelled,
  bookingTap,
  REFUND_MS,
  refundHold,
  releases,
  refundLine,
  RECHECK_LINE,
  shownBooking,
  canRefund,
  findsPeople,
  paymentFile,
  paymentRow,
  paymentsPath,
  pct,
  planWords,
  refundAmount,
  refundButton,
  refundLeft,
  refundLines,
  refundStart,
  refundWrite,
  rupees,
  statement,
  sumLines,
} from './money.ts';

// A sale as the API makes it, its terms from contract's feeTerms: by default 2 × ₹299 on 3+2 with the fee on top (buyer
// 3% = ₹17.94, commission 2% = ₹11.96, charged ₹615.94), Razorpay ₹14.52 with its GST. Payment3's sample figures
// (₹610.00, ₹580.06, ₹15.54) used a 2% fee and 3% commission, which no plan makes, so they aren't tested.
const sale = (unit = 29900, quantity = 2, plan: '3+2' | '5+0' = '3+2', included = false) => {
  const { pricePaise: _price, ...t } = feeTerms(unit, quantity, plan, included);
  return t;
};
const pay = (over: Partial<PaymentRow> = {}): PaymentRow => ({
  id: 'p1', kind: 'ticket', status: 'paid', userId: 'u1', userName: 'Riya Sharma', hostId: 'h1', hostName: 'The Daily Grind',
  eventId: 'e1', eventTitle: 'Open Mic Night', ticketTypeId: 't1', ...sale(), gstFeePaise: 0, gstCommissionPaise: 0,
  merchant: 'orbit', razorpayOrderId: 'order_P9xK2mQ', razorpayPaymentId: 'pay_P9xL7tR', razorpayFeePaise: 1452, razorpayTaxPaise: 221,
  bookingId: 'b1', createdAt: '2026-12-04T16:11:00.000Z', updatedAt: '2026-12-04T16:11:00.000Z',
  ...over,
});
let n = 0;
const refund = (amountPaise: number, over: Partial<RefundRow> = {}): RefundRow => ({
  id: `r${++n}`, paymentId: 'p1', razorpayPaymentId: 'pay_P9xL7tR', amountPaise, reason: 'Asked by the buyer', kind: 'staff',
  status: 'processed', razorpayRefundId: null, attempts: 1, nextAttemptAt: null, byName: 'Asha', createdAt: '2026-12-05T05:00:00.000Z',
  updatedAt: '2026-12-05T05:00:00.000Z', ...over,
});
const detail = (payment: PaymentRow, refunds: RefundRow[] = [], refundablePaise = 0): PaymentDetail => ({ payment, refunds, refundablePaise });

const addsUp = (d: PaymentDetail) => {
  const s = statement(d);
  assert.ok(s.goes, 'a captured payment has Where it goes');
  assert.equal(sumLines(s.charged), d.payment.amountPaise, 'Charged group');
  assert.equal(sumLines(s.goes), d.payment.amountPaise, 'Where it goes group');
  assert.deepEqual([s.charged.at(-1), s.goes.at(-1)], [{ label: 'Charged', paise: d.payment.amountPaise, total: true }, { label: 'Charged', paise: d.payment.amountPaise, total: true }]);
  for (const l of [...s.charged, ...s.goes]) assert.ok(Number.isSafeInteger(l.paise), `${l.label} is whole paise`);
  return s.goes;
};

test('a full payment: both groups add up to Charged', () => {
  const d = detail(pay());
  assert.deepEqual(statement(d).charged, [
    { label: '2 × ₹299', paise: 59800 },
    { label: 'Buyer fee · 3% on top', paise: 1794 },
    { label: 'Charged', paise: 61594, total: true },
  ]);
  assert.deepEqual(addsUp(d).slice(0, 3), [
    { label: 'Host earns · ₹598 less 2%', paise: 58604 },
    { label: 'Orbit keeps · fee + 2%', paise: 1794 + 1196 - 1452, sub: 'After Razorpay’s fee' },
    { label: 'Razorpay’s fee + GST', paise: 1452 },
  ]);
});

test('a coupon is its own line off the full price, and both groups still add up', () => {
  const d = detail(pay({ ...sale(31_920, 2, '5+0'), couponCode: 'ROAST20', couponOffPaise: 7_980 }));
  assert.deepEqual(statement(d).charged, [
    { label: '2 × ₹399', paise: 79_800 },
    { label: 'Coupon ROAST20 · 2 × ₹79.80', paise: -15_960 },
    { label: 'Buyer fee · 5% on top', paise: 3_192 },
    { label: 'Charged', paise: 67_032, total: true },
  ]);
  assert.equal(addsUp(d)[0]!.paise, 63_840); // the host earns on the price after it
  addsUp(detail(pay({ ...sale(31_920, 2, '3+2', true), couponCode: 'ROAST20', couponOffPaise: 7_980 }), [refund(31_920)]));
});

test('a part-refunded payment adds up, the refund off the host’s price and the commission handed back in proportion', () => {
  // saleMoney: undone 29900; commission 1196 − halfUp(1196 × 29900 / 59800) = 598; earnings 59800 − 598 − 29900.
  assert.deepEqual(addsUp(detail(pay(), [refund(29900)], 31694)).slice(0, 3), [
    { label: 'Back to buyer', paise: 29900 },
    { label: 'Host earns · ₹598 less 2%, ₹299 back', paise: 29302 },
    { label: 'Orbit keeps · fee + 2%', paise: 1794 + 598 - 1452, sub: 'After Razorpay’s fee' },
  ]);
});

test('a fully refunded payment adds up: refunds split by where they stand, the host earns nothing, Orbit carries Razorpay’s fee', () => {
  const goes = addsUp(detail(pay({ status: 'refunded' }), [refund(30000), refund(20000, { status: 'sent' }), refund(1000, { status: 'requested' }), refund(10594, { status: 'failed' })]));
  assert.deepEqual(goes.slice(0, 5), [
    { label: 'Back to buyer', paise: 30000 },
    { label: 'Going back', paise: 21000 },
    { label: 'Refund failed', sub: 'Not back yet', paise: 10594 },
    { label: 'Host earns · ₹598 less ₹598 back', paise: 0 },
    { label: 'Orbit keeps', paise: -1452, sub: 'After Razorpay’s fee' },
  ]);
  addsUp(detail(pay({ status: 'refundPending' }), [refund(61594, { status: 'requested', kind: 'auto' })]));
});

test('a free one adds up, with no division by a zero price', () => {
  const free = { ...sale(0, 1), razorpayFeePaise: null, razorpayTaxPaise: null };
  assert.deepEqual(addsUp(detail(pay(free))), [
    { label: 'Host earns', paise: 0 },
    { label: 'Orbit keeps', paise: 0, sub: 'Razorpay’s fee not in yet' },
    { label: 'Charged', paise: 0, total: true },
  ]);
  addsUp(detail(pay(free), [refund(0, { kind: 'request' })]));
});

test('created, failed and expired: only the price, its total “Order total”, no Where it goes, nothing charged', () => {
  for (const status of ['created', 'failed', 'expired'] as const) {
    const d = detail(pay({ status, razorpayFeePaise: null, razorpayTaxPaise: null }));
    const s = statement(d);
    assert.equal(s.goes, null, status);
    assert.deepEqual(s.charged.at(-1), { label: 'Order total', paise: 61594, total: true });
    assert.equal(sumLines(s.charged), 61594);
    assert.match(paymentFile(d.payment, { events: false, hosts: false }).sub, /· Nothing charged$/);
  }
  // A failed one that carries a Razorpay payment id (the review sample's) is still not charged.
  assert.equal(statement(detail(pay({ status: 'failed' }))).goes, null);
  assert.equal(paymentFile(pay(), { events: false, hosts: false }).sub.includes('Nothing charged'), false);
});

test('more sales add up: fee in the price, a cancel by the buyer, Razorpay not in yet, a paid-twice refund', () => {
  // 5+0 with the fee in the price: ₹500 a seat, fee 500 × 500 / 10500 → ₹23.81; no buyer-fee line.
  const inc = detail(pay({ ...sale(50000, 1, '5+0', true), razorpayFeePaise: 1180 }));
  assert.deepEqual(statement(inc).charged.map((l) => l.label), ['1 × ₹500', 'Charged']);
  assert.deepEqual(addsUp(inc).slice(0, 2), [
    { label: 'Host earns · ₹500 less the fee', paise: 47619 },
    { label: 'Orbit keeps · fee', paise: 2381 - 1180, sub: 'After Razorpay’s fee' },
  ]);
  addsUp(detail(pay(sale(33333, 3, '3+2', true)), [refund(12345), refund(777, { status: 'requested' })]));
  // A buyer's own cancel ("request") with the fee included: the whole price undone, the host earns nothing, Orbit keeps the fee.
  const t = sale(40000, 1, '3+2', true);
  const own = addsUp(detail(pay({ ...t, status: 'refunded' }), [refund(40000 - t.buyerFeePaise, { kind: 'request' })]));
  assert.deepEqual(own.slice(0, 3), [
    { label: 'Back to buyer', paise: 40000 - t.buyerFeePaise },
    { label: 'Host earns · cancelled', paise: 0 },
    { label: 'Orbit keeps · fee', paise: t.buyerFeePaise - 1452, sub: 'After Razorpay’s fee' },
  ]);
  addsUp(detail(pay({ ...sale(40000, 1), kind: 'slot', eventId: null, eventTitle: null, status: 'refunded' }), [refund(40000, { kind: 'request' })]));
  const unreported = addsUp(detail(pay({ razorpayFeePaise: null, razorpayTaxPaise: null })));
  assert.equal(unreported.some((l) => l.label.startsWith('Razorpay')), false);
  assert.deepEqual(unreported[1], { label: 'Orbit keeps · fee + 2%', paise: 1794 + 1196, sub: 'Razorpay’s fee not in yet' });
  // A refund of another Razorpay payment on the same order is that money's, not this sale's (the API's refundsOf).
  assert.equal(backOf(detail(pay(), [refund(500, { razorpayPaymentId: 'pay_other' })])).n, 0);
  assert.equal(backOf(detail(pay({ razorpayPaymentId: null }), [refund(500, { razorpayPaymentId: null })])).n, 0);
  assert.equal(statement(detail(pay(), [refund(500, { razorpayPaymentId: 'pay_other' })])).goes![0]!.label, 'Host earns · ₹598 less 2%');
});

test('what’s left is the API’s refundablePaise; Refund is offered only while some is left', () => {
  assert.equal(refundLeft(detail(pay(), [refund(10000)], 51000)), 51000);
  assert.equal(canRefund(detail(pay(), [], 61000)), true);
  assert.equal(canRefund(detail(pay({ status: 'refundPending' }), [], 0)), false);
  assert.equal(refundStart(61000), '₹610.00');
});

test('the refund amount: typed rupees to exact paise through paise(), up to what’s left, never 0', () => {
  const left = 61000;
  assert.equal(refundAmount('610.00', left), 61000);
  assert.equal(refundAmount('₹610.00', left), 61000); // the field's first text
  assert.equal(refundAmount('0.1', left), 10);
  assert.equal(refundAmount('0.01', left), 1);
  assert.equal(refundAmount('100.555', left), null); // three decimals
  assert.equal(refundAmount('-5', left), null);
  assert.equal(refundAmount('−5', left), null);
  assert.equal(refundAmount('610.01', left), null); // more than what's left
  assert.equal(refundAmount('610', left), 61000); // exactly what's left
  assert.equal(refundAmount('0', left), null);
  assert.equal(refundAmount('0.00', left), null);
  assert.equal(refundAmount('', left), null);
  assert.equal(refundAmount('1e2', left), null);
  assert.equal(refundAmount('19.99', 100000), 1999); // a float would make 1998.9999…
  assert.equal(refundButton(61000), 'Refund ₹610.00');
  assert.equal(refundButton(null), 'Refund');
  // The field's first text reads back as exactly what's left, at ₹1,000 and above too (Indian grouping).
  for (const l of [100000, 123456, 1000000, 123456789, 1]) assert.equal(refundAmount(refundStart(l), l), l, refundStart(l));
});

test('the sheet’s line: what’s left, what all of it does as the API does, and the check after a lost answer', () => {
  assert.equal(refundLine(pay(), 61594, 30000), 'Up to ₹615.94 left.');
  assert.equal(refundLine(pay(), 61594, null), 'Up to ₹615.94 left.');
  assert.equal(refundLine(pay(), 61594, 61594), 'Up to ₹615.94 left. All of it cancels the booking.');
  assert.equal(refundLine(pay({ kind: 'slot', bookingId: null }), 40800, 40800), 'Up to ₹408.00 left. All of it frees the slot.');
  assert.equal(refundLine(pay({ bookingId: null }), 500, 500), 'Up to ₹5.00 left.');
  assert.equal(refundLine(pay(), 61594, 61594, true), RECHECK_LINE);
  assert.equal(RECHECK_LINE, 'Couldn’t confirm the refund. Check Refunds below before trying again.');
});

test('after a refund answer: a lost one (no answer, a server error) holds Refund off until the page is read again', () => {
  for (const status of [0, 500, 502, 504]) assert.equal(refundHold(status), true, String(status));
  for (const status of [201, 400, 401, 403, 404, 409, 429]) assert.equal(refundHold(status), false, String(status)); // read again, not held
  assert.equal(REFUND_MS, 45_000);
});

test('a hold after a lost answer ends only on a good read started after it, and only the newest', () => {
  const holdFrom = 3; // reads started when the answer was lost: 2
  assert.equal(releases(3, holdFrom, 3, true), true);
  assert.equal(releases(4, holdFrom, 4, true), true);
  assert.equal(releases(2, holdFrom, 2, true), false); // started before the answer
  assert.equal(releases(3, holdFrom, 4, true), false); // a newer read is on its way
  assert.equal(releases(3, holdFrom, 3, false), false); // failed
  assert.equal(releases(5, Infinity, 5, true), false); // nothing held
});

test('the refund write is Galaxy’s body, the id escaped', () => {
  assert.deepEqual(refundWrite('p1', 61000, 'Event moved', 'k1'), { method: 'POST', path: '/galaxy/money/payments/p1/refund', body: { amountPaise: 61000, reason: 'Event moved', key: 'k1' } });
  assert.equal(refundWrite('a/b', 1, 'xyz', 'k1').path, '/galaxy/money/payments/a%2Fb/refund');
});

test('money shows as paise in integers: rupees, percents and the plan', () => {
  assert.equal(rupees(58006), '₹580.06');
  assert.equal(rupees(123456789), '₹12,34,567.89');
  assert.equal(rupees(-1440), '−₹14.40');
  assert.equal(rupees(0), '₹0.00');
  assert.equal(pct(300), '3%');
  assert.equal(pct(250), '2.5%');
  assert.equal(pct(125), '1.25%');
  assert.equal(pct(0), '0%');
  assert.equal(planWords(pay()), '3% + 2%');
  assert.equal(planWords(pay({ plan: '5+0', feeIncluded: true })), '5% + 0%, fee in the price');
});

test('Payments: the list path, chips and rows', () => {
  assert.equal(paymentsPath('all', '', 1), '/galaxy/money/payments?page=1');
  assert.equal(paymentsPath('failed', 'pay_X 1', 2), '/galaxy/money/payments?status=failed&q=pay_X%201&page=2');
  assert.equal(paymentsPath('nonsense', '', 1), '/galaxy/money/payments?page=1');
  const now = Date.parse('2026-12-04T17:00:00.000Z');
  const r = paymentRow(pay(), now);
  assert.deepEqual(r, { face: 'RS', title: 'Riya Sharma', sub: 'Open Mic Night · 2 tickets · 21:41', amount: '₹615.94', tag: undefined });
  assert.deepEqual(paymentRow(pay({ status: 'failed' }), now).tag, { text: 'Failed', tone: 'bad' });
  assert.equal(paymentRow(pay({ kind: 'slot', eventTitle: null, hostName: 'Smash Arena', quantity: 1 }), now).sub, 'Smash Arena · Slot · 21:41');
  assert.equal(paymentRow(pay({ userName: null, quantity: 1 }), now).title, 'No name yet');
});

test('a payment’s details: Event and Host open only for their holders', () => {
  const f = paymentFile(pay(), { events: true, hosts: false });
  assert.equal(f.big, '₹615.94');
  assert.equal(f.title, 'Riya Sharma');
  assert.deepEqual(f.tag, { text: 'Paid', tone: 'plain' });
  assert.deepEqual(f.details.map((l) => l.label), ['Event', 'Host', 'Fee plan', 'Order', 'Payment', 'Booking']);
  assert.equal(f.details[0]!.open, '/events/e1');
  assert.equal(f.details[1]!.open, undefined);
  assert.equal(paymentFile(pay(), { events: false, hosts: true }).details[0]!.open, undefined);
  assert.deepEqual(paymentFile(pay({ razorpayPaymentId: null, bookingId: null }), { events: false, hosts: false }).details.map((l) => l.label), ['Event', 'Host', 'Fee plan', 'Order']);
  // On a Door's QR (EVENT15): who made it, or only where once their account is deleted.
  const where = (doorBy: string | null) => paymentFile(pay({ doorBy }), { events: false, hosts: false }).details[3];
  assert.deepEqual([where('Meera Iyer'), where(null)], [{ label: 'Where', value: 'At the door, by Meera Iyer' }, { label: 'Where', value: 'At the door' }]);
  const lines = refundLines(detail(pay(), [refund(29900, { status: 'failed' })]));
  assert.deepEqual({ ...lines[0], sub: undefined }, { id: lines[0]!.id, label: '₹299.00', status: 'Failed', tone: 'bad', sub: undefined });
  assert.match(lines[0]!.sub, /^Asked by the buyer · Staff · Asha · /);
});

const staff = (pages: string[], owner = false): Staff => ({ owner, pages, features: [], confirmed: true }) as unknown as Staff;

test('Bookings: the Person chip and search only for holders of Users', () => {
  assert.equal(findsPeople(staff(['bookings'])), false);
  assert.equal(bookingChips(staff(['bookings'])), undefined);
  assert.equal(findsPeople(staff(['bookings', 'users'])), true);
  assert.deepEqual(bookingChips(staff(['bookings', 'users']))!.map((c) => c.key), ['event', 'person']);
  assert.equal(findsPeople(staff([], true)), true); // the platform owner holds every page
  assert.equal(findsPeople(null), false);
  // Without Users, a person search is never sent, even if a chip said so.
  assert.equal(bookingsPath('person', 'riya', staff(['bookings'])), '/galaxy/bookings?event=riya');
  assert.equal(bookingsPath('person', '+91 98765 43210', staff(['bookings', 'users'])), '/galaxy/bookings?person=%2B91%2098765%2043210');
  assert.equal(bookingsPath('event', 'Open Mic', staff(['bookings'])), '/galaxy/bookings?event=Open%20Mic');
  assert.equal(bookingsPath('event', '', staff(['bookings'])), '/galaxy/bookings');
  assert.equal(bookingSearch('person'), 'Name, phone or email');
  assert.equal(bookingSearch('event'), 'Event title or id');
});

const booking = (over: Partial<StaffBooking> = {}): StaffBooking => ({
  id: 'b1', status: 'confirmed', quantity: 2, createdAt: '2026-12-04T10:00:00.000Z', cancelledAt: null, userId: 'u1', userName: 'Riya Sharma',
  eventId: 'e1', eventTitle: 'Open Mic Night', hostId: 'h1', hostName: 'The Daily Grind', ticketTypeName: 'General', pricePaise: 29900,
  payment: { id: 'p1', status: 'paid', amountPaise: 61000 }, ...over,
});

test('Bookings rows: quantity × ticket, what was charged, the day or a tag', () => {
  const now = Date.parse('2026-12-23T06:00:00.000Z');
  assert.deepEqual(bookingRow(booking(), now), { face: 'RS', title: 'Riya Sharma', sub: 'Open Mic Night · 2 × General', amount: '₹610', side: 'Fri 4 Dec', tag: undefined });
  // A coupon (EVENT19): the price is before it, so 2 × ₹399 isn't what they paid.
  const off = bookingRow(booking({ pricePaise: 39_900, couponCode: 'ROAST20', payment: { id: 'p1', status: 'paid', amountPaise: 67_032 } }), now);
  assert.deepEqual([off.sub, off.amount], ['Open Mic Night · 2 × General · Coupon ROAST20', '₹670.32']);
  const free = bookingRow(booking({ pricePaise: 0, couponCode: 'GUEST', payment: null }), now);
  assert.deepEqual([free.sub, free.amount], ['Open Mic Night · 2 × General · Coupon GUEST', 'Free']);
  // Three bought and one claimed: the booker's row says so beside the whole charge, and the friend's has no price.
  const three = bookingRow(booking({ quantity: 2, payment: { id: 'p1', status: 'paid', amountPaise: 94_185, quantity: 3 } }), now);
  assert.deepEqual([three.sub, three.amount], ['Open Mic Night · 2 × General · 3 bought', '₹941.85']);
  const seat = bookingRow(booking({ quantity: 1, claimed: true, payment: null }), now);
  assert.deepEqual([seat.sub, seat.amount], ['Open Mic Night · 1 × General', 'Claimed seat']);
  assert.equal(bookingRow(booking({ payment: { id: 'p1', status: 'paid', amountPaise: 61_000, quantity: 2 } }), now).sub, 'Open Mic Night · 2 × General');
  assert.equal(bookingRow(booking({ pricePaise: 0, payment: null }), now).amount, 'Free');
  assert.deepEqual(bookingRow(booking({ status: 'cancelled', payment: { id: 'p1', status: 'refunded', amountPaise: 61000 } }), now).tag, { text: 'Refunded', tone: 'plain' });
  assert.deepEqual(bookingRow(booking({ status: 'cancelled', payment: null }), now).tag, { text: 'Cancelled', tone: 'bad' });
  assert.deepEqual(bookingRow(booking({ status: 'cancelledByHost', payment: null }), now).tag, { text: 'Cancelled by host', tone: 'bad' });
  assert.equal(bookingRow(booking({ status: 'cancelled' }), now).side, undefined);
});

test('Cancel: offered on a confirmed booking only; its sheet says a paid one goes back in full', () => {
  assert.equal(canCancel(booking()), true);
  assert.equal(canCancel(booking({ status: 'cancelled' })), false);
  assert.equal(canCancel(booking({ status: 'cancelledByHost' })), false);
  assert.equal(cancelLine(booking()), 'Refunded in full. Everyone with Bookings sees this');
  assert.equal(cancelLine(booking({ payment: null })), 'Everyone with Bookings sees this');
  assert.deepEqual(cancelWrite('b1', 'Duplicate booking'), { method: 'POST', path: '/galaxy/bookings/b1/cancel', body: { reason: 'Duplicate booking' } });
  const c = cancelled(booking());
  assert.equal(c.status, 'cancelled');
  assert.equal(c.payment!.status, 'refundPending');
  assert.deepEqual(bookingRow(c).tag, { text: 'Refund pending', tone: 'plain' });
  assert.equal(cancelled(booking({ payment: null })).payment, null);
  // A retry after a lost answer that went through: the API says notConfirmed, which is done.
  assert.equal(alreadyCancelled({ error: 'notConfirmed' }), true);
  assert.equal(alreadyCancelled({ error: 'invalid' }), false);
});

test('a row cancelled here shows cancelled until a read says otherwise than confirmed', () => {
  const done = { b1: cancelled(booking()) };
  assert.equal(shownBooking(booking(), done).status, 'cancelled'); // a kept or stale list still saying confirmed
  const read = booking({ status: 'cancelled', payment: { id: 'p1', status: 'refunded', amountPaise: 61000 } });
  assert.equal(shownBooking(read, done), read); // the read is the truth once it isn't confirmed
  assert.equal(shownBooking(booking({ id: 'b2' }), done).status, 'confirmed');
});

test('a row’s tap: Cancel when confirmed; otherwise its payment, only for holders of Payments', () => {
  assert.equal(bookingTap(booking(), staff(['bookings'])), 'cancel');
  const gone = booking({ status: 'cancelled' });
  assert.deepEqual(bookingTap(gone, staff(['bookings', 'payments'])), { open: '/money/payments/p1' });
  assert.equal(bookingTap(gone, staff(['bookings'])), null);
  assert.equal(bookingTap(booking({ status: 'cancelledByHost', payment: null }), staff(['payments'])), null);
});
