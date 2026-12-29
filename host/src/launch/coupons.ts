// Coupons in Event Partner (EVENT19 C5, plan docs/context/event19-coupons-plan.md; boards EditCoupons, Coupon, CouponUsed
// and the Console's "later dates too", approved 29 Dec): Edit event's rows and the Coupon sheet. Pure, for node:test; the
// sheet is editSheets.tsx, the page app/edit.tsx. The draft, its checks and what's sent are the contract's couponForm.ts,
// the Console's too.
import { couponPrice, couponWorth, type EventRow, formatPrice, type TeamCoupon, type TeamEvent, type TicketType } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

// ---------- Edit event's rows ----------

/** "20% off", or "12 of 50 used" once used, after "Stopped" or "Ended". */
export function couponValue(c: TeamCoupon, now: number) {
  const over = c.stopped ? 'Stopped · ' : c.endsAt && Date.parse(c.endsAt) <= now ? 'Ended · ' : '';
  return over + (c.used ? `${whole(c.used)}${c.uses === null ? '' : ` of ${whole(c.uses)}`} used` : couponWorth(c));
}

// ---------- The sheet ----------

/** The code as typed: capitals don't matter, and nothing but letters and numbers goes in. */
export const codeOf = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Taken off's math, "12 × ₹79.80", only where it can't be wrong: every ticket loses the same, and it comes to the API's
 * figure. `used` counts someone still paying and tookOffPaise doesn't, and which ticket each was isn't sent. */
export function tookOffMath(c: TeamCoupon, types: readonly Pick<TicketType, 'pricePaise'>[]) {
  const cuts = new Set(types.map((t) => t.pricePaise - couponPrice(t.pricePaise, c)));
  const [cut] = cuts;
  return cuts.size === 1 && c.used > 0 && c.used * cut! === c.tookOffPaise ? `${whole(c.used)} × ${formatPrice(cut!)}` : '';
}

// ---------- Later dates (EVENT16) ----------

/** How many later dates of its series a coupon made or stopped here can reach: published and not ended, by (start, id), as
 * the Console's laterDates (console/src/edit.ts). null: not known (the host's events didn't load, or an Event lead, who
 * can't read them). A draft's dates are made when it's published, with its coupons, so it has none. */
export function laterDates(rows: readonly EventRow[] | null, e: Pick<TeamEvent, 'id' | 'startsAt' | 'series' | 'status'>, now: number): number | null {
  if (!e.series || !e.startsAt || e.status !== 'published') return 0;
  if (!rows) return null;
  const from = Date.parse(e.startsAt);
  return rows.filter((r) => {
    if (r.series?.id !== e.series!.id || r.status !== 'published' || !r.startsAt || !r.endsAt || Date.parse(r.endsAt) <= now) return false;
    const by = Date.parse(r.startsAt) - from;
    return by > 0 || (by === 0 && r.id > e.id);
  }).length;
}
