// Payments, a payment and Bookings (Payments3, Payment3, PaymentRefund3, Bookings3; Galaxy's /money/payments,
// /money/payments/[id] and /money/bookings), pure for Node's tests (money.test.ts). All of the app's money logic for
// these pages is here; the screens under app/(in)/(staff)/money/ only draw it. Money is whole paise from the API's
// integer fields, summed as integers; inr() and rupees() only to show it. Typed rupees go through format.ts's paise().
import {
  BOOKING_STATUS_WORDS,
  hasPage,
  PAYMENT_STATUS_WORDS,
  PAYMENT_STATUSES,
  type PaymentDetail,
  type PaymentRow,
  type RefundRow,
  REFUND_STATUS_WORDS,
  type Staff,
  type StaffBooking,
} from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { inr, paise, when } from './format.ts';
import { sentLabel } from './requests.ts';
import { BOOKING_TONES, PAYMENT_TONES, REFUND_TONES, type Tone } from './status.ts';

// ---------- Showing money ----------

/** Paise always with two decimals, as Payment3's statement draws them: ₹610.00, ₹580.06, −₹14.40. */
export function rupees(p: number): string {
  const a = Math.abs(p);
  const s = `₹${whole(Math.floor(a / 100))}.${String(a % 100).padStart(2, '0')}`;
  return p < 0 ? `−${s}` : s;
}

/** Basis points as a percent: 300 is "3%", 250 "2.5%", 125 "1.25%". */
export function pct(bps: number): string {
  const rest = bps % 100;
  return `${Math.floor(bps / 100)}${rest ? `.${String(rest).padStart(2, '0').replace(/0$/, '')}` : ''}%`;
}

/** The fee plan as Payment3 draws it, with Galaxy's "fee in the price": "3% + 2%", "5% + 0%, fee in the price". */
export const planWords = (p: Pick<PaymentRow, 'plan' | 'feeIncluded'>) => `${p.plan.split('+').map((n) => `${n}%`).join(' + ')}${p.feeIncluded ? ', fee in the price' : ''}`;

// ---------- Payments list ----------

// Payments3's chips in its order (All, Paid, Refunded, Failed, Created), then Galaxy's other two tabs.
const CHIP_ORDER = ['paid', 'refunded', 'failed', 'created', 'refundPending', 'expired'] as const;
export const PAYMENT_CHIPS = [{ key: 'all', label: 'All' }, ...CHIP_ORDER.map((key) => ({ key, label: PAYMENT_STATUS_WORDS[key] }))];

/** GET /galaxy/money/payments as Galaxy builds it: a known status only ('all' sends none), the id typed, the page. */
export function paymentsPath(chip: string | undefined, q: string, page: number) {
  const status = (PAYMENT_STATUSES as readonly string[]).includes(chip ?? '') ? chip : undefined;
  return `/galaxy/money/payments?${status ? `status=${status}&` : ''}${q ? `q=${encodeURIComponent(q)}&` : ''}page=${page}`;
}

/** A Payments3 row: the buyer, the event (or the venue's slot), seats and when; the amount, and a tag unless paid. */
export function paymentRow(p: PaymentRow, now = Date.now()) {
  const what = p.kind === 'slot' ? 'Slot' : `${p.quantity} ${p.quantity === 1 ? 'ticket' : 'tickets'}`;
  return {
    face: initials(p.userName),
    title: p.userName ?? 'No name yet',
    sub: [p.eventTitle ?? p.hostName, what, sentLabel(p.createdAt, now)].join(' · '),
    amount: inr(p.amountPaise),
    tag: p.status === 'paid' ? undefined : { text: PAYMENT_STATUS_WORDS[p.status], tone: PAYMENT_TONES[p.status] },
  };
}

// ---------- One payment's statement ----------

// n / d rounded half up, for whole non-negative paise: the API's own (api/src/payments/galaxy.ts).
const halfUp = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));

