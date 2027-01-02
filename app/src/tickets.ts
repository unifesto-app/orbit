// The viewer's tickets from the Orbit API (api/src/bookings.ts; Booking and tickets doc, P10.1, P12.1, P12.2): the calls,
// the short "Tonight, 8:00 PM" line Home's ticket cards show, the plain status a cancelled one shows, and the copy of a
// ticket kept on the phone so its QR opens with no signal. Pure, so tickets.test.ts runs it on Node; the session
// (src/session.ts) keeps the list and the cache.
import { type Answer, type ChangeRefunded, type ClaimOffer, formatPrice, hostUntil, type MyTickets, questionsFor, REFUND_CUTOFF_DEFAULT, type Ticket, type TicketRefundAsk, untilWords } from '@orbit/contract';

import type { makeApi, Result } from './api.ts';
import { type Asked, dayLabel, indiaMidnight, timeLabel } from './booking.ts';
import { ageTag } from './events.ts';
import type { Said } from './said.ts';
import { unpack } from './ticketStore.ts';

type Api = Pick<ReturnType<typeof makeApi>, 'authed' | 'call'>;
export const ticketsApi = (api: Api) => ({
  mine: () => api.authed<MyTickets>('GET', '/me/tickets'),
  one: (id: string) => api.authed<Ticket>('GET', `/me/tickets/${id}`),
  // A free ticket type only: a paid one is paid for (paymentsApi, src/pay.ts), unless its `coupon` made it free (EVENT19).
  // `names`: who a fest's booker is bringing, only where the event asks (APP18). `teamName`: on a team ticket only (APP23).
  // `answers`: to the host's questions, [] too, wherever the event has any (EVENT18).
  book: (eventId: string, ticketTypeId: string, quantity: number, names?: readonly string[], teamName?: string, answers?: readonly Answer[], coupon?: string) =>
    api.authed<Ticket>('POST', `/events/${eventId}/book`, { ticketTypeId, quantity, ...(names && { names }), ...(teamName && { teamName }), ...(answers && { answers }), ...(coupon && { coupon }) }),
  // The same people renamed; fewer, on a free ticket, gives those seats back.
  rename: (id: string, names: readonly string[]) => api.authed<Ticket>('PUT', `/me/tickets/${id}/names`, { names }),
  renameTeam: (id: string, name: string) => api.authed<Ticket>('PUT', `/me/tickets/${id}/team`, { name }),
  answer: (id: string, answers: readonly Answer[]) => api.authed<Ticket>('PUT', `/me/tickets/${id}/answers`, { answers }),
  cancel: (id: string) => api.authed<Ticket>('POST', `/me/tickets/${id}/cancel`),
  // Claim links (api/src/claims.ts, APP16): opening and closing this ticket's, taking a friend's seat back; what a link
  // someone sent gives, and taking it.
  openLink: (id: string) => api.authed<Ticket>('POST', `/me/tickets/${id}/claim-link`),
  closeLink: (id: string) => api.authed<Ticket>('DELETE', `/me/tickets/${id}/claim-link`),
  takeBack: (id: string, seat: string) => api.authed<Ticket>('POST', `/me/tickets/${id}/claims/${seat}/take-back`),
  offer: (link: string) => api.call<ClaimOffer>('POST', '/public/claim', { link }),
  claim: (link: string) => api.authed<Ticket>('POST', '/me/claims', { link }),
  // The price back, asked of the host (api/src/payments/refund-requests.ts). Asked again, an open ask answers itself.
  askRefund: (id: string, reason: string) => api.authed<TicketRefundAsk>('POST', `/me/tickets/${id}/refund-request`, { reason }),
  // Everything back, fee included, at once: after the host moved the date or place (EVENT17), while `changeRefund` is set.
  changeRefund: (id: string) => api.authed<ChangeRefunded>('POST', `/me/tickets/${id}/change-refund`),
});

const DAY = 86_400_000;
/** "Tonight" (from 5 PM), "Today" or "Tomorrow", India time; none for any other day. */
export function nearDay(at: number, now: number): string | undefined {
  const days = Math.round((indiaMidnight(at) - indiaMidnight(now)) / DAY);
  return days === 0 ? ((at - indiaMidnight(at)) / 3_600_000 >= 17 ? 'Tonight' : 'Today') : days === 1 ? 'Tomorrow' : undefined;
}
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/**
 * When a booked event starts, as Home's ticket card says it, India time: "On now" once it has started, "Today, 10:00 AM"
 * ("Tonight" from 5 PM), "Tomorrow, 8:30 AM", the weekday within the week ("Thu, 4:00 PM"), else the date ("Sat 21 Nov,
 * 6:00 PM").
 */
