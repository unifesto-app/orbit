import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PublicSlots, SlotHold, SlotTicket } from '@orbit/contract';

import { bookable, publicStarts } from '../../api/src/slots/rules.ts';
import { afterCancel, ASK_EVERY, cancelLine, cancelSum, cantCancel, confirmed, goingTo, holdLapsed, holdMsLeft, holdSheet, keptSlots, latestSlot, listState, NO_HOLD, type Opened, openOrders, PAY_OPEN, type Paid, payForHold, PAYS, payWord, slotCan, slotDays, slotLabel, slotMessage, slotOf, slotsApi, slotStatus, startsFor, unpackSlot, venueBar } from './slots.ts';
import { type Booked, pack } from './ticketStore.ts';

const H = '0b9d6a3e-1c2f-4f7a-9d1e-2a3b4c5d6e7f';

test('slotsApi: the X7 routes, public read unsigned, the rest signed in', async () => {
  const got: string[] = [];
  const rec = (signed: boolean) => async (method: string, path: string, body?: unknown) => {
    got.push(`${signed ? 'authed' : 'call'} ${method} ${path}${body ? ` ${JSON.stringify(body)}` : ''}`);
    return { ok: true as const, data: null as never };
  };
  const s = slotsApi({ call: rec(false), authed: rec(true) } as never);
  const b = { stationId: 's1', start: '2026-11-26T18:00:00.000Z', hours: 1, count: 2 };
  await s.publicSlots(H);
  await s.publicSlots(H, '2026-11-27');
  await s.hold(H, b);
  await s.confirm(H, 'c1');
  await s.letGo(H, 'c1');
  await s.mine();
  await s.one('c1');
  await s.cancel(H, 'c1');
  await s.askAlert(H, b);
  await s.dropAlert(H, 'a1');
  assert.deepEqual(got, [
    `call GET /public/venues/${H}/slots`,
    `call GET /public/venues/${H}/slots?day=2026-11-27`,
    `authed POST /venues/${H}/holds ${JSON.stringify(b)}`,
    `authed POST /venues/${H}/holds/c1/confirm`,
    `authed DELETE /venues/${H}/holds/c1`,
    'authed GET /me/slots',
    'authed GET /me/slots/c1',
    `authed POST /venues/${H}/holds/c1/cancel`,
    `authed POST /venues/${H}/alerts ${JSON.stringify(b)}`,
    `authed DELETE /venues/${H}/alerts/a1`,
  ]);
});

const hold: SlotHold = { id: 'c1', stationId: 's1', start: 'a', end: 'b', count: 1, holdEndsAt: null, status: 'paid', qr: 'q', code: 'ABCD2345' };
test('confirmed: booked, the 402 total to pay, or plain words', () => {
  assert.deepEqual(confirmed({ ok: true, data: hold }), { booked: hold });
  assert.deepEqual(confirmed({ ok: false, status: 402, error: { error: 'paymentNeeded', message: 'x', totalPaise: 120000 } as never }), { pay: 120000 });
  assert.deepEqual(confirmed({ ok: false, status: 409, error: { error: 'letGo', message: 'x' } }), { no: 'You let that hold go. Hold it again.' });
  assert.deepEqual(confirmed({ ok: false, status: 409, error: { error: 'full', message: 'x' } }), { no: slotMessage({ error: 'full', message: '' }) });
  // Unknown codes keep the API's own words (tooMany's two meanings, offline, signed out).
  assert.equal(slotMessage({ error: 'tooMany', message: 'Too many holds here in the last hour. Try again later.' }), 'Too many holds here in the last hour. Try again later.');
});

