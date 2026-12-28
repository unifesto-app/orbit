// Booking a slot at a real place to play, on the Orbit API (api/src/slots/routes.ts, X7): a venue's free starts for
// anyone, then, signed in, hold → confirm (a ₹0 slot) or pay (a priced one, X2), let go, and "Hear if it frees up".
// And a slot once it's booked (GET /me/slots, api/src/slots/mine.ts; APP42): what its ticket says and offers, its copy on
// the phone, and its place among the event tickets.
// Pure, so slots.test.ts runs it on Node; the Book a slot sheet (src/app/slot/[venue].tsx), the slot ticket
// (src/app/slot-ticket/[id].tsx), its cancel sheet, Tickets and Home draw it.
import { type ApiError, formatPrice, type MySlot, type NewHold, type NewSlotAlert, type PayOrder, type PublicSlots, type SlotAlert, type SlotHold, type SlotTicket, type Verified } from '@orbit/contract';

import type { makeApi, Result } from './api.ts';
import { dayLabel, holdLeft, indiaMidnight, slotTimes, slotWhat, timeLabel } from './booking.ts';
import { PAY_SAYS, paidNext, paymentsApi } from './pay.ts';
import { indiaWhen } from './status.ts';
import { nearDay } from './tickets.ts';
import { type Booked, unpack } from './ticketStore.ts';

type Api = Pick<ReturnType<typeof makeApi>, 'call' | 'authed'>;
export const slotsApi = (api: Api) => ({
  // One India day (YYYY-MM-DD); none: the opening now, or the next.
  publicSlots: (hostId: string, day?: string) => api.call<PublicSlots>('GET', `/public/venues/${hostId}/slots${day ? `?day=${day}` : ''}`),
  hold: (hostId: string, b: NewHold) => api.authed<SlotHold>('POST', `/venues/${hostId}/holds`, b),
  // A priced hold's Razorpay order (the open one again with `already`), paid through payForHold.
  pay: (hostId: string, claimId: string) => api.authed<PayOrder>('POST', `/venues/${hostId}/holds/${claimId}/pay`),
  // A ₹0 hold becomes a booking with its code (a priced one answers 402 paymentNeeded until it's paid; a paid one, its code).
  confirm: (hostId: string, claimId: string) => api.authed<SlotHold>('POST', `/venues/${hostId}/holds/${claimId}/confirm`),
  // The hold or booking as it stands now; asks nothing of Razorpay (API36: an API from before it answers 404).
  read: (hostId: string, claimId: string) => api.authed<MySlot>('GET', `/venues/${hostId}/holds/${claimId}`),
  letGo: (hostId: string, claimId: string) => api.authed<null>('DELETE', `/venues/${hostId}/holds/${claimId}`),
  mine: () => api.authed<SlotTicket[]>('GET', '/me/slots'), // booked and not over, soonest first
  one: (id: string) => api.authed<SlotTicket>('GET', `/me/slots/${id}`), // cancelled and released ones too
  // A slot given up before the venue's cut-off, nobody checked in: the price comes back, Orbit's fee stays. A ₹0 one till
  // it starts.
  cancel: (hostId: string, claimId: string) => api.authed<{ refundPaise: number }>('POST', `/venues/${hostId}/holds/${claimId}/cancel`),
  askAlert: (hostId: string, b: NewSlotAlert) => api.authed<SlotAlert>('POST', `/venues/${hostId}/alerts`, b),
  dropAlert: (hostId: string, alertId: string) => api.authed<null>('DELETE', `/venues/${hostId}/alerts/${alertId}`),
});

// Paying for a priced hold: the API's order for it (POST …/pay, the amount and fee its own), Razorpay's checkout
// (`open`, the sheet's: the native module can't load here), then the API's word on the payment as the event checkout
// asks it (verify when checkout says paid, the order's status when it closed). Settled paid, the hold is booked on the
// server already; the free confirm route hands back its code.
export const PAYS = true;
export type Opened = { paid: { id: string; signature: string } } | { closed: 'dismissed' | 'failed' };
/** Booked; not booked (`no`: Pay again is safe); or money may have gone (`confirming`: never reopen checkout, keep the
 * hold, ask the order's status until it settles). `order`, on a `no`: the one tried, `open` while money could still land
 * on it (a UPI request unanswered, a status we couldn't get), not once the API says nothing was taken (or it went back);
 * unset when checkout never opened. */
