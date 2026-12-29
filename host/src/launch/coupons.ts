// Coupons in Event Partner (EVENT19 C5, plan docs/context/event19-coupons-plan.md; boards EditCoupons, Coupon, CouponUsed
// and the Console's "later dates too", approved 29 Dec): Edit event's rows and the Coupon sheet. Pure, for node:test; the
// sheet is editSheets.tsx, the page app/edit.tsx. Each ticket's new price is the contract's couponPrice, as /pay works it.
// `types` is always the priced ones (pricedTypes): a free ticket takes no coupon.
import { type CouponTerms, couponPrice, type EventRow, formatPrice, MAX_FREE_BY_COUPON, type TeamCoupon, type TeamEvent, type TicketType } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { and, quantityOf } from './editor.ts';

type Types = readonly Pick<TicketType, 'id' | 'name' | 'pricePaise'>[];
export const pricedTypes = <T extends Pick<TicketType, 'pricePaise'>>(list: readonly T[]) => list.filter((t) => t.pricePaise > 0);

// ---------- Edit event's rows ----------

export const couponWorth = (c: CouponTerms) => `${c.percent !== null ? `${c.percent}%` : formatPrice(c.offPaise!)} off`;
/** "20% off", or "12 of 50 used" once used, after "Stopped" or "Ended". */
export function couponValue(c: TeamCoupon, now: number) {
  const over = c.stopped ? 'Stopped · ' : c.endsAt && Date.parse(c.endsAt) <= now ? 'Ended · ' : '';
  return over + (c.used ? `${whole(c.used)}${c.uses === null ? '' : ` of ${whole(c.uses)}`} used` : couponWorth(c));
}

// ---------- The sheet ----------

/** The sheet as typed. `off` is a percent or whole rupees; `uses` blank is no limit; `skip`: the ticket types unticked. */
export type CouponDraft = { code: string; kind: 'percent' | 'amount'; off: string; uses: string; endsAt: string | null; skip: string[] };
export const couponDraft = (types: Types, c?: TeamCoupon | null): CouponDraft => ({
  code: c?.code ?? '',
  kind: c && c.percent === null ? 'amount' : 'percent',
  off: !c ? '' : String(c.percent ?? c.offPaise! / 100),
  uses: c?.uses?.toString() ?? '',
  endsAt: c?.endsAt ?? null,
  skip: c?.tickets ? types.filter((t) => !c.tickets!.includes(t.id)).map((t) => t.id) : [],
});
/** The code as typed: capitals don't matter, and nothing but letters and numbers goes in. */
export const codeOf = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '');

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The sheet once its coupon or the tickets were read again (`was` to `now`): what the host changed stays, the rest
 * follows. `locked`: an order was made on it meanwhile, so its code and what it takes off are the saved ones. */
export function followDraft(d: CouponDraft, was: CouponDraft, now: CouponDraft, locked: boolean): CouponDraft {
  const worth = !locked && (d.kind !== was.kind || d.off !== was.off) ? d : now; // the two go together
  return {
    code: !locked && d.code !== was.code ? d.code : now.code,
    kind: worth.kind,
    off: worth.off,
    uses: d.uses !== was.uses ? d.uses : now.uses,
    endsAt: d.endsAt !== was.endsAt ? d.endsAt : now.endsAt,
    skip: same(d.skip, was.skip) ? now.skip : d.skip,
  };
}

/** What's typed takes off, or null while it isn't a whole number from 1 (a percent to 100). */
export function termsOf({ kind, off }: Pick<CouponDraft, 'kind' | 'off'>): CouponTerms | null {
  const n = /^\d+$/.test(off) ? Number(off) : 0;
  if (n < 1 || (kind === 'percent' ? n > 100 : n > 1_000_000)) return null;
  return kind === 'percent' ? { percent: n, offPaise: null } : { percent: null, offPaise: n * 100 };
}

/** Each ticket with its math and new price, the line under them, and whether Done can go. */
export function couponView(d: CouponDraft, types: Types, c?: TeamCoupon | null) {
  const terms = termsOf(d);
  const uses = quantityOf(d.uses);
  const on = types.filter((t) => !d.skip.includes(t.id));
  const free = terms ? on.filter((t) => couponPrice(t.pricePaise, terms) === 0) : [];
  const few = !!c && uses !== null && uses !== c.uses && uses < c.used; // one it already passed can stay (late money)
  const stop = // why Done can't go, in the boards' words
    d.kind === 'percent' && Number(d.off) > 100 ? '100% is the most it can take off.'
    : few ? `${whole(c.used)} ${c.used === 1 ? 'is' : 'are'} used, so it can’t cover fewer.`
    : Number.isNaN(uses) ? (Number(d.uses) < 1 ? 'Leave it blank for no limit.' : '1,00,000 is the most it can cover.')
    : !on.length ? 'Pick a ticket.'
    : d.code && d.code.length < 4 ? 'A code is 4 to 20 letters and numbers.'
    : null;
  return {
    rows: types.map((t) => {
      const ticked = !d.skip.includes(t.id);
      const price = ticked && terms ? couponPrice(t.pricePaise, terms) : t.pricePaise;
      const full = formatPrice(t.pricePaise);
      return { id: t.id, name: t.name, on: ticked, math: !ticked ? 'Full price' : price < t.pricePaise ? `${full} − ${formatPrice(t.pricePaise - price)}` : full, price: formatPrice(price) };
    }),
    line: stop ?? (free.length ? `Makes ${and(free.map((t) => t.name))} free. Up to ${MAX_FREE_BY_COUPON} free tickets an event.` : c?.locked ? '' : 'You cover the discount. Orbit’s fee is worked out after it.'),
    ok: !stop && !!terms && d.code.length >= 4,
    why: stop ?? (d.code.length < 4 ? 'Add a code.' : !terms ? 'Add what it takes off.' : null), // ok's other side, in words
  };
}

/** What Done sends once couponView says ok: a new one whole, or only what changed on `c`; null with nothing changed. */
export function couponBody(d: CouponDraft, types: Types, c?: TeamCoupon | null): Record<string, unknown> | null {
  const was = couponDraft(types, c);
  const terms = termsOf(d)!;
  const on = types.filter((t) => !d.skip.includes(t.id)).map((t) => t.id);
  const b: Record<string, unknown> = {};
  if (!c || (!c.locked && d.code !== was.code)) b.code = d.code;
  if (!c || (!c.locked && (d.kind !== was.kind || Number(d.off) !== Number(was.off)))) Object.assign(b, terms.percent !== null ? { percent: terms.percent } : { offPaise: terms.offPaise });
  if (!c || d.uses !== was.uses) b.uses = quantityOf(d.uses);
  if (!c || d.endsAt !== was.endsAt) b.endsAt = d.endsAt;
  if (!c || !same([...d.skip].sort(), [...was.skip].sort())) b.tickets = on.length === types.length ? null : on;
  return Object.keys(b).length ? b : null;
}

/** Taken off's math, "12 × ₹79.80", only where it can't be wrong: every ticket loses the same, and it comes to the API's
 * figure. `used` counts someone still paying and tookOffPaise doesn't, and which ticket each was isn't sent. */
export function tookOffMath(c: TeamCoupon, types: Types) {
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
/** "The 5 later dates", "The later date", or "The later dates" when how many isn't known. */
export const laterWord = (n: number | null) => (n === 1 ? 'The later date' : n === null ? 'The later dates' : `The ${whole(n)} later dates`);
