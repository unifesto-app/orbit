import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readdirSync } from 'node:fs';

import { couponPrice, type CouponTerms, type FeePlan, feeTerms, formatPrice } from '@orbit/contract';

import { bookRefused, checkAfter, checkFirst, checkoutCancelled, firstNext, remember, cleanVpa, codeOf, codeReady, codeTyping, couponMath, directFinal, directOf, feeMath, feeSays, upiOnPhone, handleHints, vpaApp, isVpa, orderNext, PAY_SAYS, paidNext, payKey, payLabel, payName, payReady, prefillOf, refundSays, refundWord, replaceNext, UPI_APPS, verifyUpiId, WALLETS } from './pay.ts';

test('every UPI app and wallet has its logo file in assets/pay', () => {
  const have = new Set(readdirSync(new URL('../assets/pay', import.meta.url)).map((f) => f.replace(/\.\w+$/, '')));
  const ids = [...UPI_APPS.map((a) => a.id), ...WALLETS.map((w) => w.code)];
  assert.deepEqual(ids.filter((id) => !have.has(id)), []);
});

test('a UPI ID is name@bank', () => {
  assert.equal(isVpa('ravi.k@okhdfcbank'), true);
  assert.equal(isVpa(' ravi@ybl '), true); // trimmed
  assert.equal(isVpa('ravi'), false);
  assert.equal(isVpa('r@ybl'), false); // the name needs two characters
  assert.equal(isVpa('ravi@1bank'), false); // the bank starts with a letter
});

test('a typed UPI ID keeps only what UPI allows', () => {
  assert.equal(cleanVpa('Ravi.K_1-x@OkHdfcBank'), 'ravi.k_1-x@okhdfcbank');
  assert.equal(cleanVpa('ra😀vi @ybl🎉'), 'ravi@ybl');
  assert.equal(cleanVpa('ravi@ok.hdfc-bank'), 'ravi@okhdfcbank'); // the handle is letters and digits
  assert.equal(cleanVpa('ravi@@ybl@x'), 'ravi@yblx'); // one @
  assert.equal(cleanVpa('ravi'), 'ravi');
});

test('handle hints complete a typed name', () => {
  assert.deepEqual(handleHints(''), []);
  assert.deepEqual(handleHints('@'), []);
  assert.equal(handleHints('ravi')[0], 'ravi@ybl');
  assert.deepEqual(handleHints('ravi@ok'), ['ravi@okhdfcbank', 'ravi@oksbi', 'ravi@okicici', 'ravi@okaxis']);
  assert.deepEqual(handleHints('ravi@ybl'), []); // typed in full
});

test('a UPI ID shows the app its handle belongs to', () => {
  assert.equal(vpaApp('ravi@ybl'), 'phonepe');
  assert.equal(vpaApp('ravi@OkHdfcBank'), 'gpay');
  assert.equal(vpaApp('ravi@ptyes'), 'paytm');
  assert.equal(vpaApp('ravi@apl'), 'amazonpay');
  assert.equal(vpaApp('ravi@slc'), 'slice');
  assert.equal(vpaApp('ravi@wahdfcbank'), 'whatsapp');
  assert.equal(vpaApp('ravi@sbi'), undefined); // a bank's own: the @
  assert.equal(vpaApp('ravi'), undefined);
});

test('the pay bar says what was picked, or asks', () => {
  assert.equal(payLabel(), 'Choose how to pay');
  assert.equal(payLabel({ kind: 'upiApp', id: 'gpay' }), 'Pay with Google Pay');
  assert.equal(payLabel({ kind: 'vpa', vpa: 'ravi@ybl' }), 'Pay with ravi@ybl');
  assert.equal(payLabel({ kind: 'vpa', vpa: 'ravi' }), 'Add your UPI ID');
  assert.equal(payLabel({ kind: 'card' }), 'Pay with a card');
  assert.equal(payLabel({ kind: 'wallet', code: 'mobikwik' }), 'Pay with MobiKwik wallet');
});

test('one key per choice; the big three UPI apps lead', () => {
  assert.equal(payKey({ kind: 'vpa', vpa: 'anything' }), 'vpa');
  assert.notEqual(payKey({ kind: 'wallet', code: 'amazonpay' }), payKey({ kind: 'upiApp', id: 'amazonpay' }));
  assert.deepEqual(UPI_APPS.slice(0, 3).map((a) => a.name), ['Google Pay', 'PhonePe', 'Paytm']);
});