test('payForHold: order, checkout, the API’s word; booked, refunded, closed, off', async () => {
  assert.equal(PAYS, true);
  const order = { orderId: 'order_1', amountPaise: 51500, keyId: 'rzp_test_x', already: false, breakdown: { pricePaise: 50000, feePaise: 1500, feeIncluded: false, amountPaise: 51500 } };
  const hold = { id: 'c1', code: 'ABC123' } as unknown as SlotHold;
  // A fake API: each path answers what `answers` says; every call is recorded.
  const run = async (answers: Record<string, unknown>, opened: Opened) => {
    const calls: string[] = [];
    const authed = async (method: string, path: string) => {
      calls.push(`${method} ${path}`);
      const a = answers[`${method} ${path}`];
      return (a ?? { ok: false, status: 500, error: { error: 'x', message: 'x' } }) as never;
    };
    const r = await payForHold({ call: authed, authed } as never, H, 'c1', async () => opened);
    return { r, calls };
  };
  const ok = (data: unknown) => ({ ok: true, data });
  const paid = { paid: { id: 'pay_1', signature: 'sig' } };
  const base = { [`POST /venues/${H}/holds/c1/pay`]: ok(order) };

  // Paid: verify, then the confirm route hands back the code.
  const a = await run({ ...base, 'POST /payments/order_1/verify': ok({ status: 'paid', bookingId: null }), [`POST /venues/${H}/holds/c1/confirm`]: ok(hold) }, paid);
  assert.deepEqual(a.r, { booked: hold });
  assert.deepEqual(a.calls, [`POST /venues/${H}/holds/c1/pay`, 'POST /payments/order_1/verify', `POST /venues/${H}/holds/c1/confirm`]);
  // Paid but the slot filled: refunded, said so.
  const b = await run({ ...base, 'POST /payments/order_1/verify': ok({ status: 'refundPending', bookingId: null, reason: 'full' }) }, paid);
  assert.ok('no' in b.r && /filled up/.test(b.r.no));
  // Checkout closed: the order's status, nothing taken.
  const c = await run({ ...base, 'GET /payments/order_1': ok({ status: 'created', bookingId: null }) }, { closed: 'dismissed' });
  assert.deepEqual(c.r, { no: 'Payment not completed. Nothing was charged.', order: { id: 'order_1', open: false } });
  // Verified but not settled yet: confirming, never a reopen.
  const d = await run({ ...base, 'POST /payments/order_1/verify': ok({ status: 'confirming', bookingId: null }) }, paid);
  assert.ok('confirming' in d.r && d.r.orderId === 'order_1');
  // Verify lost on the way: money may have gone, so confirming, not a reopen.
  const v = await run({ ...base, 'POST /payments/order_1/verify': { ok: false, status: 0, error: { error: 'offline', message: 'x' } } }, paid);
  assert.ok('confirming' in v.r);
  // Already paid (an earlier try settled): the code, no checkout.
  const g = await run({ [`POST /venues/${H}/holds/c1/pay`]: { ok: false, status: 409, error: { error: 'booked', message: 'x' } }, [`POST /venues/${H}/holds/c1/confirm`]: ok(hold) }, paid);
  assert.deepEqual(g.r, { booked: hold });
  // The poll: settled paid books; still created waits; expired says nothing was taken.
  const api = (confirm: unknown) => ({ authed: async () => confirm }) as never;
  assert.deepEqual(await payWord(api(ok(hold)), H, 'c1', 'o', ok({ status: 'paid', bookingId: null }) as never), { booked: hold });
  assert.ok('confirming' in (await payWord(api(null), H, 'c1', 'o', ok({ status: 'created', bookingId: null }) as never)));
  assert.deepEqual(await payWord(api(null), H, 'c1', 'o', ok({ status: 'expired', bookingId: null }) as never, 'dismissed'), { no: 'Payment not completed. Nothing was charged.', order: { id: 'o', open: false } });
  // Payments off: checkout never opens.
  const e = await run({ [`POST /venues/${H}/holds/c1/pay`]: { ok: false, status: 503, error: { error: 'paymentsOff', message: 'x' } } }, paid);
  assert.ok('no' in e.r && /isn’t taking payments/.test(e.r.no));
  assert.equal(e.calls.length, 1);

  // Leaving the sheet lets the hold go only once the API says nothing was taken, or it went back, on every order tried
  // (APP43, APP45): from none open, this one, and an earlier one.
  const closed = (status: unknown) => run({ ...base, 'GET /payments/order_1': status }, { closed: 'failed' });
  const after = async (x: Promise<{ r: Paid }> | { r: Paid }) => {
    const { r } = await x;
    return [[], ['order_1'], ['order_0']].map((before) => openOrders(before, r).join());
  };
  const shut = ['', '', 'order_0'], open = ['order_1', 'order_1', 'order_0,order_1'], same = ['', 'order_1', 'order_0'];
  for (const s of ['created', 'failed', 'expired']) assert.deepEqual(await after(closed(ok({ status: s, bookingId: null }))), shut, s);
  assert.deepEqual(await after(b), shut); // refunded
  const waits = await closed(ok({ status: 'pending', bookingId: null })); // a UPI request still open
  assert.deepEqual(await after(waits), open);
  assert.ok('no' in waits.r && /your slot shows here/.test(waits.r.no));
  assert.deepEqual(await after(closed({ ok: false, status: 0, error: { error: 'offline', message: 'x' } })), open);
  const bad = run({ ...base, 'POST /payments/order_1/verify': { ok: false, status: 400, error: { error: 'badSignature', message: 'x' } } }, paid);
  assert.deepEqual(await after(bad), open);
  for (const x of [d, v]) assert.deepEqual(await after(x), open); // confirming
  assert.deepEqual(await after(e), same); // checkout never opened: whatever the last try left
  // The first order's UPI request waits; Pay again makes a second, closed twice (the second time reused): still the first.
  const second: Paid = { no: 'x', order: { id: 'order_2', open: false } };
  assert.deepEqual(openOrders(openOrders(openOrders([], waits.r), second), second), ['order_1']);
  // The status route's 10 a minute: the call as checkout closes, then the poll's.
  assert.ok(1 + Math.ceil(60_000 / ASK_EVERY) <= 10);
});