/** What came back on this sale, as the API's refundsOf: every refund of this payment's own Razorpay payment, whatever
 * its status (a refund of a second payment on the same order is that money's, not this sale's), in all (`n`) and by
 * where it stands; `cancel` when one was the buyer's own cancel (kind "request"). */
export function backOf(d: Pick<PaymentDetail, 'payment' | 'refunds'>) {
  const own = d.refunds.filter((r) => d.payment.razorpayPaymentId != null && r.razorpayPaymentId === d.payment.razorpayPaymentId);
  const sum = (keep: (r: RefundRow) => boolean) => own.filter(keep).reduce((total, r) => total + r.amountPaise, 0);
  return {
    n: sum(() => true),
    processed: sum((r) => r.status === 'processed'),
    going: sum((r) => r.status === 'requested' || r.status === 'sent'),
    failed: sum((r) => r.status === 'failed'),
    cancel: own.some((r) => r.kind === 'request'),
  };
}

/** The host's side of a sale, the API's saleMoney exactly: the price less the commission and any included fee (both
 * handed back in proportion to the price refunded), less the price refunded. A refund counts against the price first.
 * One change: a free sale (price 0) gives 0 where the API's halfUp would divide by 0. */
export function saleMoney(p: Pick<PaymentRow, 'unitPricePaise' | 'quantity' | 'commissionPaise' | 'buyerFeePaise' | 'feeIncluded'>, r: { n: number; cancel: boolean }) {
  const price = p.unitPricePaise * p.quantity;
  const undone = r.cancel ? price : Math.min(r.n, price);
  const commission = price ? p.commissionPaise - halfUp(p.commissionPaise * undone, price) : 0;
  const included = p.feeIncluded && price ? p.buyerFeePaise - halfUp(p.buyerFeePaise * undone, price) : 0;
  return { price, undone, commission, included, earnings: price - commission - included - undone };
}

export type StatementLine = { label: string; paise: number; sub?: string; total?: boolean };

/** Razorpay took the money: paid, or (some of) it on its way back. Created, failed and expired captured nothing. */
export const captured = (p: Pick<PaymentRow, 'status'>) => p.status === 'paid' || p.status === 'refundPending' || p.status === 'refunded';

/**
 * Payment3's statement. The price group: the seats at full price, what a coupon took off them (EVENT19), the buyer fee when it's on top, then
 * Charged; for a payment nothing was captured on (created, failed, expired) that total is "Order total" and there is
 * no second group (`goes` null). Where it goes, captured only, ending in Charged (amountPaise):
 * - what came back, split as Back to buyer (processed), Going back (requested or sent) and Refund failed;
 * - Host earns (saleMoney; "cancelled" on a buyer's own cancel);
 * - Orbit keeps: the fee on top less any of it refunded, the included fee and the commission it still holds, less
 *   Razorpay's fee (its sub says so, or that Razorpay hasn't reported it yet);
 * - Razorpay's fee with its GST, once Razorpay has reported it.
 * Every figure is the API's integer paise or an integer sum of them.
 */
