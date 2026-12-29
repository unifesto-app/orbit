import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EditCoupon, type EventRow, NewCoupon, type TeamCoupon } from '@orbit/contract';

import { codeOf, couponBody, type CouponDraft, couponDraft, couponValue, couponView, followDraft, laterDates, laterWord, pricedTypes, tookOffMath } from './coupons.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const NOW = Date.parse('2027-01-02T12:00:00Z');
const GENERAL = { id: id(1), name: 'General', pricePaise: 39_900 }, FRONT = { id: id(2), name: 'Front row', pricePaise: 69_900 };
const TYPES = [GENERAL, FRONT];
const coupon = (o: Partial<TeamCoupon> = {}): TeamCoupon => ({ id: id(9), code: 'ROAST20', percent: 20, offPaise: null, uses: 50, endsAt: null, tickets: null, stopped: false, used: 0, tookOffPaise: 0, locked: false, createdAt: '2026-12-29T00:00:00.000Z', ...o });
const typed = (o: Partial<CouponDraft> = {}, c?: TeamCoupon): CouponDraft => ({ ...(c ? couponDraft(TYPES, c) : { ...couponDraft(TYPES), code: 'ROAST20', off: '20' }), ...o });

test('a row: what it takes off, then how many are used, and when it’s over', () => {
  const v = (o: Partial<TeamCoupon>) => couponValue(coupon(o), NOW);
  assert.equal(v({}), '20% off');
  assert.equal(v({ percent: null, offPaise: 10_000 }), '₹100 off');
  assert.equal(v({ used: 12 }), '12 of 50 used');
  assert.equal(v({ used: 12, uses: null }), '12 used');
  assert.equal(v({ stopped: true }), 'Stopped · 20% off');
  assert.equal(v({ stopped: true, used: 12, endsAt: '2027-01-01T00:00:00.000Z' }), 'Stopped · 12 of 50 used');
  assert.equal(v({ used: 51, endsAt: '2027-01-02T12:00:00.000Z' }), 'Ended · 51 of 50 used');
  assert.equal(v({ endsAt: '2027-01-03T00:00:00.000Z' }), '20% off');
});

test('each ticket’s math and price as the board has them; one unticked is full price', () => {
  assert.deepEqual(couponView(typed(), TYPES).rows.map((r) => [r.math, r.price]), [['₹399 − ₹79.80', '₹319.20'], ['₹699 − ₹139.80', '₹559.20']]);
  assert.deepEqual(couponView(typed({ skip: [id(2)] }), TYPES).rows[1], { id: id(2), name: 'Front row', on: false, math: 'Full price', price: '₹699' });
  assert.deepEqual(couponView(typed({ off: '' }), TYPES).rows[0], { id: id(1), name: 'General', on: true, math: '₹399', price: '₹399' });
  // Never between free and ₹1: ₹50 off a ₹50.50 ticket stops at ₹1, and the math is what it really takes off.
  const odd = couponView(typed({ kind: 'amount', off: '50' }), [{ ...GENERAL, pricePaise: 5_050 }]).rows[0]!;
  assert.deepEqual([odd.math, odd.price], ['₹50.50 − ₹49.50', '₹1']);
  assert.deepEqual(pricedTypes([GENERAL, { ...FRONT, pricePaise: 0 }]), [GENERAL]);
});

test('the line, and when Done can go', () => {
  const v = (o: Partial<CouponDraft>, c?: TeamCoupon) => { const { line, ok } = couponView(typed(o, c), TYPES, c); return [line, ok]; };
  assert.deepEqual(v({}), ['You cover the discount. Orbit’s fee is worked out after it.', true]);
  assert.deepEqual(v({ off: '100' }), ['Makes General and Front row free. Up to 5 free tickets an event.', true]);
  assert.deepEqual(v({ kind: 'amount', off: '399' }), ['Makes General free. Up to 5 free tickets an event.', true]);
  assert.deepEqual(v({ off: '101' }), ['100% is the most it can take off.', false]);
  assert.deepEqual(v({ skip: [id(1), id(2)] }), ['Pick a ticket.', false]);
  assert.deepEqual(v({ uses: '0' }), ['Leave it blank for no limit.', false]);
  assert.deepEqual(v({ uses: '100001' }), ['1,00,000 is the most it can cover.', false]);
  assert.deepEqual(v({ code: 'ABC' }), ['A code is 4 to 20 letters and numbers.', false]);
  for (const o of [{ code: '' }, { off: '' }, { off: '0' }]) assert.equal(v(o)[1], false);
  const used = coupon({ used: 12, locked: true });
  assert.deepEqual(v({}, used), ['', true]);
  assert.deepEqual(v({ uses: '11' }, used), ['12 are used, so it can’t cover fewer.', false]);
  assert.deepEqual(v({ uses: '' }, used), ['', true]);
  assert.deepEqual(v({}, coupon({ used: 51, locked: true })), ['', true]); // late money took it past its own limit
  assert.equal(couponView(typed({ code: '' }), TYPES).why, 'Add a code.');
  assert.equal(couponView(typed(), TYPES).why, null);
});