export type Paid = { booked: SlotHold } | { no: string; order?: { id: string; open: boolean } } | { confirming: string; orderId: string };
/** The hold's orders money may still land on, after this try (`before`: those before it). While there's one, leaving the
 * sheet must not let the hold go. By order, as Pay again can make a new one while an earlier one's UPI request waits:
 * the new one closing says nothing about the earlier. */
export function openOrders(before: readonly string[], c: Paid): readonly string[] {
  const o = 'confirming' in c ? { id: c.orderId, open: true } : 'no' in c ? c.order : undefined;
  if (!o) return before;
  const rest = before.filter((id) => id !== o.id);
  return o.open ? [...rest, o.id] : rest;
}
/** How often the sheet asks how a payment or a hold stands: GET /payments/:orderId takes 10 a minute a person. */
export const ASK_EVERY = 7000;
export async function payForHold(
  api: Api,
  hostId: string,
  claimId: string,
  open: (o: PayOrder) => Promise<Opened>,
): Promise<Paid> {
  const o = await slotsApi(api).pay(hostId, claimId);
  if (!o.ok) {
    // Paid already (an earlier try settled): the code is there for the asking.
    if (o.status === 409 && o.error.error === 'booked') return codeOf(api, hostId, claimId, null);
    return { no: o.status === 503 && o.error.error === 'paymentsOff' ? PAY_SAYS.off : slotMessage(o.error) };
  }
  const got = await open(o.data);
  const pays = paymentsApi(api);
  const v = 'paid' in got ? await pays.verify(o.data.orderId, got.paid.id, got.paid.signature) : await pays.status(o.data.orderId);
  return payWord(api, hostId, claimId, o.data.orderId, v, 'closed' in got ? got.closed : undefined);
}
/** The API's word on a slot payment (verify's, or the order's status; `closed`: checkout closed without paying), as
 * paidNext reads it for tickets, but a paid slot's code comes from the confirm route. */
export async function payWord(api: Api, hostId: string, claimId: string, orderId: string, v: Result<Verified>, closed?: 'dismissed' | 'failed'): Promise<Paid> {
  const wait: Paid = { confirming: SLOT_PAID, orderId };
  if (v.ok && v.data.status === 'paid') return codeOf(api, hostId, claimId, wait);
  if (v.ok && (v.data.status === 'refundPending' || v.data.status === 'refunded')) return { no: slotRefund(v.data.reason), order: { id: orderId, open: false } };
  const n = paidNext(v, closed);
  if (n.next !== 'again') return wait;
  const pending = v.ok && v.data.status === 'pending';
  return { no: pending ? SLOT_PENDING : n.say, order: { id: orderId, open: !v.ok || pending } };
}
async function codeOf(api: Api, hostId: string, claimId: string, wait: Paid | null): Promise<Paid> {
  const c = await slotsApi(api).confirm(hostId, claimId);
  return c.ok ? { booked: c.data } : (wait ?? { no: SLOT_PAID });
}
/** What reading a hold again says while an order on it may still be paid: booked; `over`, booked and since cancelled or
 * released; `landed`, money came and went back, but the read doesn't say on which order, so ask the open one's status; or
 * nothing yet (null). */
export function lateWord(r: Result<MySlot>): { booked: SlotHold } | 'over' | 'landed' | null {
  if (!r.ok) return null;
  if (slotOn(r.data)) return { booked: r.data };
  return r.data.status !== 'held' ? 'over' : r.data.paid ? 'landed' : null;
}
const SLOT_PAID = 'We’re confirming your payment. Your slot shows here within a few minutes.';
const SLOT_PENDING = 'If you approved it, your slot shows here shortly. Otherwise nothing was charged.';
/** Why a slot payment went back with no booking (settle's reason, confirmHold's code). */
export function slotRefund(reason?: string): string {
  if (reason === 'full') return 'That time filled up while you were paying. We’ve refunded you in full.';
  if (reason === 'booked') return 'That slot was already yours, so we’ve refunded this payment in full.';
  if (reason === 'notHeld' || reason === 'notFound') return 'Your hold ran out before the payment came through. We’ve refunded you in full.';
  return 'We couldn’t book that slot, so we’ve refunded you in full.';
}

