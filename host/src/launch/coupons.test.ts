import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EditCoupon, type EventRow, NewCoupon, type TeamCoupon } from '@orbit/contract';

import { codeOf, couponBody, type CouponDraft, couponDraft, couponPills, couponRefusal, couponSeen, couponValue, couponView, followDraft, laterDates, laterWord, pricedTypes, sameSeen, startAgain, tookOffMath } from './coupons.ts';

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
  assert.deepEqual(made, { code: 'ROAST20', percent: 20, uses: 50, endsAt: null, tickets: null, later: false });
  assert.ok(NewCoupon.safeParse(made).success);
  assert.equal(couponBody(typed(), TYPES, null, true)!.later, true);
  assert.ok(!('later' in couponBody(typed({ uses: '9' }, coupon()), TYPES, coupon(), true)!)); // an edit is this date's alone
  assert.deepEqual(couponBody(typed({ kind: 'amount', off: '100', skip: [id(2)] }), TYPES), { code: 'ROAST20', offPaise: 10_000, uses: null, endsAt: null, tickets: [id(1)], later: false });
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

test('read again under the sheet: what was typed stays, the rest follows', () => {
  const was = couponSeen(TYPES, coupon());
  const now = couponSeen(TYPES, coupon({ code: 'ROAST30', percent: 30, uses: 80 }));
  assert.deepEqual(followDraft({ ...was.saved, uses: '60' }, was, now), { ...now.saved, uses: '60' });
  assert.deepEqual(followDraft({ ...was.saved, kind: 'amount', off: '100' }, was, now), { ...now.saved, kind: 'amount', off: '100' });
});

test('a lock alone is followed: the saved code and discount come back, whatever was typed, and the rest stays', () => {
  const open = couponSeen(TYPES, coupon()), c = coupon({ locked: true }), locked = couponSeen(TYPES, c);
  assert.ok(sameSeen(open, couponSeen(TYPES, coupon({ used: 3 }))));
  assert.ok(!sameSeen(open, locked) && !sameSeen(locked, open));
  for (const t of [{ off: '50' }, { off: '' }, { off: '101' }, { kind: 'amount' as const, off: '' }, { code: 'AB' }]) {
    const d = followDraft({ ...open.saved, ...t, uses: '60', skip: [id(1)] }, open, locked);
    assert.deepEqual(d, { ...open.saved, uses: '60', skip: [id(1)] });
    assert.deepEqual([couponView(d, TYPES, c).ok, couponBody(d, TYPES, c)], [true, { uses: 60, tickets: [id(2)] }]);
  }
  assert.deepEqual(followDraft({ ...open.saved, uses: '60' }, locked, open), { ...open.saved, uses: '60' }); // and back
});

test('a ticket type that came meanwhile: unticked once the host has changed a tick, else as the coupon has it', () => {
  const more = [...TYPES, { id: id(3), name: 'Balcony', pricePaise: 29_900 }];
  for (const c of [null, coupon()]) {
    const was = couponSeen(TYPES, c), now = couponSeen(more, c);
    assert.deepEqual(followDraft({ ...was.saved, skip: [id(2)] }, was, now).skip, [id(2), id(3)]);
    assert.deepEqual(followDraft(was.saved, was, now).skip, []);
  }
  const front = coupon({ tickets: [id(2)] });
  assert.deepEqual(followDraft({ ...couponDraft(TYPES, front), skip: [] }, couponSeen(TYPES, front), couponSeen(more, front)).skip, [id(3)]);
});

test('the pills: stop once locked or with later dates, delete until locked, start once stopped', () => {
  const p = (o: Partial<TeamCoupon>, later: number | null = 0) => couponPills(coupon(o), later);
  assert.deepEqual(couponPills(null, 5), []);
  assert.deepEqual(p({}), ['delete']);
  assert.deepEqual([p({}, 5), p({}, null)], [['stop', 'delete'], ['stop', 'delete']]);
  assert.deepEqual(p({ locked: true }), ['stop']); // 0 used too
  assert.deepEqual(p({ locked: true, stopped: true }, 5), ['start']);
  assert.deepEqual(p({ stopped: true }), ['start', 'delete']);
});

test('Start it again saves first, and a sheet that can’t be saved or a refused save starts nothing', async () => {
  const run = async (why: string | null, saved: string | null) => {
    const did: string[] = [];
    const say = await startAgain(why, async () => (did.push('save'), saved), async () => (did.push('start'), null));
    return [say, did];
  };
  assert.deepEqual(await run(null, null), [null, ['save', 'start']]);
  assert.deepEqual(await run(null, 'No'), ['No', ['save']]);
  assert.deepEqual(await run('Pick a ticket.', null), ['Pick a ticket.', []]);
  assert.equal(await startAgain(null, () => null, async () => 'Refused'), 'Refused'); // nothing to save
});

test('a lead without every later date is told so; any other refusal is the API’s', () => {
  const gone = { status: 404, error: { message: 'There’s nothing here.' } }, o = { lead: true, later: true, here: true, stop: false };
  assert.equal(couponRefusal(gone, o), 'You don’t lead every later date. Turn off Later dates too.');
  assert.equal(couponRefusal(gone, { ...o, stop: true }), 'You don’t lead every later date. Choose Only this date.');
  for (const no of [{ later: false }, { here: false }, { lead: false }]) assert.equal(couponRefusal(gone, { ...o, ...no }), gone.error.message);
  assert.equal(couponRefusal({ status: 409, error: { message: 'You already have ROAST20.' } }, o), 'You already have ROAST20.');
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
  assert.equal(laterDates(rows, e, Date.parse(rows[2]!.endsAt!)), 1); // the first of them has ended
  assert.equal(laterDates(null, e, NOW), null);
  assert.equal(laterDates(null, { ...e, series: null }, NOW), 0);
  assert.equal(laterDates(rows, { ...e, status: 'draft' }, NOW), 0);
  assert.deepEqual([5, 1, null].map(laterWord), ['The 5 later dates', 'The later date', 'The later dates']);
});