test('slotDays: 14 India days from the API first, Today and Tomorrow by the phone’s India date; across a month', () => {
  const noon = Date.parse('2026-11-29T12:00:00+05:30');
  const d = slotDays('2026-11-29', noon);
  assert.equal(d.length, 14);
  assert.deepEqual(d.slice(0, 3), [
    { day: '2026-11-29', label: 'Today' },
    { day: '2026-11-30', label: 'Tomorrow' },
    { day: '2026-12-01', label: 'Tue 1 Dec' },
  ]);
  assert.equal(d[13]!.day, '2026-12-12');
  // 1 AM on the 30th, a café still on the 29th's opening: the first day is yesterday, by its date.
  const late = slotDays('2026-11-29', Date.parse('2026-11-30T01:00:00+05:30'));
  assert.deepEqual(late.slice(0, 3).map((x) => x.label), ['Sun 29 Nov', 'Today', 'Tomorrow']);
  // 11 PM UTC is already the next day in India.
  assert.equal(slotDays('2026-11-30', Date.parse('2026-11-29T23:00:00Z'))[0]!.label, 'Today');
});

const at = (t: string) => `2026-11-26T${t}:00+05:30`;
const iso = (t: string) => new Date(Date.parse(at(t))).toISOString();
test('startsFor: every step the booking covers must be listed, the fewest free across them', () => {
  const gaming = { step: 30, free: [{ at: iso('20:00'), free: 3 }, { at: iso('20:30'), free: 1 }, { at: iso('21:00'), free: 4 }, { at: iso('21:30'), free: 2 }] };
  assert.deepEqual(startsFor(gaming, 1), [
    { at: Date.parse(at('20:00')), free: 1 },
    { at: Date.parse(at('20:30')), free: 1 },
    { at: Date.parse(at('21:00')), free: 2 },
  ]);
  assert.deepEqual(startsFor(gaming, 2), [{ at: Date.parse(at('20:00')), free: 1 }]);
  const pitch = { step: 60, free: [{ at: iso('20:00'), free: 0 }, { at: iso('21:00'), free: 1 }] };
  assert.deepEqual(startsFor(pitch, 1).map((x) => x.free), [0, 1]); // a full start is still listed
  assert.deepEqual(startsFor(pitch, 3), []);
});

test('the public read’s list and startsFor agree with what hold() takes: the last start is the last bookable one', () => {
  const week = Array(7).fill([11, 26]) as [number, number][]; // 11 AM to 2 AM
  const now = Date.parse(at('18:20'));
  const opens = Date.parse(at('11:00'));
  const closes = opens + 15 * 3_600_000;
  for (const step of [30, 60])
    for (const hours of [1, 2]) {
      const free = publicStarts(opens, closes, step, now).map((t) => ({ at: new Date(t).toISOString(), free: 1 }));
      const starts = startsFor({ step, free }, hours).map((x) => x.at);
      const ok = free.map((f) => Date.parse(f.at)).filter((t) => bookable(week, step, t, hours, now));
      assert.deepEqual(starts, ok, `step ${step}, ${hours}h`);
      assert.equal(starts.at(-1), closes - hours * 3_600_000, `step ${step}, ${hours}h ends at closing`);
    }
});