test('a pick is ready to pay unless it is a UPI ID that is not one yet', () => {
  assert.equal(payReady(), false);
  assert.equal(payReady({ kind: 'card' }), true);
  assert.equal(payReady({ kind: 'vpa', vpa: 'ravi' }), false);
  assert.equal(payReady({ kind: 'vpa', vpa: 'ravi@ybl' }), true);
  assert.equal(payName({ kind: 'wallet', code: 'payzapp' }), 'PayZapp wallet');
});

test('Razorpay says whose a UPI ID is, that there is none, or nothing', async () => {
  const real = globalThis.fetch;
  const answer = (body: unknown) => (globalThis.fetch = (async () => new Response(JSON.stringify(body))) as typeof fetch);
  try {
    answer({ success: true, customer_name: ' Ravi Kumar ' });
    assert.deepEqual(await verifyUpiId('ravi@ybl', 'rzp_test_x'), { name: 'Ravi Kumar' });
    answer({ success: false });
    assert.equal(await verifyUpiId('nobody@ybl', 'rzp_test_x'), 'invalid');
    answer({ error: { reason: 'invalid_vpa' } });
    assert.equal(await verifyUpiId('ravi@1', 'rzp_test_x'), 'invalid');
    answer({ error: { reason: 'server_error' } });
    assert.equal(await verifyUpiId('ravi@ybl', 'rzp_test_x'), null); // couldn't say, so not "no such ID"
    globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
    assert.equal(await verifyUpiId('ravi@ybl', 'rzp_test_x'), null);
    assert.equal(await verifyUpiId('ravi@ybl', ''), null); // no key yet
  } finally {
    globalThis.fetch = real;
  }
});

test('another pick or a code replaces an order only when nothing was taken on it', () => {
  const v = (status: string, bookingId: string | null = null) => replaceNext({ ok: true, data: { status, bookingId } as never });
  for (const s of ['created', 'failed', 'expired']) assert.equal(v(s), null, s);
  assert.deepEqual(v('pending'), { next: 'again', say: PAY_SAYS.payOpen }); // Review stays
  assert.deepEqual(v('confirming'), { next: 'confirming', say: PAY_SAYS.confirming });
  assert.deepEqual(v('paid', 'b1'), { next: 'ticket', bookingId: 'b1' });
  assert.deepEqual(v('paid'), { next: 'confirming', say: PAY_SAYS.confirming });
  for (const s of ['refundPending', 'refunded']) assert.deepEqual(v(s), { next: 'refunded', say: refundSays() }, s);
  for (const status of [0, 429, 502]) assert.deepEqual(replaceNext({ ok: false, status, error: { error: 'x', message: 'No.' } }), { next: 'again', say: PAY_SAYS.unknown });
});

// API39: the order checkout was opened on, or one a payOpen named, through each answer.
const stands = (status: string, bookingId: string | null = null) => ({ ok: true as const, data: { status, bookingId } as never });
const made = (orderId: string, already = false) => ({ ok: true as const, data: { orderId, already, amountPaise: 1, keyId: 'k', breakdown: { pricePaise: 1, feePaise: 0, feeIncluded: false, amountPaise: 1 } } });
const payOpen = (orderId?: string) => ({ ok: false as const, status: 409, error: { error: 'payOpen', message: PAY_SAYS.payOpen, orderId } });
const none = new Set<string>();