export function statement(d: Pick<PaymentDetail, 'payment' | 'refunds'>) {
  const p = d.payment;
  const off = p.couponOffPaise ?? 0; // each ticket's; unitPricePaise is the price after it
  const full = p.unitPricePaise + off;
  const took = captured(p);
  const charged: StatementLine[] = [
    { label: `${p.quantity} × ${inr(full)}`, paise: full * p.quantity },
    ...(p.couponCode ? [{ label: `Coupon ${p.couponCode} · ${p.quantity} × ${inr(off)}`, paise: -off * p.quantity }] : []),
    ...(p.feeIncluded ? [] : [{ label: `Buyer fee · ${pct(p.buyerFeeBps)} on top`, paise: p.buyerFeePaise }]),
    { label: took ? 'Charged' : 'Order total', paise: p.amountPaise, total: true },
  ];
  if (!took) return { charged, goes: null };

  const back = backOf(d);
  const m = saleMoney(p, back);
  const onTop = p.amountPaise - m.price; // the buyer fee on top; 0 when it's in the price
  const feeKept = onTop - (back.n - m.undone) + m.included; // a refund past the price hands back fee on top
  const razorpay = p.razorpayFeePaise ?? 0; // Razorpay's fee includes its GST (razorpayTaxPaise is the GST part)
  const orbit = feeKept + m.commission - razorpay;

  const hostLess = [m.commission ? pct(p.commissionBps) : '', m.included ? 'the fee' : '', m.undone ? `${inr(m.undone)} back` : ''].filter(Boolean);
  const host = back.cancel ? 'Host earns · cancelled' : hostLess.length ? `Host earns · ${inr(m.price)} less ${hostLess.join(', ')}` : 'Host earns';
  const orbitFrom = [feeKept ? 'fee' : '', m.commission ? pct(p.commissionBps) : ''].filter(Boolean);
  const orbitSub = p.razorpayFeePaise == null ? 'Razorpay’s fee not in yet' : razorpay ? 'After Razorpay’s fee' : undefined;
  const goes: StatementLine[] = [
    ...(back.processed ? [{ label: 'Back to buyer', paise: back.processed }] : []),
    ...(back.going ? [{ label: 'Going back', paise: back.going }] : []),
    ...(back.failed ? [{ label: 'Refund failed', sub: 'Not back yet', paise: back.failed }] : []),
    { label: host, paise: m.earnings },
    { label: orbitFrom.length ? `Orbit keeps · ${orbitFrom.join(' + ')}` : 'Orbit keeps', paise: orbit, ...(orbitSub && { sub: orbitSub }) },
    ...(p.razorpayFeePaise == null ? [] : [{ label: 'Razorpay’s fee + GST', paise: p.razorpayFeePaise }]),
    { label: 'Charged', paise: p.amountPaise, total: true },
  ];
  return { charged, goes };
}

/** The lines above a total, summed: a statement adds up when this equals its total. */
export const sumLines = (lines: readonly StatementLine[]) => lines.filter((l) => !l.total).reduce((sum, l) => sum + l.paise, 0);

/** Payment3's head and Details: the buyer, the status tag, the amount big, when ("· Nothing charged" when nothing was
 * captured), then the facts Galaxy lists beyond the statement. `can`: the viewer's pages, so Event and Host open only
 * for holders. */
export function paymentFile(p: PaymentRow, can: { events: boolean; hosts: boolean }) {
  type L = { label: string; value: string; open?: string };
  const details: L[] = [
    ...(p.eventId && p.eventTitle ? [{ label: 'Event', value: p.eventTitle, ...(can.events && { open: `/events/${p.eventId}` }) }] : []),
    { label: p.kind === 'slot' ? 'Venue' : 'Host', value: p.hostName, ...(can.hosts && { open: `/hosts/${p.hostId}` }) },
    { label: 'Fee plan', value: planWords(p) },
    { label: 'Order', value: p.razorpayOrderId },
    ...(p.razorpayPaymentId ? [{ label: 'Payment', value: p.razorpayPaymentId }] : []),
    ...(p.bookingId ? [{ label: 'Booking', value: p.bookingId }] : []),
  ];
  return {
    title: p.userName ?? 'No name yet',
    tag: { text: PAYMENT_STATUS_WORDS[p.status], tone: PAYMENT_TONES[p.status] },
    big: rupees(p.amountPaise),
    sub: captured(p) ? when(p.createdAt) : `${when(p.createdAt)} · Nothing charged`,
    details,
  };
}

/** Galaxy's refunds on a payment, as lines: the amount, a tag with its status (failed in red), and the reason, who and
 * when under it. */