const tick: SlotHold = { ...hold, status: 'held', qr: null, code: null };
test('holdSheet: hold, confirm, booked; lapsed by the clock from receipt; a pick lets go; busy ignores picks', () => {
  const t0 = Date.parse(at('20:00'));
  let s = holdSheet(NO_HOLD, { t: 'busy' });
  assert.equal(holdSheet(s, { t: 'pick' }), s); // busy: a pick is ignored
  s = holdSheet(s, { t: 'held', hold: tick, at: t0 });
  assert.equal(s.busy, true);
  s = holdSheet(s, { t: 'done' });
  assert.equal(holdMsLeft(s, t0 + 30_000), 570_000); // from receipt, whatever the server's clock says
  assert.equal(holdMsLeft(s, t0 + 600_000), 0); // lapsed
  const booked = holdSheet(holdSheet(s, { t: 'busy' }), { t: 'booked', hold });
  assert.equal(booked.booked, hold);
  assert.equal(holdMsLeft(booked, t0), 0); // booked: no countdown
  assert.equal(holdSheet({ ...booked, busy: false }, { t: 'pick' }).booked, hold); // nor a pick, on its way to the ticket
  assert.deepEqual(holdSheet({ ...s, said: 'x', asked: true }, { t: 'pick' }), NO_HOLD); // a pick drops it all
  assert.equal(holdSheet({ ...s, said: 'x' }, { t: 'busy' }).said, null); // a new call clears the last word
  assert.equal(holdSheet(s, { t: 'asked' }).asked, true);
  // Paying: a pick can't drop it, it never lapses on the clock, and booked clears it.
  const p = holdSheet(s, { t: 'paying', orderId: 'o' });
  assert.equal(holdSheet(p, { t: 'pick' }), p);
  assert.equal(holdLapsed(p, t0 + 3_600_000), false);
  assert.equal(holdLapsed(holdSheet(p, { t: 'unpaid' }), t0 + 3_600_000), true);
  assert.equal(holdSheet(p, { t: 'booked', hold }).paying, null);
  // Its open orders outlast unpaid and a new try, and go with the hold.
  const o = holdSheet(holdSheet(holdSheet(p, { t: 'open', orders: ['o'] }), { t: 'unpaid' }), { t: 'busy' });
  assert.deepEqual(o.open, ['o']);
  // While one is open nothing else is picked; closed unpaid, the waiting line says so and picks work again.
  const waits = holdSheet(holdSheet(o, { t: 'done' }), { t: 'said', text: PAY_OPEN });
  assert.equal(holdSheet(waits, { t: 'pick' }), waits);
  const shut = holdSheet(waits, { t: 'open', orders: [] });
  assert.equal(shut.said, 'Payment not completed. Nothing was charged.');
  assert.deepEqual(holdSheet(shut, { t: 'pick' }), NO_HOLD);
  const refund = holdSheet({ ...waits, said: 'refunded' }, { t: 'open', orders: [] });
  assert.equal(refund.said, 'refunded'); // another order's refund isn't talked over
  assert.deepEqual(holdSheet(o, { t: 'held', hold: tick, at: t0 }).open, []);
});

test('venueBar: cheapest hour (off-peak too) and the next start with room', () => {
  const st = (pricePaise: number, free: { at: string; free: number }[], off?: number) =>
    ({ step: 30, pricePaise, offPeak: off ? { from: 10, to: 16, weekdays: false, pricePaise: off } : null, free }) as unknown as PublicSlots['stations'][number];
  const p = {
    day: '2026-11-26',
    opening: null,
    stations: [
      st(50000, [{ at: iso('20:00'), free: 0 }, { at: iso('20:30'), free: 0 }, { at: iso('21:00'), free: 2 }, { at: iso('21:30'), free: 2 }], 35000),
      st(40000, [{ at: iso('20:30'), free: 1 }]), // the last half hour before closing: no hour starts there
    ],
  };
  assert.deepEqual(venueBar(p), { fromPaise: 35000, next: Date.parse(at('21:00')) });
  assert.deepEqual(venueBar({ ...p, stations: [st(0, [])] }), { fromPaise: 0, next: null });
  assert.equal(venueBar({ ...p, stations: [] }), null);
});