export function ticketLabel(startsAt: string, now: number): string {
  const at = Date.parse(startsAt);
  if (at <= now) return 'On now';
  const days = Math.round((indiaMidnight(at) - indiaMidnight(now)) / DAY);
  const day = nearDay(at, now) ?? (days < 7 ? WEEKDAYS[new Date(at + 330 * 60_000).getUTCDay()] : dayLabel(at));
  return `${day}, ${timeLabel(at)}`;
}

/** A cancelled booking's plain status (Booking doc: "Cancelled shows as plain status text"); none while it's live. One
 * passed on says to whom. */
export const statusText = (t: Pick<Ticket, 'status' | 'passedTo'>) =>
  t.passedTo ? `Passed on to ${t.passedTo.name ?? 'a friend'}` : t.status === 'cancelledByHost' ? 'Cancelled by the host' : t.status === 'cancelled' ? 'Cancelled' : undefined;
/** An event's title in a message sent from its ticket: "Late Set (21+)". */
export const agedTitle = (e: { title: string; minAge?: number | null }) => [e.title, ageTag(e) && `(${ageTag(e)})`].filter(Boolean).join(' ');
/** What goes out with a claim link: a place on a team, a seat on a booking for several, or the whole of a ticket for one. */
export const claimText = (t: Pick<Ticket, 'quantity' | 'claimLink' | 'event' | 'team'>, when: string) =>
  `${t.team ? `Join ${t.team.name} at` : t.quantity > 1 ? 'I have a seat for you at' : 'You can have my ticket for'} ${agedTitle(t.event)}, ${when}. Claim it: https://heyorbit.in/claim/${t.claimLink}`;
/** A refund's word on the friends whose seats came off this booking, which end with it; none with no claimed seats. */
export const friendsLose = (t: Pick<Ticket, 'claims' | 'team'>) =>
  t.team?.lead ? 'Your whole team goes with it, and everyone on it loses their ticket.' : !t.claims?.length ? undefined : t.claims.length === 1 ? `${t.claims[0]!.name ?? 'A friend'} loses their seat too.` : `The ${t.claims.length} friends you shared seats with lose theirs too.`;

/** Home's and the event page's tickets: the live ones still to come, with the card's line. */
export const upcomingOf = (m: MyTickets | null, now: number) =>
  (m?.upcoming ?? []).filter((t) => t.status === 'confirmed').map((t) => ({ id: t.id, eventId: t.event.id, label: ticketLabel(t.event.startsAt, now) }));

// The copy kept on the phone: one kv-store key per ticket, with the account it belongs to, so another account signed in
// on this phone never draws it (and sign-out clears them all: src/ticketStore.ts).
export const CACHE_PREFIX = 'orbit.ticket.';
// What the phone kept for this account that's still to come (a confirmed ticket whose event hasn't ended), soonest
// first: the Tickets list, Home's stack and View ticket at a launch with no signal, until GET /me/tickets answers.
export function keptUpcoming(raws: readonly (string | null)[], owner: string, now: number): Ticket[] {
  return raws
    .map((r) => unpackTicket(r, owner))
    .filter((t): t is Ticket => !!t && t.status === 'confirmed' && Date.parse(t.event.endsAt) > now)
    .sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt));
}
export const unpackTicket = (raw: string | null, owner: string) => unpack<Ticket>(raw, owner, (t) => !!t.event);

// A hackathon's teams (APP23).
/** How many a ticket lets in: its holder alone on a team's, as each teammate has their own. */
export const admits = (t: Pick<Ticket, 'quantity' | 'team'>) => (t.team ? 1 : t.quantity);
/** Under the team: "2 seats open · Needs 1 more"; nothing once it's full and big enough. */
export const teamNote = (t: Pick<NonNullable<Ticket['team']>, 'open' | 'short'>) =>
  [t.open > 0 && `${t.open} ${t.open === 1 ? 'seat' : 'seats'} open`, t.short > 0 && `Needs ${t.short} more`].filter(Boolean).join(' · ');
/** Who's on it, its lead first, by first name with "Lead" and "You"; its lead has the full names, and which seat each is
 * (`claims`), to take back. */
export const teamRows = (t: Pick<Ticket, 'team' | 'claims'>) =>
  !t.team
    ? []
    : [
        ...t.team.members
          .filter((m) => !t.team!.lead || m.you)
          .map((m) => ({ id: undefined as string | undefined, name: m.name ?? 'A teammate', tag: [m.lead && 'Lead', m.you && 'You'].filter(Boolean).join(' · ') })),
        ...(t.team.lead ? (t.claims ?? []) : []).map((k) => ({ id: k.id, name: k.name ?? 'A teammate', tag: '' })),
      ];