test('a payOpen after the sheet was reopened: its order is remembered, read before the next /pay, and its ticket opened', () => {
  assert.equal(checkFirst(undefined, 'vip', 'me'), false); // a new sheet knows of none
  const was = remember(undefined, payOpen('order_A'), none, 'vip', 'me')!;
  assert.deepEqual(was, { orderId: 'order_A', who: 'me' }); // for which pick isn't known
  for (const pick of ['vip', 'general']) assert.equal(checkFirst(was, pick, 'me'), true, pick);
  assert.equal(checkFirst(was, 'vip', 'someone else'), false);
  assert.deepEqual(firstNext(was, stands('paid', 'b1')), { next: 'ticket', bookingId: 'b1' });
  assert.deepEqual(firstNext(was, stands('confirming')), { next: 'confirming', say: PAY_SAYS.confirming });
  for (const s of ['created', 'failed', 'expired']) assert.equal(firstNext(was, stands(s)), null, s);
  for (const status of [0, 429, 502]) assert.deepEqual(firstNext(was, { ok: false, status, error: { error: 'x', message: 'No.' } }), { next: 'again', say: PAY_SAYS.unknown });
  // Still pending: /pay says. It refuses another pick, and gives that order's own pick the order back.
  assert.equal(firstNext(was, stands('pending')), 'ask');
  assert.equal(remember(was, payOpen('order_A'), none, 'vip', 'me'), was);
  assert.equal(checkAfter(was, false, made('order_A', true).data, 'me'), false);
  assert.deepEqual(remember(was, made('order_A', true), none, 'general', 'me'), { orderId: 'order_A', pick: 'general', who: 'me' });
  // Over an hour old, /pay lets another pick through: read again before it shows.
  assert.equal(checkAfter(was, false, made('order_B').data, 'me'), true);
  // A pick we know isn't asked about while it's pending.
  assert.deepEqual(firstNext({ ...was, pick: 'general' }, stands('pending')), { next: 'again', say: PAY_SAYS.payOpen });
});

test('the same pick given another order: the one before is read before that shows', () => {
  const was = { orderId: 'order_A', pick: 'general', who: 'me' };
  assert.equal(checkFirst(was, 'general', 'me'), false);
  assert.equal(checkFirst(was, 'vip', 'me'), true);
  assert.equal(checkAfter(was, false, made('order_A', true).data, 'me'), false); // its own
  assert.equal(checkAfter(was, false, made('order_B').data, 'me'), true);
  assert.equal(checkAfter(was, true, made('order_B').data, 'me'), false); // read already
  assert.equal(checkAfter(was, false, made('order_B').data, 'someone else'), false);
  assert.equal(checkAfter(undefined, false, made('order_B').data, 'me'), false);
  // What's remembered: kept by its own order and by every refusal; ended by another order; one from before this sheet instead.
  assert.equal(remember(was, made('order_A', true), new Set(['order_A']), 'general', 'me'), was);
  for (const e of ['fewLeft', 'booked', 'couponEnded', 'offline']) assert.equal(remember(was, { ok: false, status: 409, error: { error: e, message: 'No.' } }, none, 'general', 'me'), was, e);
  assert.equal(remember(was, payOpen(), none, 'general', 'me'), was); // an API that doesn't name it
  assert.deepEqual(remember(was, payOpen('order_X'), none, 'general', 'me'), { orderId: 'order_X', who: 'me' });
  assert.equal(remember(was, made('order_B'), none, 'general', 'me'), undefined);
  assert.equal(remember(was, made('order_B', true), new Set(['order_B']), 'general', 'me'), undefined);
  assert.deepEqual(remember(was, made('order_B', true), none, 'general', 'me'), { orderId: 'order_B', pick: 'general', who: 'me' });
  assert.equal(remember(was, made('order_B'), none, 'general', 'someone else'), was);
});

test('checkout: a closed sheet is not a failure; the pick opens its method; refund words', () => {
  assert.equal(checkoutCancelled({ code: 2, description: 'x' }, 'ios'), true);
  assert.equal(checkoutCancelled({ code: 0, description: 'x' }, 'android'), true);
  assert.equal(checkoutCancelled({ code: 2, description: 'Network error' }, 'android'), false);
  assert.equal(checkoutCancelled({ code: 1, reason: 'payment_cancelled' }, 'ios'), true);
  assert.equal(checkoutCancelled({ code: 1, description: 'Payment failed' }, 'ios'), false);
  assert.deepEqual(prefillOf({ kind: 'vpa', vpa: ' ravi@ybl ' }), { method: 'upi', vpa: 'ravi@ybl' });
  assert.deepEqual(prefillOf({ kind: 'upiApp', id: 'gpay' }), { method: 'upi' });
  assert.deepEqual(prefillOf({ kind: 'applePay' }), {});
  assert.deepEqual([refundWord('processed'), refundWord('failed'), refundWord('sent')], ['Refunded', 'Refund failed, retrying', 'Requested']);
});