// A booked slot (APP42): 7 to 8 PM tonight, paid ₹1,236 with ₹36 of it the fee, cancelled until 5 PM.
const day = (hm: string, d = '2026-12-23') => new Date(`${d}T${hm}:00+05:30`).toISOString();
const ms = (hm: string, d?: string) => Date.parse(day(hm, d));
const slot: SlotTicket = {
  id: 's1', venue: { id: H, slug: 'turf-town', name: 'Turf Town', kind: 'venue', city: 'Hyderabad', verified: true, logo: null }, area: 'Kondapur', address: 'Botanical Garden Road', lat: 17.4, lng: 78.3,
  station: { name: '5-a-side football', unit: 'pitch', whole: true }, start: day('19:00'), end: day('20:00'), count: 1, status: 'paid', noShow: false, qr: 'q', code: 'K7QX2M4P', admitted: 0, checkedInAt: null,
  paid: { amountPaise: 123600, feePaise: 3600 }, refundPaise: 0, cancel: { until: day('17:00'), backPaise: 120000 },
};
const free: SlotTicket = { ...slot, id: 'f1', paid: null, cancel: { until: slot.start, backPaise: 0 } };
const gone: SlotTicket = { ...slot, status: 'refunded', qr: null, code: null, cancel: null, refundPaise: 120000 };

test('a slot ticket: what’s booked, when, and why there’s no QR', () => {
  assert.equal(slotOf(slot), '5-a-side football');
  assert.equal(slotOf({ station: { name: 'Gaming PC', unit: 'PC', whole: false }, count: 3 }), '3 × PC');
  assert.equal(slotLabel(slot, ms('15:00')), 'Tonight, 7:00 to 8:00 PM');
  assert.equal(slotLabel(slot, ms('19:30')), 'Tonight, 7:00 to 8:00 PM'); // on now: still its times
  assert.equal(slotLabel(slot, ms('15:00', '2026-12-22')), 'Tomorrow, 7:00 to 8:00 PM');
  assert.equal(slotLabel(slot, ms('15:00', '2026-12-20')), 'Wed 23 Dec, 7:00 to 8:00 PM');
  assert.equal(slotLabel(slot, ms('00:30', '2026-12-24')), 'Wed 23 Dec, 7:00 to 8:00 PM'); // over
  assert.equal(slotLabel({ start: day('11:00'), end: day('12:00') }, ms('09:00')), 'Today, 11:00 AM to 12:00 PM');
  assert.equal(slotStatus(slot), undefined);
  assert.equal(slotStatus(gone), 'Cancelled');
  assert.equal(slotStatus({ status: 'released', noShow: false }), 'Cancelled'); // a ₹0 slot its player gave up
  assert.equal(slotStatus({ status: 'released', noShow: true }), 'Released, you didn’t check in');
});

test('cancelling: until the cut-off, with its day when it isn’t today; then the venue’s; from the start, nothing', () => {
  const at = (t: number, s = slot) => [slotCan(s, t), cancelLine(s, t)];
  assert.deepEqual(at(ms('17:00') - 1), [true, 'Until 5:00 PM']);
  assert.deepEqual(at(ms('17:00')), [false, 'Closed at 5:00 PM, ask the venue']);
  assert.deepEqual(at(ms('10:00', '2026-12-22')), [true, 'Until Wed 23 Dec · 5:00 PM']);
  assert.deepEqual(at(ms('01:00'), { ...slot, cancel: { until: day('22:00', '2026-12-22'), backPaise: 1 } }), [false, 'Closed yesterday at 10:00 PM, ask the venue']);
  assert.deepEqual(at(ms('19:00')), [false, undefined]);
  assert.deepEqual(at(ms('19:00') - 1, free), [true, 'Until 7:00 PM']);
  assert.deepEqual(at(ms('19:00'), free), [false, undefined]);
  assert.deepEqual(at(ms('10:00'), { ...slot, status: 'checked_in', cancel: null }), [false, undefined]);
  assert.deepEqual(at(ms('10:00'), gone), [false, undefined]);
  assert.equal(cantCancel(slot, ms('17:00')), 'Cancelling closed at 5:00 PM, ask the venue.');
  assert.equal(cantCancel(gone, ms('10:00')), 'This booking is cancelled.');
  assert.equal(cantCancel(slot, ms('19:00')), 'This booking can’t be cancelled any more.');
});

test('the cancel sum always adds up, a part refund before it too; none for a ₹0 slot', () => {
  assert.deepEqual(cancelSum(slot), { paid: 123600, fee: 3600, before: 0, back: 120000 });
  // Staff gave ₹100 back: the API sends back the rest of what's left, so nothing of the fee is kept.
  assert.deepEqual(cancelSum({ ...slot, refundPaise: 10000, cancel: { until: '', backPaise: 113600 } }), { paid: 123600, fee: 0, before: 10000, back: 113600 });
  assert.equal(cancelSum(free), null);
});