/** Whether the team's name can change: its lead's to do, until the start. */
export const canRenameTeam = (t: Pick<Ticket, 'status' | 'team'> & { event: Pick<Ticket['event'], 'startsAt'> }, now: number) =>
  t.status === 'confirmed' && !!t.team?.lead && Date.parse(t.event.startsAt) > now;

// Check-in (X5): `admitted` is how many on a ticket were let in at the door.
/** The ticket's line once anyone on it is in: "You’re in · 7:12 PM", "3 of 4 in · 7:12 PM", "All 4 in · 7:12 PM". */
export function checkInLine(t: Pick<Ticket, 'quantity' | 'admitted' | 'checkedInAt' | 'team'>): string | undefined {
  if (!t.admitted) return undefined;
  const at = t.checkedInAt ? ` · ${timeLabel(Date.parse(t.checkedInAt))}` : '';
  if (admits(t) === 1) return `You’re in${at}`;
  return `${t.admitted < t.quantity ? `${t.admitted} of ${t.quantity}` : `All ${t.quantity}`} in${at}`;
}

const WEEK = 7 * DAY;
// Live tickets anyone was let in on (a cancelled one never counts). An event with no end reads NaN, so never "ended".
const letIn = (t: Ticket) => t.status === 'confirmed' && t.admitted > 0;
const attended = (m: MyTickets | null) => [...(m?.upcoming ?? []), ...(m?.past ?? [])].filter(letIn);
/** Someone on this ticket was let in and the event is over, so the API takes its Loved it. */
export const wentOn = (t: Ticket, now: number) => letIn(t) && Date.parse(t.event.endsAt) <= now;
/** Thanks for coming: the events you were let in at that ended in the last week, newest first, two at most. */
export function thanksOf(m: MyTickets | null, now: number) {
  const went = attended(m).filter((t) => Date.parse(t.event.endsAt) <= now && now < Date.parse(t.event.endsAt) + WEEK);
  return [...new Map(went.map((t) => [t.event.id, t.event])).values()].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)).slice(0, 2);
}

/** How many events you've been to: let in, and over. The past list is every one (GET /me/tickets has no paging). */
export const beenTo = (m: MyTickets | null, now: number) => new Set(attended(m).filter((t) => Date.parse(t.event.endsAt) <= now).map((t) => t.event.id)).size;

/** Whether you were let in at this event on any ticket: inRoom opens at the door. */
export const letInAt = (m: MyTickets | null, eventId: string) => attended(m).some((t) => t.event.id === eventId);

// What a ticket offers after booking (Booking doc, After booking), as the API takes it: a paid one asks for a refund,
// once, before the start and before anyone on it is in; a free one is cancelled, before both too.
/** Whether it was paid for: what the API says, else (an API before `paid`) by its type's price. */
export const wasPaid = (t: Pick<Ticket, 'paid' | 'ticketType'>) => (t.paid === undefined ? t.ticketType.pricePaise > 0 : t.paid !== null);
/** `full`: its date or place moved, so everything comes back, whatever was asked before; it stands in for the ask. */
export function ticketCan(t: Pick<Ticket, 'status' | 'admitted' | 'paid' | 'ticketType' | 'refundAsk'> & { changeRefund?: Ticket['changeRefund'] } & { event: Pick<Ticket['event'], 'startsAt'> }, now: number) {
  const ahead = t.status === 'confirmed' && Date.parse(t.event.startsAt) > now;
  const open = ahead && t.admitted === 0;
  const paid = wasPaid(t);
  const full = open && !!t.changeRefund && Date.parse(t.changeRefund.until) > now;
  return { full, refund: open && !full && paid && !t.refundAsk && t.paid?.backPaise !== 0, cancel: open && !paid };
}
/** Who's named on it, while it's live, and whether the names can still change (APP18): until the start, before anyone on it
 * is in; a free one can lose people too. */
export function namesOn(t: Pick<Ticket, 'status' | 'admitted' | 'paid' | 'ticketType' | 'names'> & { event: Pick<Ticket['event'], 'startsAt'> }, now: number) {
  const names = t.status === 'confirmed' ? (t.names ?? []) : [];
  const edit = names.length > 0 && t.admitted === 0 && Date.parse(t.event.startsAt) > now;
  return { names, edit, remove: edit && !wasPaid(t) && t.ticketType.pricePaise === 0 };
}
/** Whether its holder can still answer the host's questions (EVENT18): until the start, and never on a seat claimed off
 * someone's booking: `answers` is unset on one, even with its booker gone (`from` is then null), and from an API before them. */
