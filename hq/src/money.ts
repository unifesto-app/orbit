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
 * its status (a refund of a second payment on the same order is that money's, not this sale's); `cancel` when one was
 * the buyer's own cancel of a slot (kind "request"). */
export function backOf(d: Pick<PaymentDetail, 'payment' | 'refunds'>) {
  const own = d.refunds.filter((r) => d.payment.razorpayPaymentId != null && r.razorpayPaymentId === d.payment.razorpayPaymentId);
  return { n: own.reduce((sum, r) => sum + r.amountPaise, 0), cancel: own.some((r) => r.kind === 'request') };
}

/** The host's side of a sale, the API's saleMoney exactly: the price less the commission and any included fee (both
 * handed back in proportion to the price refunded), less the price refunded. A refund counts against the price first. */
export function saleMoney(p: Pick<PaymentRow, 'unitPricePaise' | 'quantity' | 'commissionPaise' | 'buyerFeePaise' | 'feeIncluded'>, r: { n: number; cancel: boolean }) {
  const price = p.unitPricePaise * p.quantity;
  const undone = r.cancel ? price : Math.min(r.n, price);
  const commission = price ? p.commissionPaise - halfUp(p.commissionPaise * undone, price) : 0;
  const included = p.feeIncluded && price ? p.buyerFeePaise - halfUp(p.buyerFeePaise * undone, price) : 0;
  return { price, undone, commission, included, earnings: price - commission - included - undone };
}

export type StatementLine = { label: string; paise: number; total?: boolean };

/**
 * Payment3's statement, two groups that each end in Charged (amountPaise):
 * - Charged: the seats (quantity × unit price), the buyer fee when it's on top, then Charged.
 * - Where it goes: Back to buyer (when anything came back), Host earns (saleMoney), Orbit keeps (the fee on top less
 *   any of it refunded, the included fee and the commission it still holds, less Razorpay's fee), Razorpay's fee with
 *   its GST (once Razorpay has reported it), then Charged.
 * Every figure is the API's integer paise or an integer sum of them.
 */
export function statement(d: Pick<PaymentDetail, 'payment' | 'refunds'>) {
  const p = d.payment;
  const back = backOf(d);
  const m = saleMoney(p, back);
  const onTop = p.amountPaise - m.price; // the buyer fee on top; 0 when it's in the price
  const feeKept = onTop - (back.n - m.undone) + m.included; // a refund past the price hands back fee on top
  const razorpay = p.razorpayFeePaise ?? 0; // Razorpay's fee includes its GST (razorpayTaxPaise is the GST part)
  const orbit = feeKept + m.commission - razorpay;

  const charged: StatementLine[] = [
    { label: `${p.quantity} × ${inr(p.unitPricePaise)}`, paise: m.price },
    ...(p.feeIncluded ? [] : [{ label: `Buyer fee · ${pct(p.buyerFeeBps)} on top`, paise: p.buyerFeePaise }]),
    { label: 'Charged', paise: p.amountPaise, total: true },
  ];

  const hostLess = [m.commission ? pct(p.commissionBps) : '', m.included ? 'the fee' : '', m.undone ? `${inr(m.undone)} back` : ''].filter(Boolean);
  const orbitFrom = [feeKept ? 'fee' : '', m.commission ? pct(p.commissionBps) : ''].filter(Boolean);
  const orbitLabel = orbitFrom.length ? `Orbit keeps · ${orbitFrom.join(' + ')}${razorpay ? ' − Razorpay' : ''}` : razorpay ? 'Orbit keeps · less Razorpay' : 'Orbit keeps';
  const goes: StatementLine[] = [
    ...(back.n ? [{ label: 'Back to buyer', paise: back.n }] : []),
    { label: hostLess.length ? `Host earns · ${inr(m.price)} less ${hostLess.join(', ')}` : 'Host earns', paise: m.earnings },
    { label: orbitLabel, paise: orbit },
    ...(p.razorpayFeePaise == null ? [] : [{ label: 'Razorpay fee + GST', paise: p.razorpayFeePaise }]),
    { label: 'Charged', paise: p.amountPaise, total: true },
  ];
  return { charged, goes };
}

/** The lines above a total, summed: a statement adds up when this equals its total. */
export const sumLines = (lines: readonly StatementLine[]) => lines.filter((l) => !l.total).reduce((sum, l) => sum + l.paise, 0);

/** Payment3's head and Details: the status tag, Charged big, when, then the facts Galaxy lists beyond the statement.
 * `can`: the viewer's pages, so Event and Host open only for holders. */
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
    sub: when(p.createdAt),
    details,
  };
}

/** Galaxy's refunds on a payment, as lines: the amount and status, the reason and who, and when. */
export const refundLines = (d: Pick<PaymentDetail, 'refunds'>) =>
  d.refunds.map((r) => ({
    id: r.id,
    label: `${rupees(r.amountPaise)} · ${REFUND_STATUS_WORDS[r.status]}`,
    tone: REFUND_TONES[r.status] as Tone,
    sub: [r.reason, r.kind === 'auto' ? 'Automatic' : r.kind === 'request' ? 'Asked for' : 'Staff', r.byName].filter(Boolean).join(' · '),
    value: when(r.createdAt),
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

/** The sheet's button: "Refund ₹610.00" once the amount reads, else "Refund". */
export const refundButton = (amount: number | null) => (amount ? `Refund ${rupees(amount)}` : 'Refund');

/** POST /galaxy/money/payments/:id/refund, its body as Galaxy sends it. */
export const refundWrite = (id: string, amountPaise: number, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/money/payments/${encodeURIComponent(id)}/refund`,
  body: { amountPaise, reason },
});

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

/** A Bookings3 row: the person; the event and quantity × ticket; the tickets' price (quantity × price, "Free"); the day
 * booked while it stands, else a tag (the payment's Refunded or Refund pending when it went back, else Cancelled). */
export function bookingRow(b: StaffBooking, now = Date.now()) {
  const price = b.pricePaise * b.quantity;
  const back = b.payment && (b.payment.status === 'refunded' || b.payment.status === 'refundPending');
  return {
    face: initials(b.userName),
    title: b.userName ?? 'No name yet',
    sub: `${b.eventTitle} · ${b.quantity} × ${b.ticketTypeName}`,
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

/** Galaxy offers Cancel on a confirmed booking only; its sheet says a paid one goes back in full. */
export const canCancel = (b: Pick<StaffBooking, 'status'>) => b.status === 'confirmed';
export const cancelLine = (b: Pick<StaffBooking, 'payment'>) => (b.payment ? 'Refunded in full. Everyone with Bookings sees this' : 'Everyone with Bookings sees this');

/** POST /galaxy/bookings/:id/cancel {reason}, as Galaxy sends it. */
export const cancelWrite = (id: string, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/bookings/${encodeURIComponent(id)}/cancel`,
  body: { reason },
});

/** The row once cancelled here, as the API leaves it (its refundPaid turns a paid payment to Refund pending), so the
 * row shows it without a second, audited, search; a pull reads the truth. */
export const cancelled = (b: StaffBooking): StaffBooking => ({
  ...b,
  status: 'cancelled',
  payment: b.payment?.status === 'paid' ? { ...b.payment, status: 'refundPending' } : b.payment,
});