// What the player reads for each refusal; anything else, the API's own words.
const SAYS: Record<string, string> = {
  full: 'That time just filled up. Pick another, or hear if it frees up.',
  letGo: 'You let that hold go. Hold it again.',
  notHeld: 'That hold can’t be booked any more. Hold it again.',
  badTime: 'That time can’t be booked any more. Pick another.',
  badCount: 'Pick how many.',
  badDay: 'Pick a day in the next two weeks.',
  notFull: 'That time is free again. Hold it now.',
  hostClosed: 'This place isn’t taking bookings right now.',
  notFound: 'This place isn’t taking bookings on Orbit.',
};
export const slotMessage = (e: ApiError) => SAYS[e.error] ?? e.message;

/** A confirm's answer: booked (with its code), to pay (its total, paise), or why not. */
export function confirmed(r: Result<SlotHold>): { booked: SlotHold } | { pay: number } | { no: string } {
  if (r.ok) return { booked: r.data };
  if (r.status === 402 && r.error.error === 'paymentNeeded') return { pay: Number((r.error as { totalPaise?: unknown }).totalPaise) || 0 };
  return { no: slotMessage(r.error) };
}

const MIN = 60_000;
const DAY = 24 * MIN * 60;
const IST = 330 * MIN;
/**
 * The 14 days a slot can be booked on, from the API's first (YYYY-MM-DD). Today and Tomorrow are the phone's India
 * date's, not positions: after midnight a café still open from yesterday has yesterday's date first.
 */
export function slotDays(first: string, now: number): { day: string; label: string }[] {
  const start = Date.parse(`${first}T00:00:00Z`);
  const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const today = ymd(now + IST);
  const tomorrow = ymd(now + IST + DAY);
  return Array.from({ length: 14 }, (_, i) => {
    const day = ymd(start + i * DAY);
    return { day, label: day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : dayLabel(Date.parse(`${day}T00:00:00+05:30`)) };
  });
}

/**
 * The starts a booking of `hours` can take on one station: every start whose steps (30 or 60 minutes) are all still on
 * the API's list, so it ends by closing, with the fewest free across them.
 */
export function startsFor(s: { step: number; free: readonly { at: string; free: number }[] }, hours: number): { at: number; free: number }[] {
  const by = new Map(s.free.map((f) => [Date.parse(f.at), f.free]));
  const steps = (hours * 60) / s.step;
  return s.free.flatMap((f) => {
    const at = Date.parse(f.at);
    let free = Infinity;
    for (let i = 0; i < steps; i++) {
      const n = by.get(at + i * s.step * MIN);
      if (n === undefined) return [];
      free = Math.min(free, n);
    }
    return [{ at, free }];
  });
}

// The sheet's hold, as it moves (src/app/slot/[venue].tsx). The countdown runs from when the hold's answer arrived
// (`heldAt`, the phone's clock) for the API's 10 minutes (hold.ts HOLD_MINUTES = booking.ts HOLD_MS), so a phone clock
// that's off doesn't cut it short or stretch it. While a call is out (`busy`) a new pick is ignored; so is one while
// money may have gone (`paying`, the order being confirmed): the hold stays, never let go, until the API settles it.
// `open`: the orders tried on this hold that money may still land on (openOrders).
export type HoldSheet = { held: SlotHold | null; heldAt: number; booked: SlotHold | null; busy: boolean; said: string | null; asked: boolean; paying: string | null; open: readonly string[] };
export const NO_HOLD: HoldSheet = { held: null, heldAt: 0, booked: null, busy: false, said: null, asked: false, paying: null, open: [] };
export type HoldStep =
  | { t: 'busy' }
  | { t: 'done' }
  | { t: 'held'; hold: SlotHold; at: number }
  | { t: 'booked'; hold: SlotHold }
  | { t: 'said'; text: string }
  | { t: 'asked' }
  | { t: 'paying'; orderId: string }
  | { t: 'unpaid' }
  | { t: 'open'; orders: readonly string[] }
  | { t: 'pick' }; // a new pick, Let go, or Pick again: back to picking