export const canAnswer = (t: Pick<Ticket, 'status' | 'from' | 'team' | 'answers'> & { event: Pick<Ticket['event'], 'startsAt'> }, now: number) =>
  t.status === 'confirmed' && !!t.answers && !t.from && t.team?.lead !== false && Date.parse(t.event.startsAt) > now;
/** What it told the host, and whether that can change. `questions`: the event's own (the ticket doesn't carry them), unset
 * until they're read, when only what's answered already is known to be asked. */
export function answersOn(t: Parameters<typeof canAnswer>[0] & Pick<Ticket, 'ticketType'>, questions: readonly Asked[] | undefined, now: number) {
  const answers = t.status === 'confirmed' ? (t.answers ?? []) : [];
  return { answers, edit: canAnswer(t, now) && (questions ? questionsFor(questions, t.ticketType.id).length : answers.length) > 0 };
}
/** The refund sheet's sum, in paise: paid, less the booking fee, less what came back already, is what comes back. Null
 * when the API didn't say what was paid. */
export function refundSum(t: Pick<Ticket, 'paid'>) {
  if (!t.paid) return null;
  const { amountPaise, feePaise, backPaise } = t.paid;
  return { paid: amountPaise, fee: feePaise, before: Math.max(0, amountPaise - feePaise - backPaise), back: backPaise };
}
/** An ask on its ticket: "Asked for ₹598", "Declined", "₹598 approved"; none once the ticket went another way. */
export const askLine = (a: Pick<TicketRefundAsk, 'status' | 'amountPaise'>) =>
  a.status === 'open' ? `Asked for ${formatPrice(a.amountPaise)}` : a.status === 'declined' ? 'Declined' : a.status === 'approved' ? `${formatPrice(a.amountPaise)} approved` : undefined;
/** Who answers an ask made now (the API's `decides`): the host until the event's cut-off or 3 days from now, whichever comes
 * first, then Orbit. */
export function whoDecides(e: Pick<Ticket['event'], 'startsAt' | 'refundCutoffHours'>, host: string, now: number) {
  const until = hostUntil(new Date(now), new Date(e.startsAt), e.refundCutoffHours ?? REFUND_CUTOFF_DEFAULT);
  return until.getTime() > now ? `${host} decides until ${untilWords(until)}, then Orbit does.` : 'Orbit decides this one.';
}
/** A ticket read from the API, with what was done to it here since (`changed`, src/session.ts): a slow read from before
 * never brings back a cancelled ticket's QR or loses an ask, as neither is ever undone. */
export function latest(read: Ticket | null, changed?: Ticket): Ticket | null {
  if (!read || !changed) return read ?? changed ?? null;
  if (changed.status !== 'confirmed' && read.status === 'confirmed') return changed;
  return read.refundAsk || !changed.refundAsk ? read : { ...read, refundAsk: changed.refundAsk };
}
/** The ticket's page: what was `changed` here since the page was `read` (its claim link, a seat, the names, a refund) wins
 * over that read, and a newer read over it. `at`: both as they stood when the page was last read. */
export const newest = (read: Ticket | null, changed: Ticket | undefined, at: { data: Ticket | null; changed: Ticket | undefined }): Ticket | null =>
  changed && changed !== at.changed && read === at.data ? changed : latest(read, read ? changed : undefined);
/** A ticket as its full refund leaves it, when it can't be read again. */
export const givenBack = (t: Ticket, now: number): Ticket => ({
  ...t, status: 'cancelled', cancelledAt: new Date(now).toISOString(), qr: null, code: null, link: null, onlineLink: null, changeRefund: null,
  refundAsk: t.refundAsk?.status === 'open' ? { ...t.refundAsk, status: 'closed' } : t.refundAsk, // as the API's askStatus
});
/** What the full refund's sheet does once it has tried: `r` is the refund's answer, `read` the ticket read again after it,
 * so a refund whose answer was lost still counts. Done, the ticket as it now is and a note; else what to say. */
export function afterFullRefund(t: Ticket, r: Result<ChangeRefunded>, read: Result<Ticket>, now: number): { ticket: Ticket; note: Said } | { say: string } {
  const gone = read.ok && read.data.status !== 'confirmed' ? read.data : null;
  if (r.ok) return { ticket: gone ?? givenBack(t, now), note: { text: `${formatPrice(r.data.amountPaise)} is on its way`, small: 'Back the way you paid' } };
  return gone ? { ticket: gone, note: { text: 'Already cancelled', refunds: true } } : { say: r.error.message };
}