export const refundLines = (d: Pick<PaymentDetail, 'refunds'>) =>
  d.refunds.map((r) => ({
    id: r.id,
    label: rupees(r.amountPaise),
    status: REFUND_STATUS_WORDS[r.status],
    tone: REFUND_TONES[r.status] as Tone,
    sub: [r.reason, r.kind === 'auto' ? 'Automatic' : r.kind === 'request' ? 'Asked for' : 'Staff', r.byName, when(r.createdAt)].filter(Boolean).join(' · '),
  }));

// ---------- Refund ----------

/** What's left to refund: the API's refundablePaise (charged less what's already asked back, 0 unless paid), as
 * Galaxy uses it. Refund is offered only while some is left. */
export const refundLeft = (d: Pick<PaymentDetail, 'refundablePaise'>) => Math.max(0, d.refundablePaise);
export const canRefund = (d: Pick<PaymentDetail, 'refundablePaise'>) => refundLeft(d) > 0;

/** The amount field's first text, as PaymentRefund3 draws it: all that's left, "₹610.00". */
export const refundStart = (left: number) => rupees(left);

/** The typed amount as paise, through paise() alone (a leading ₹ allowed): null when refused, when 0, or over `left`. */
export function refundAmount(text: string, left: number): number | null {
  const n = paise(text.trim().replace(/^₹\s*/, ''), left);
  return n && n > 0 ? n : null;
}

/** The sheet's line under its title: what's left, and when the amount is all of it what the API then does too (the
 * booking cancelled, a slot freed). While a lost answer is checked (`checking`), that says to look first. */
export function refundLine(p: Pick<PaymentRow, 'kind' | 'bookingId'>, left: number, amount: number | null, checking = false) {
  if (checking) return RECHECK_LINE;
  const all = amount === left ? (p.kind === 'slot' ? ' All of it frees the slot.' : p.bookingId ? ' All of it cancels the booking.' : '') : '';
  return `Up to ${rupees(left)} left.${all}`;
}

/** The sheet's button: "Refund ₹610.00" once the amount reads, else "Refund". */
export const refundButton = (amount: number | null) => (amount ? `Refund ${rupees(amount)}` : 'Refund');

/** POST /galaxy/money/payments/:id/refund, its body as Galaxy sends it. `key`: the payment's (key.ts keyFor), the same on every
 * press till it's spent, so a press after a lost answer gets the first refund back, never a second. */
export const refundWrite = (id: string, amountPaise: number, reason: string, key: string) => ({
  method: 'POST' as const,
  path: `/galaxy/money/payments/${encodeURIComponent(id)}/refund`,
  body: { amountPaise, reason, key },
});

export const RECHECK_LINE = 'Couldn’t confirm the refund. Check Refunds below before trying again.';

/** After every refund answer the page reads the payment again (GET …/payments/:id writes no audit row), so what's left
 * is the truth and a refund that landed restarts the sheet on it. The API commits before it calls Razorpay, so with no
 * answer (status 0) or a server error (5xx) the refund may have gone (the payment's key makes a second press answer it,
 * not send another): true keeps Refund off until that read has answered. */
export const refundHold = (status: number) => status === 0 || status >= 500;

/** Whether read `n` ends a hold set after a lost answer (holdFrom = reads started then + 1; Infinity when none): only a
 * good read started after that answer, and only the newest (useLoad drops an older one's data, so it proves nothing). */
export const releases = (n: number, holdFrom: number, newest: number, ok: boolean) => ok && n >= holdFrom && n === newest;

/** Refund's wait: the API commits, then calls Razorpay (two calls, up to 15 seconds each) before it answers. */
export const REFUND_MS = 45_000;

// ---------- Bookings ----------

/** The Person chip and search: only for holders of Users, as Galaxy (the API refuses anyone else). */
export const findsPeople = (staff: Staff | null | undefined) => hasPage(staff, 'users');

/** Bookings3's chips: Event, and Person for Users holders. One chip alone isn't drawn. */
export const bookingChips = (staff: Staff | null | undefined) =>
  findsPeople(staff)
    ? [
        { key: 'event', label: 'Event' },
        { key: 'person', label: 'Person' },
      ]
    : undefined;