test('paying: what the sheet does with each answer', () => {
  const order = { orderId: 'order_1', amountPaise: 123600, keyId: 'rzp_test_x', already: false, breakdown: { pricePaise: 120000, feePaise: 3600, feeIncluded: false, amountPaise: 123600 } };
  const no = (status: number, error: string, message = 'No.') => ({ ok: false as const, status, error: { error, message } });
  // The order: opened; "already" said once for one this sheet didn't make, silent for its own; off; changed; down.
  assert.deepEqual(orderNext({ ok: true, data: order }, new Set()), { next: 'open', order });
  const again = { ...order, already: true };
  assert.deepEqual(orderNext({ ok: true, data: again }, new Set()), { next: 'already', order: again, say: PAY_SAYS.already });
  assert.deepEqual(orderNext({ ok: true, data: again }, new Set(['order_1'])), { next: 'open', order: again });
  assert.deepEqual(orderNext(no(503, 'paymentsOff'), new Set()), { next: 'again', say: PAY_SAYS.off });
  assert.deepEqual(orderNext(no(409, 'fewLeft', 'Sold out'), new Set()), { next: 'reread', error: 'fewLeft', say: 'Sold out' });
  assert.deepEqual(orderNext(no(400, 'notAllowed', 'Not that name'), new Set()), { next: 'reread', error: 'notAllowed', say: 'Not that name' }); // back to where it's typed
  assert.deepEqual(orderNext(no(0, 'offline', 'Can’t reach Orbit.'), new Set()), { next: 'again', say: 'Can’t reach Orbit.' });
  assert.deepEqual(orderNext(no(400, 'free', 'It’s free.'), new Set()), { next: 'reread', error: 'free', say: 'It’s free.' });
  // A coupon (EVENT19): free by it is shown as an order is; its own refusals never read the event again, the rest do.
  const gratis = { free: true as const, breakdown: { pricePaise: 0, feePaise: 0, feeIncluded: false, amountPaise: 0, fullPaise: 79800, coupon: { code: 'ONUS', offPaise: 79800, percent: 100 } } };
  assert.deepEqual(orderNext({ ok: true, data: gratis }, new Set()), { next: 'open', order: gratis });
  // One that was on comes off; one just typed leaves the order there. At /book, only one that now costs something stays on.
  for (const e of ['couponUnknown', 'couponEnded', 'couponUsedUp', 'couponFew', 'couponNotFor', 'couponFreeFew', 'couponChanged', 'couponPays', 'tooManyCodes']) {
    const r = no(e === 'tooManyCodes' ? 429 : 409, e, 'Why.');
    assert.deepEqual(orderNext(r, new Set()), { next: 'code', say: 'Why.' }, e);
    assert.deepEqual(orderNext(r, new Set(), true), { next: 'kept', say: 'Why.' }, e);
    assert.equal(bookRefused(e, 'ONUS'), e === 'couponPays' ? 'reprice' : 'off', e);
  }
  // Their last payment for the event is still open (API39): Review stays, the event isn't read again, and a typed code leaves the order.
  assert.deepEqual(orderNext(no(409, 'payOpen', PAY_SAYS.payOpen), new Set()), { next: 'again', say: PAY_SAYS.payOpen });
  assert.deepEqual(orderNext(no(409, 'payOpen', PAY_SAYS.payOpen), new Set(), true), { next: 'kept', say: PAY_SAYS.payOpen });
  // With a code just typed: trouble that isn't the event's leaves the order too; the event's loses it, code or none.
  assert.deepEqual(orderNext(no(0, 'offline', 'Can’t reach Orbit.'), new Set(), true), { next: 'kept', say: 'Can’t reach Orbit.' });
  assert.deepEqual(orderNext(no(503, 'paymentsOff'), new Set(), true), { next: 'kept', say: PAY_SAYS.off });
  for (const e of ['changed', 'soldOut', 'answers', 'free'])
    for (const trying of [false, true]) {
      assert.deepEqual(orderNext(no(409, e, 'Why.'), new Set(), trying), { next: 'reread', error: e, say: 'Why.' }, e);
      assert.equal(bookRefused(e, 'ONUS'), 'other', e);
    }
  assert.equal(bookRefused('couponEnded'), 'other'); // no code went
  assert.deepEqual(orderNext({ ok: true, data: again }, new Set(), true), { next: 'open', order: again }); // Apply again after a lost answer

  // Verify after Razorpay took it.
  const v = (status: string, bookingId: string | null = null, reason?: string) => ({ ok: true as const, data: { status, bookingId, reason } as never });
  assert.deepEqual(paidNext(v('paid', 'b1')), { next: 'ticket', bookingId: 'b1' });
  assert.deepEqual(paidNext(v('confirming')), { next: 'confirming', say: PAY_SAYS.confirming });
  assert.deepEqual(paidNext(v('refundPending', null, 'fewLeft')), { next: 'refunded', say: PAY_SAYS.refunded });
  assert.deepEqual(paidNext(v('refundPending', null, 'cancelled')), { next: 'refunded', say: 'This event was cancelled. We’ve refunded you in full.' });
  assert.deepEqual(paidNext(v('refunded', null, 'booked')), { next: 'refunded', say: 'You already have this ticket. We’ve refunded this payment in full.' });
  assert.deepEqual(paidNext(no(400, 'badSignature', 'If money left your account, we’ll confirm or refund it on our own.')), {
    next: 'again',
    say: 'If money left your account, we’ll confirm or refund it on our own.',
  });
  assert.deepEqual(paidNext(no(404, 'notFound')), { next: 'confirming', say: PAY_SAYS.confirming }); // any other 4xx
  assert.deepEqual(paidNext(no(0, 'offline')), { next: 'confirming', say: PAY_SAYS.confirming });
  assert.deepEqual(paidNext(no(502, 'server')), { next: 'confirming', say: PAY_SAYS.confirming });

  // The order's status after checkout closed: only an untaken order lets Pay go again.
  assert.deepEqual(paidNext(v('created'), 'dismissed'), { next: 'again', say: PAY_SAYS.dismissed });
  assert.deepEqual(paidNext(v('failed'), 'failed'), { next: 'again', say: PAY_SAYS.failed });
  assert.deepEqual(paidNext(v('paid', 'b2'), 'dismissed'), { next: 'ticket', bookingId: 'b2' });
  assert.deepEqual(paidNext(v('confirming'), 'dismissed'), { next: 'confirming', say: PAY_SAYS.confirming });
  // Still open at Razorpay: pending; no status at all (offline, 5xx, 429): unknown. Pay stays on the same order.
  assert.deepEqual(paidNext(v('pending'), 'dismissed'), { next: 'again', say: PAY_SAYS.pending });
  assert.deepEqual(paidNext(no(0, 'offline'), 'dismissed'), { next: 'again', say: PAY_SAYS.unknown });
  assert.deepEqual(paidNext(no(502, 'paymentsDown'), 'failed'), { next: 'again', say: PAY_SAYS.unknown });
  assert.deepEqual(paidNext(no(429, 'tooMany'), 'dismissed'), { next: 'again', say: PAY_SAYS.unknown });
  assert.equal(refundSays(undefined), 'We couldn’t give you this ticket, so we’ve refunded you in full.');
});