test('after a cancel: done, done with its answer lost, or refused in the API’s words', () => {
  const yes = { ok: true as const, data: { refundPaise: 120000 } };
  const offline = { ok: false as const, status: 0, error: { error: 'offline', message: 'Can’t reach Orbit.' } };
  const read = (data: SlotTicket) => ({ ok: true as const, data });
  assert.deepEqual(afterCancel(slot, yes, read(gone)), { slot: gone, note: { text: '₹1,200 is on its way', small: 'Your slot is cancelled' } });
  assert.deepEqual(afterCancel(slot, yes, offline), { slot: gone, note: { text: '₹1,200 is on its way', small: 'Your slot is cancelled' } });
  const f = afterCancel(free, { ok: true, data: { refundPaise: 0 } }, offline);
  assert.ok('slot' in f && f.slot.status === 'released' && slotStatus(f.slot) === 'Cancelled' && f.note.text === 'Your slot is cancelled');
  assert.deepEqual(afterCancel(slot, offline, read(gone)), { slot: gone, note: { text: 'Already cancelled', refunds: true } });
  const noShow = { ...gone, status: 'released' as const, noShow: true, refundPaise: 0 };
  assert.deepEqual(afterCancel(slot, offline, read(noShow)), { slot: noShow, note: { text: 'That slot was let go', small: 'No one checked in' } });
  assert.deepEqual(afterCancel(slot, offline, read({ ...gone, refundPaise: 0 })), { slot: { ...gone, refundPaise: 0 }, note: { text: 'Already cancelled' } }); // nothing came back, so no refund to see
  assert.deepEqual(afterCancel(slot, offline, read(slot)), { say: 'Can’t reach Orbit.' });
  assert.deepEqual(afterCancel(slot, offline, offline), { say: 'Can’t reach Orbit.' });
  // A read from before the cancel never brings the QR back.
  assert.equal(latestSlot(slot, gone), gone);
  assert.equal(latestSlot(null, gone), gone);
  assert.equal(latestSlot(gone, gone), gone);
  assert.equal(latestSlot(slot), slot);
});

test('the phone’s copy: its own account’s, until it’s over or cancelled', () => {
  const raw = pack('me', slot);
  assert.deepEqual(unpackSlot(raw, 'me', ms('19:59')), slot);
  assert.equal(unpackSlot(raw, 'me', ms('20:00')), null);
  assert.equal(unpackSlot(raw, 'other', ms('15:00')), null);
  assert.equal(unpackSlot(pack('me', gone), 'me', ms('15:00')), null);
  assert.equal(unpackSlot(pack('me', { id: 's1' }), 'me', ms('15:00')), null);
  const later = { ...slot, id: 's2', start: day('21:00'), end: day('22:00') };
  assert.deepEqual(keptSlots([pack('me', later), raw, 'junk', pack('other', slot)], 'me', ms('15:00')).map((s) => s.id), ['s1', 's2']);
});

test('slots and event tickets in one list by when they start; one read failing never hides the other', () => {
  const ev = (id: string, startsAt: string) => ({ id, startsAt });
  const rows = goingTo([ev('e1', day('18:00')), ev('e2', day('09:00', '2026-12-26'))], (e) => e.startsAt, [slot, { ...slot, id: 'old', end: day('14:00') }, gone], ms('15:00'));
  assert.deepEqual(rows.map((r) => r.id), ['e1', 's1', 'e2']);
  assert.ok(rows[1]!.slot && rows[0]!.event);
  assert.deepEqual(goingTo([ev('e1', day('18:00'))], (e) => e.startsAt, null, ms('15:00')).map((r) => r.id), ['e1']);

  const s = (over: Partial<Booked<unknown>>): Booked<unknown> => ({ owner: 'me', data: null, error: null, fresh: true, ...over });
  const read = s({ data: [] }), down = s({ error: { error: 'offline', message: 'No signal.' } }), old = s({ error: { error: 'notFound', message: 'x' } });
  assert.deepEqual(listState(read, old, 0), { is: 'empty' }); // an API from before slots
  assert.deepEqual(listState(read, down, 2), { is: 'list' });
  assert.deepEqual(listState(read, down, 0), { is: 'failed', message: 'No signal.' });
  assert.deepEqual(listState(read, s({}), 0), { is: 'wait' });
  assert.deepEqual(listState(s({}), read, 0), { is: 'wait' });
  assert.deepEqual(listState(s({}), read, 1), { is: 'list' });
  assert.deepEqual(listState(down, read, 1), { is: 'failed', message: 'No signal.' }); // said under the slots
  assert.deepEqual(listState(read, read, 0), { is: 'empty' });
});