/** The search box's words for the chosen chip (Galaxy's placeholders). */
export const bookingSearch = (chip: string | undefined) => (chip === 'person' ? 'Name, phone or email' : 'Event title or id');

/** GET /galaxy/bookings: the newest with no query; else by person (Users holders only) or by event. */
export function bookingsPath(chip: string | undefined, q: string, staff: Staff | null | undefined) {
  if (!q) return '/galaxy/bookings';
  return `/galaxy/bookings?${chip === 'person' && findsPeople(staff) ? 'person' : 'event'}=${encodeURIComponent(q)}`;
}

/** A Bookings3 row: the person; the event, quantity × ticket and its coupon; what was charged, as Payments has it, else the
 * tickets' price (quantity × price, "Free"), which a paid ticket's coupon isn't off (EVENT19); the day
 * booked while it stands, else a tag (the payment's Refunded or Refund pending when it went back, else Cancelled). */
export function bookingRow(b: StaffBooking, now = Date.now()) {
  const price = b.payment?.amountPaise ?? b.pricePaise * b.quantity;
  const back = b.payment && (b.payment.status === 'refunded' || b.payment.status === 'refundPending');
  return {
    face: initials(b.userName),
    title: b.userName ?? 'No name yet',
    sub: `${b.eventTitle} · ${b.quantity} × ${b.ticketTypeName}${b.couponCode ? ` · Coupon ${b.couponCode}` : ''}`,
    amount: price ? inr(price) : 'Free',
    side: b.status === 'confirmed' ? sentLabel(b.createdAt, now) : undefined,
    tag:
      b.status === 'confirmed'
        ? undefined
        : back
          ? { text: PAYMENT_STATUS_WORDS[b.payment!.status], tone: 'plain' as Tone }
          : { text: BOOKING_STATUS_WORDS[b.status], tone: BOOKING_TONES[b.status] },
  };
}

/** A row's tap: Cancel on a confirmed booking (Galaxy's only act); otherwise its payment, for holders of Payments; else
 * nothing. */
export function bookingTap(b: Pick<StaffBooking, 'status' | 'payment'>, staff: Staff | null | undefined): 'cancel' | { open: string } | null {
  if (b.status === 'confirmed') return 'cancel';
  return b.payment && hasPage(staff, 'payments') ? { open: `/money/payments/${encodeURIComponent(b.payment.id)}` } : null;
}

/** The row to draw: one cancelled here wins only while the read still says confirmed (a later read is the truth). */
export const shownBooking = (found: StaffBooking, done: Readonly<Record<string, StaffBooking>>) => (found.status === 'confirmed' ? (done[found.id] ?? found) : found);

/** Galaxy offers Cancel on a confirmed booking only; its sheet says a paid one goes back in full. */
export const canCancel = (b: Pick<StaffBooking, 'status'>) => b.status === 'confirmed';
export const cancelLine = (b: Pick<StaffBooking, 'payment'>) => (b.payment ? 'Refunded in full. Everyone with Bookings sees this' : 'Everyone with Bookings sees this');

/** POST /galaxy/bookings/:id/cancel {reason}, as Galaxy sends it. */
export const cancelWrite = (id: string, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/bookings/${encodeURIComponent(id)}/cancel`,
  body: { reason },
});

/** A Cancel refused as notConfirmed is already cancelled (a retry after a lost answer that went through): done. */
export const alreadyCancelled = (e: { error: string }) => e.error === 'notConfirmed';

/** The row once cancelled here, as the API leaves it (its refundPaid turns a paid payment to Refund pending), so the
 * row shows it without a second, audited, search; a pull reads the truth. */
export const cancelled = (b: StaffBooking): StaffBooking => ({
  ...b,
  status: 'cancelled',
  payment: b.payment?.status === 'paid' ? { ...b.payment, status: 'refundPending' } : b.payment,
});