test('every UPI app has its own Android package and iOS shortcode', () => {
  assert.equal(new Set(UPI_APPS.map((a) => a.android)).size, UPI_APPS.length);
  assert.equal(new Set(UPI_APPS.flatMap((a) => a.ios)).size, UPI_APPS.flatMap((a) => a.ios).length);
});

test('the phone’s UPI apps: ours first, in our order, then the rest', () => {
  const android = [{ appName: 'PhonePe', packageName: 'com.phonepe.app' }, { appName: 'Slice', packageName: 'indwin.c3.shareapp' }, { appName: 'GPay', packageName: 'com.google.android.apps.nbu.paisa.user' }];
  assert.deepEqual(upiOnPhone(android, 'android'), [
    { id: 'gpay', app: 'com.google.android.apps.nbu.paisa.user', name: 'Google Pay' },
    { id: 'phonepe', app: 'com.phonepe.app', name: 'PhonePe' },
    { id: 'indwin.c3.shareapp', app: 'indwin.c3.shareapp', name: 'Slice' },
  ]);
  // iOS: the SDK's { appName, shortcode }, or a bare name.
  const ios = [{ appName: { appName: 'PhonePe', shortcode: 'phonepe' } }, { appName: 'Google Pay' }, { appName: 'super.money' }];
  assert.deepEqual(upiOnPhone(ios, 'ios'), [
    { id: 'gpay', app: 'google_pay', name: 'Google Pay' },
    { id: 'phonepe', app: 'phonepe', name: 'PhonePe' },
    { id: 'supermoney', app: 'super', name: 'super.money' },
  ]);
  assert.deepEqual(upiOnPhone([], 'ios'), []);
  // Apps we don't list show too, after ours, as the phone names them (Zomato lists Kotak811 and slice).
  const more = [{ appName: 'slice', packageName: 'indwin.c3.shareapp', iconBase64: 'iVBOR' }, { appName: 'PhonePe', packageName: 'com.phonepe.app' }, { packageName: 'com.x.pay' }];
  assert.deepEqual(upiOnPhone(more, 'android'), [
    { id: 'phonepe', app: 'com.phonepe.app', name: 'PhonePe' },
    { id: 'indwin.c3.shareapp', app: 'indwin.c3.shareapp', name: 'slice', icon: 'iVBOR' },
    { id: 'com.x.pay', app: 'com.x.pay', name: 'com.x.pay' },
  ]);
  // As an iPhone reported them (27 Nov 2026): the shortcode under appPackageName.
  const iosMore = [
    { appName: { appName: 'Google Pay', appPackageName: 'google_pay' } },
    { appName: { appName: 'Slice', appPackageName: 'slice' } },
    { appName: { appName: 'Kotak811', appPackageName: 'kotakbank' } },
    { appName: 'Jupiter Money' },
  ];
  assert.deepEqual(upiOnPhone(iosMore, 'ios'), [
    { id: 'gpay', app: 'google_pay', name: 'Google Pay' },
    { id: 'slice', app: 'slice', name: 'Slice' },
    { id: 'kotakbank', app: 'kotakbank', name: 'Kotak811' },
  ]); // a bare name we don't list has no shortcode to open it by, so it's left out
  assert.equal(payName({ kind: 'upiApp', id: 'indwin.c3.shareapp', name: 'slice' }), 'slice');
  assert.equal(payName({ kind: 'upiApp', id: 'mobikwik', name: 'Mobikwik' }), 'Mobikwik'); // a wallet logo, not one of ours
});

