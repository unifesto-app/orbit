import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type EventRow, type TeamCoupon } from '@orbit/contract';

import { codeOf, couponValue, laterDates, tookOffMath } from './coupons.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const NOW = Date.parse('2027-01-02T12:00:00Z');
const GENERAL = { id: id(1), name: 'General', pricePaise: 39_900 }, FRONT = { id: id(2), name: 'Front row', pricePaise: 69_900 };
const TYPES = [GENERAL, FRONT];
const coupon = (o: Partial<TeamCoupon> = {}): TeamCoupon => ({ id: id(9), code: 'ROAST20', percent: 20, offPaise: null, uses: 50, endsAt: null, tickets: null, stopped: false, used: 0, tookOffPaise: 0, locked: false, createdAt: '2026-12-29T00:00:00.000Z', ...o });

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

test('a typed code: capitals, letters and numbers alone', () => assert.equal(codeOf('roast 20!'), 'ROAST20'));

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
});