test('Done sends a new one whole, and only what changed on one there', () => {
  const made = couponBody(typed({ uses: '50' }), TYPES);
  assert.deepEqual(made, { code: 'ROAST20', percent: 20, uses: 50, endsAt: null, tickets: null });
  assert.ok(NewCoupon.safeParse({ ...made, later: true }).success);
  assert.deepEqual(couponBody(typed({ kind: 'amount', off: '100', skip: [id(2)] }), TYPES), { code: 'ROAST20', offPaise: 10_000, uses: null, endsAt: null, tickets: [id(1)] });
  const c = coupon();
  assert.equal(couponBody(typed({}, c), TYPES, c), null);
  const edit = couponBody(typed({ kind: 'amount', off: '20', uses: '' }, c), TYPES, c);
  assert.deepEqual(edit, { offPaise: 2_000, uses: null });
  assert.ok(EditCoupon.safeParse(edit).success);
  const all = coupon({ tickets: [id(2), id(1)] }); // every one ticked by name is every ticket: nothing changed
  assert.equal(couponBody(typed({}, all), TYPES, all), null);
  const locked = coupon({ locked: true });
  assert.deepEqual(couponBody(typed({ code: 'OTHER', off: '50', skip: [id(1)] }, locked), TYPES, locked), { tickets: [id(2)] });
  assert.equal(codeOf('roast 20!'), 'ROAST20');
});

test('a coupon left with no ticket never becomes every ticket by itself', () => {
  const none = coupon({ tickets: [], stopped: true });
  assert.deepEqual(couponDraft(TYPES, none).skip, [id(1), id(2)]);
  assert.equal(couponView(couponDraft(TYPES, none), TYPES, none).why, 'Pick a ticket.');
});

test('read again under the sheet: what was typed stays, the rest follows, and once locked the code is the saved one', () => {
  const was = couponDraft(TYPES, coupon());
  const now = couponDraft(TYPES, coupon({ code: 'ROAST30', percent: 30, uses: 80 }));
  assert.deepEqual(followDraft({ ...was, uses: '60' }, was, now, false), { ...now, uses: '60' });
  assert.deepEqual(followDraft({ ...was, kind: 'amount', off: '100' }, was, now, false), { ...now, kind: 'amount', off: '100' });
  assert.deepEqual(followDraft({ ...was, code: 'MINE', off: '5', skip: [id(1)] }, was, now, true), { ...now, skip: [id(1)] });
});

test('Taken off shows its math only when it can’t be wrong', () => {
  const used = coupon({ used: 12, tookOffPaise: 95_760, locked: true });
  assert.equal(tookOffMath(used, [GENERAL]), '12 × ₹79.80');
  assert.equal(tookOffMath({ ...used, used: 13 }, [GENERAL]), ''); // one is still being paid for
  assert.equal(tookOffMath(used, TYPES), ''); // which ticket each was on isn't known
  assert.equal(tookOffMath(coupon({ percent: null, offPaise: 10_000, used: 3, tookOffPaise: 30_000 }), TYPES), '3 × ₹100');
  assert.equal(tookOffMath(coupon({ locked: true }), [GENERAL]), '');
});

test('later dates: the series’ published ones after this, not ended', () => {
  const series = { id: id(7), every: 'week' as const, until: null, count: 6, index: 0 };
  const row = (n: number, startsAt: string, o: Partial<EventRow> = {}) => ({ id: id(n), status: 'published', series, startsAt, endsAt: new Date(Date.parse(startsAt) + 7_200_000).toISOString(), ...o }) as EventRow;
  const e = { id: id(3), startsAt: '2027-01-09T15:30:00.000Z', series, status: 'published' as const };
  const rows = [row(2, '2027-01-02T15:30:00.000Z'), row(3, e.startsAt), row(4, '2027-01-16T15:30:00.000Z'), row(5, '2027-01-23T15:30:00.000Z'), row(6, '2027-01-30T15:30:00.000Z', { status: 'cancelled' }), row(8, '2027-01-16T15:30:00.000Z', { series: null })];
  assert.equal(laterDates(rows, e, NOW), 2);
  assert.equal(laterDates(null, e, NOW), null);
  assert.equal(laterDates(null, { ...e, series: null }, NOW), 0);
  assert.equal(laterDates(rows, { ...e, status: 'draft' }, NOW), 0);
  assert.deepEqual([5, 1, null].map(laterWord), ['The 5 later dates', 'The later date', 'The later dates']);
});