test('a picked UPI app on this phone pays without the sheet', () => {
  const onPhone = [{ id: 'phonepe', app: 'com.phonepe.app', name: 'PhonePe' }];
  const o = { key: 'rzp_k', order_id: 'order_1', amount: 49900, description: 'Gig', email: 'a@b.in', contact: '+919999999999' };
  assert.deepEqual(directOf({ kind: 'upiApp', id: 'phonepe' }, onPhone, o), {
    key_id: 'rzp_k', order_id: 'order_1', amount: '49900', currency: 'INR', description: 'Gig', email: 'a@b.in', contact: '+919999999999',
    method: 'upi', '_[flow]': 'intent', upi_app_package_name: 'com.phonepe.app',
  });
  // The sheet: not a UPI app, not on the phone, can't tell, or no email / phone.
  assert.equal(directOf({ kind: 'card' }, onPhone, o), null);
  assert.equal(directOf({ kind: 'vpa', vpa: 'ravi@ybl' }, onPhone, o), null);
  assert.equal(directOf({ kind: 'upiApp', id: 'gpay' }, onPhone, o), null);
  assert.equal(directOf({ kind: 'upiApp', id: 'upi' }, onPhone, o), null);
  assert.equal(directOf({ kind: 'upiApp', id: 'phonepe' }, null, o), null);
  assert.equal(directOf(undefined, onPhone, o), null);
  assert.equal(directOf({ kind: 'upiApp', id: 'phonepe' }, onPhone, { ...o, email: '' }), null);
  assert.equal(directOf({ kind: 'upiApp', id: 'phonepe' }, onPhone, { ...o, contact: undefined }), null);
});