export function holdSheet(s: HoldSheet, a: HoldStep): HoldSheet {
  switch (a.t) {
    case 'busy':
      return { ...s, busy: true, said: null };
    case 'done':
      return { ...s, busy: false };
    case 'held':
      return { ...NO_HOLD, busy: s.busy, held: a.hold, heldAt: a.at };
    case 'booked':
      return { ...s, booked: a.hold, paying: null };
    case 'said':
      return { ...s, said: a.text };
    case 'asked':
      return { ...s, asked: true };
    case 'paying':
      return { ...s, paying: a.orderId };
    case 'unpaid':
      return { ...s, paying: null };
    case 'open':
      return { ...s, open: a.orders };
    case 'pick':
      return s.busy || s.paying || s.booked ? s : NO_HOLD;
  }
}
/** What's left of the hold, in ms (0 once it's run out, or when nothing's held, it's booked or it's being paid for). */
export const holdMsLeft = (s: HoldSheet, now: number) => (s.held && !s.booked && !s.paying ? holdLeft(s.heldAt, now) : 0);
/** A hold that ran out unpaid: Pick again. Not while its payment is being confirmed. */
export const holdLapsed = (s: HoldSheet, now: number) => !!s.held && !s.booked && !s.paying && holdMsLeft(s, now) === 0;

/** The venue page's bar: the cheapest hour across its stations (off-peak where cheaper), and the next start with room. */
export function venueBar(p: PublicSlots): { fromPaise: number; next: number | null } | null {
  if (p.stations.length === 0) return null;
  const fromPaise = Math.min(...p.stations.map((s) => Math.min(s.pricePaise, s.offPeak?.pricePaise ?? Infinity)));
  const next = Math.min(...p.stations.flatMap((s) => startsFor(s, 1).filter((f) => f.free > 0).map((f) => f.at)));
  return { fromPaise, next: Number.isFinite(next) ? next : null };
}

// A booked slot (APP42).
/** What's booked: "5-a-side football", or "3 × PC" for stations taken by the seat. */
export const slotOf = (s: Pick<SlotTicket, 'station' | 'count'>) => slotWhat({ kind: s.station.whole ? 'turf' : 'gaming' }, { name: s.station.name, unit: [s.station.unit] }, s.count);
/** "Tonight, 7:00 to 8:00 PM" (Today, Tomorrow), else its date. */
export function slotLabel(s: Pick<SlotTicket, 'start' | 'end'>, now: number): string {
  const at = Date.parse(s.start);
  return `${nearDay(at, now) ?? dayLabel(at)}, ${slotTimes(at, Date.parse(s.end))}`;
}
/** Still booked: it has its QR. */
export const slotOn = (s: Pick<SlotTicket, 'status'>) => s.status === 'paid' || s.status === 'checked_in';
/** Booked and not over: what Tickets and Home list, and the phone keeps. */
export const slotLive = (s: Pick<SlotTicket, 'status' | 'end'>, now: number) => slotOn(s) && Date.parse(s.end) > now;
/** In the QR's place once it's not booked any more. */
export const slotStatus = (s: Pick<SlotTicket, 'status' | 'noShow'>) => (slotOn(s) ? undefined : s.noShow ? 'Released, you didn’t check in' : 'Cancelled');

/** Whether its player can cancel it now, as the API would take it. Its phone copy may be from before the start. */
export const slotCan = (s: Pick<SlotTicket, 'status' | 'start' | 'cancel'>, now: number) => slotOn(s) && !!s.cancel && now < Math.min(Date.parse(s.cancel.until), Date.parse(s.start));
const cutOff = (until: number, now: number) => `closed ${indiaMidnight(until) === indiaMidnight(now) ? '' : 'yesterday '}at ${timeLabel(until)}, ask the venue`; // a day before the start at most
/** The ticket's Cancel line: "Until 5:00 PM", the day too when it isn't today; from the venue's cut-off, "Closed at
 * 5:00 PM, ask the venue". None once it has started, or can't be cancelled at all. */
export function cancelLine(s: Pick<SlotTicket, 'status' | 'start' | 'cancel'>, now: number): string | undefined {
  if (!slotOn(s) || !s.cancel || now >= Date.parse(s.start)) return undefined;
  const until = Date.parse(s.cancel.until);
  if (now < until) return `Until ${indiaMidnight(until) === indiaMidnight(now) ? timeLabel(until) : indiaWhen(s.cancel.until)}`;
  return `C${cutOff(until, now).slice(1)}`;
}
/** What the cancel sheet says instead of a sum, when it can't be cancelled after all. */
export function cantCancel(s: Pick<SlotTicket, 'status' | 'noShow' | 'start' | 'cancel'>, now: number) {
  const gone = slotStatus(s);
  if (gone) return gone === 'Cancelled' ? 'This booking is cancelled.' : `${gone}.`;
  return s.cancel && now < Date.parse(s.start) ? `Cancelling ${cutOff(Date.parse(s.cancel.until), now)}.` : 'This booking can’t be cancelled any more.';
}
/** The cancel sheet's sum, in paise: paid, less the booking fee kept, less what came back already, is what comes back.
 * The fee is what's left over, so the lines always add up. Null for a ₹0 slot. */