test('once the UPI app may have opened, the sheet never opens too', () => {
  assert.equal(directFinal({ description: 'anything' }, true, 'ios'), true);
  assert.equal(directFinal({ description: 'User Cancelled Payment' }, false, 'ios'), true);
  assert.equal(directFinal({ description: 'User pressed back button' }, false, 'ios'), true);
  assert.equal(directFinal({ code: 1, description: 'Something went wrong' }, false, 'ios'), false);
  assert.equal(directFinal(undefined, false, 'ios'), false);
  // Android: only Custom UI's pre-submit errors let the sheet retry; anything else is final.
  assert.equal(directFinal({ description: 'Failed to submit.' }, true, 'android'), false);
  assert.equal(directFinal({ description: 'Unable to start the payment.' }, true, 'android'), false);
  assert.equal(directFinal({ description: 'Payment failed' }, false, 'android'), true);
  assert.equal(directFinal(undefined, false, 'android'), true);
  assert.equal(checkoutCancelled({ code: 5, description: 'User pressed back button' }, 'android'), true);
});

test('the fee line shows its math only when the plan gives the order’s fee', () => {
  const o = { pricePaise: 59800, feePaise: 1794, feeIncluded: false, amountPaise: 61594 };
  assert.equal(feeMath(o, 2, '3+2'), '3% of ₹598');
  assert.equal(feeMath(o, 2, '5+0'), undefined); // the host changed plan since
  assert.equal(feeMath(o, 2), undefined);
  assert.equal(feeMath({ ...o, pricePaise: 59900, feePaise: 1798 }, 2, '3+2'), undefined); // rounded per seat: a paisa off 3% of ₹599
  assert.equal(feeMath({ ...o, feePaise: 0, feeIncluded: true }, 2, '3+2'), undefined);
});

test('Review with a coupon: feeTerms on the price after it gives the plan’s four totals, and the lines say its math', () => {
  // As the API answers /pay: General ₹399 × 2.
  const of = (terms: CouponTerms, plan: FeePlan = '5+0', included = false, count = 2) => {
    const unit = couponPrice(39900, terms);
    const t = feeTerms(unit, count, plan, included);
    return { pricePaise: t.pricePaise, feePaise: included ? 0 : t.buyerFeePaise, feeIncluded: included, amountPaise: t.amountPaise, fullPaise: 39900 * count, coupon: { code: 'ROAST20', offPaise: (39900 - unit) * count, percent: terms.percent } };
  };
  const roast = { percent: 20, offPaise: null };
  const rows: [FeePlan, boolean, string, string][] = [['5+0', false, '₹31.92', '₹670.32'], ['3+2', false, '₹19.16', '₹657.56'], ['5+0', true, 'Included', '₹638.40'], ['3+2', true, 'Included', '₹638.40']];
  for (const [plan, included, fee, total] of rows) {
    const b = of(roast, plan, included);
    assert.deepEqual([b.fullPaise, b.coupon.offPaise, b.pricePaise].map(formatPrice), ['₹798', '₹159.60', '₹638.40']);
    assert.deepEqual([feeSays(b), formatPrice(b.amountPaise)], [fee, total]);
    assert.equal(b.fullPaise - b.coupon.offPaise + b.feePaise, b.amountPaise);
    assert.equal(couponMath(b, 2), '20% off, 2 × ₹79.80');
  }
  assert.equal(feeMath(of(roast), 2, '5+0'), '5% of ₹638.40'); // on the price after the coupon
  assert.equal(couponMath(of({ percent: null, offPaise: 10000 }), 2), '2 × ₹100');
  assert.equal(couponMath(of({ percent: null, offPaise: 39900 }), 2), '2 × ₹399'); // an amount never reads as a percent
  assert.equal(couponMath(of({ percent: 100, offPaise: null }), 2), '100% off, 2 × ₹399');
  assert.equal(couponMath({ pricePaise: 79800, feePaise: 0, feeIncluded: false, amountPaise: 79800 }, 2), undefined);
  assert.deepEqual([' roast20 ', 'Roast 20', '  ', 'कोड'].map(codeOf), ['ROAST20', 'ROAST20', '', '']);
  assert.equal(codeTyping('  roast-20 abcdefghijklmnop'), 'ROAST20ABCDEFGHIJKLM'); // 20 of the code's own
  assert.deepEqual(['ROA', ' ro a', 'ROAS'].map(codeReady), [false, false, true]);
});