export function cancelSum(s: Pick<SlotTicket, 'paid' | 'refundPaise' | 'cancel'>) {
  if (!s.paid || !s.cancel) return null;
  const { amountPaise: paid } = s.paid;
  const back = s.cancel.backPaise;
  return { paid, fee: paid - s.refundPaise - back, before: s.refundPaise, back };
}
/** What the cancel sheet does once it has tried: `r` is the cancel's answer, `read` the slot read again after it, so a
 * cancel whose answer was lost still counts. Done, the slot as it now is and a note; else what to say. */
export function afterCancel(s: SlotTicket, r: Result<{ refundPaise: number }>, read: Result<SlotTicket>): { slot: SlotTicket; note: string } | { say: string } {
  const gone = read.ok && !slotOn(read.data) ? read.data : null;
  if (r.ok) {
    const back = r.data.refundPaise;
    const cancelled: SlotTicket = { ...s, status: s.paid ? 'refunded' : 'released', noShow: false, qr: null, code: null, cancel: null, refundPaise: s.refundPaise + back };
    return { slot: gone ?? cancelled, note: back > 0 ? `${formatPrice(back)} is on its way back to you.` : 'Your booking is cancelled.' };
  }
  return gone ? { slot: gone, note: gone.noShow ? `${slotStatus(gone)}.` : gone.refundPaise > 0 ? 'This booking is cancelled. Account › Refunds shows the refund.' : 'This booking is cancelled.' } : { say: r.error.message };
}
/** A slot as `read`, unless it was cancelled here since (`changed`): that's never undone, so a slow read from before
 * doesn't bring its QR back. */
export const latestSlot = (read: SlotTicket | null, changed?: SlotTicket) => (changed && (!read || (slotOn(read) && !slotOn(changed))) ? changed : read);

// Its copy on the phone, as a ticket's (src/tickets.ts), but gone once it's over or cancelled.
export const SLOT_PREFIX = 'orbit.slot.';
export function unpackSlot(raw: string | null, owner: string, now: number): SlotTicket | null {
  const s = unpack<SlotTicket>(raw, owner, (x) => !!x.venue && !!x.station);
  return s && slotLive(s, now) ? s : null;
}
const byTime = (a: { at: string }, b: { at: string }) => Date.parse(a.at) - Date.parse(b.at);
export const keptSlots = (raws: readonly (string | null)[], owner: string, now: number) =>
  raws.flatMap((r) => unpackSlot(r, owner, now) ?? []).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

/** Event tickets and slots in one list, soonest first (Tickets, and Home's stack); `at`: when an event ticket's starts. */
export type Going<E> = { id: string; at: string; event: E; slot?: undefined } | { id: string; at: string; slot: SlotTicket; event?: undefined };
export const goingTo = <E extends { id: string }>(events: readonly E[], at: (e: E) => string, slots: readonly SlotTicket[] | null, now: number): Going<E>[] =>
  [
    ...events.map((event) => ({ id: event.id, at: at(event), event })),
    ...(slots ?? []).filter((s) => slotLive(s, now)).map((slot) => ({ id: slot.id, at: slot.start, slot })),
  ].sort(byTime);
/** What Tickets shows besides its rows. Events' tickets that couldn't be read say so even under slots; slots that
 * couldn't only when there's nothing else to show, and never for an API from before them (a 404). */
export function listState(events: Booked<unknown>, slots: Booked<unknown>, rows: number): { is: 'list' | 'wait' | 'empty' } | { is: 'failed'; message: string } {
  if (!events.data && events.error) return { is: 'failed', message: events.error.message };
  if (rows > 0) return { is: 'list' };
  if (!events.data || (!slots.data && !slots.error)) return { is: 'wait' };
  return !slots.data && slots.error && slots.error.error !== 'notFound' ? { is: 'failed', message: slots.error.message } : { is: 'empty' };
}
