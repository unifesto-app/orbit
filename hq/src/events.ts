// Events and an event (Events3, Event3; Galaxy's /events and /events/[id]), pure for Node's tests (events.test.ts).
// Reads: GET /galaxy/events?status=&host=&page=, GET /galaxy/events/:id, and GET /galaxy/app-content (whether it's
// promoted, read on opening for holders of App content, and again when Promote is tapped, for the `at` it saves with).
// Writes: Unpublish and Cancel, POST …/unpublish or …/cancel { reason }; Promote and Unpromote, PUT
// /galaxy/app-content/promoted { value, at }, the whole list, as Galaxy's promoteEvent. The screens are
// app/(in)/(staff)/events/.
import {
  boxOf,
  categories,
  type ContentAdmin,
  EVENT_STATUS_WORDS,
  EVENT_STATUSES,
  hasPage,
  type Staff,
  indiaDay,
  indiaWhen,
  keysOf,
  DETAIL_LABELS,
  type StaffEvent,
  type StaffEventRow,
  type TeamEvent,
} from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { inr } from './format.ts';
import { EVENT_TONES, type Tone } from './status.ts';

export const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

// ---------- Events ----------

/** Events3's chips: All, then each status. Counts aren't drawn: the API gives the chosen list's total only. */
export const EVENT_CHIPS = [{ key: 'all', label: 'All' }, ...EVENT_STATUSES.map((s) => ({ key: s, label: EVENT_STATUS_WORDS[s] }))];

/** The list's read, as Galaxy's: the status unless All, the host when one is chosen, the page. */
export function eventsPath(chip: string | undefined, host: string | null, page: number) {
  const q = [
    ...(chip && chip !== 'all' && (EVENT_STATUSES as readonly string[]).includes(chip) ? [`status=${chip}`] : []),
    ...(host && isId(host) ? [`host=${host}`] : []),
    `page=${page}`,
  ];
  return `/galaxy/events?${q.join('&')}`;
}

/** The host picker's search: GET /galaxy/hosts?q= (on Return). */
export const hostSearch = (q: string) => `/galaxy/hosts?q=${encodeURIComponent(q)}`;

/** A row: the title, "host · day · city", and on the right the tickets sold, or the status when it isn't published. */
export function eventRow(e: StaffEventRow): { face: string; title: string; sub: string; figure?: { value: string; label: string }; tag?: { text: string; tone: Tone } } {
  const sub = [e.host.name, e.startsAt && indiaDay(e.startsAt), e.city].filter(Boolean).join(' · ');
  return {
    face: initials(e.title),
    title: e.title,
    sub,
    ...(e.status === 'published' ? { figure: { value: whole(e.sold), label: 'sold' } } : { tag: { text: EVENT_STATUS_WORDS[e.status], tone: EVENT_TONES[e.status] } }),
  };
}

// ---------- An event ----------

type Event = StaffEvent['event'];

/** Whether the event is in App content's Promoted list, as Galaxy reads it: by its link. */
export const isPromoted = (c: ContentAdmin, slug: string) => c.content.promoted.some((p) => p.href === `/event/${slug}`);

/** Whether the page reads App content at all: only for its holders (the API refuses anyone else). */
export const readsPromoted = (staff: Staff | null) => hasPage(staff, 'app-content');

/** Promote's gate: null (not offered) for anyone without App content or while their read of it hasn't come back, else
 * whether the event is promoted. */
export const promotedOf = (staff: Staff | null, content: ContentAdmin | null, slug: string): boolean | null =>
  readsPromoted(staff) && content ? isPromoted(content, slug) : null;

/** Galaxy's (and the API's) rules for the bar. Unpublish: published and never booked (a cancelled booking counts).
 * Cancel: published and not ended, ended being the end (or the start, with no end) at or before now: instants, so the
 * phone's zone doesn't move it. Promote: holders of App content whose read of it came back (`promoted` not null), on a
 * published event; Unpromote whenever it's in the list. */
export function eventActs(s: StaffEvent, promoted: boolean | null, now: number) {
  const e = s.event;
  const published = e.status === 'published';
  const ended = Date.parse(e.endsAt ?? e.startsAt ?? '') <= now;
  return {
    unpublish: published && s.bookings === 0,
    cancel: published && !ended,
    promote: promoted === null ? null : promoted ? ('unpromote' as const) : published ? ('promote' as const) : null,
  };
}

/** Promote's save, as Galaxy's promoteEvent: from the list just read, the event's link taken out, then put at the end
 * when promoting; the whole list goes with the `at` it was read with (null if never saved). Promoted holds 10. */
export function promoteBody(c: ContentAdmin, slug: string, on: boolean): { value: ContentAdmin['content']['promoted']; at: string | null } | { error: string } {
  const href = `/event/${slug}`;
  const list = c.content.promoted.filter((p) => p.href !== href);
  if (on && list.length >= 10) return { error: 'Promoted holds 10 events. Take one out in App content first.' };
  return { value: on ? [...list, { href }] : list, at: c.saved.promoted?.at ?? null };
}
export const PROMOTE_PATH = '/galaxy/app-content/promoted';

export type EventAct = 'unpublish' | 'cancel';

/** The write, its body as Galaxy sends it. */
export const eventWrite = (id: string, act: EventAct, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/events/${encodeURIComponent(id)}/${act}`,
  body: { reason },
  ms: act === 'cancel' ? CANCEL_WAIT : undefined,
});
/** A cancel refunds payment by payment inside one transaction, so it gets a minute rather than the client's usual wait. */
export const CANCEL_WAIT = 60_000;

/** After a refused or lost write the page may be stale (a timed-out cancel that went through answers 409 on a retry):
 * read the event again. GET /galaxy/events/:id writes no audit row. */
export const rereadAfter = (status: number) => status === 409 || status === 0 || status >= 500;

/** The tickets on the page: seats sold, seats there are (null when any type has no limit), and their worth at ticket
 * price, in paise. */
export function ticketsSold(s: StaffEvent) {
  const sold = s.tickets.reduce((n, t) => n + t.sold, 0);
  const of = s.tickets.every((t) => t.quantity !== null) && s.tickets.length > 0 ? s.tickets.reduce((n, t) => n + t.quantity!, 0) : null;
  const paise = s.tickets.reduce((n, t) => n + t.pricePaise * t.sold, 0);
  return { sold, of, paise };
}

/** The sheets' words. Cancel says plainly that every booking goes and every paid one is refunded in full (the API does
 * it, payment by payment, fees included, less anything already refunded), with the page's count and the tickets' worth
 * at ticket price, which isn't the refund total. The reason goes to the host's Admins (eventTakenDown) and, on a
 * cancel, to every ticket holder (eventCancelled carries it). */
export function actSheet(s: StaffEvent, act: EventAct) {
  if (act === 'unpublish') return { title: 'Unpublish', line: 'Back to draft. It leaves the app until the host publishes it again.', confirm: 'Unpublish', placeholder: 'Reason · the host’s Admins see this', bad: false };
  const t = ticketsSold(s);
  const n = t.sold === 1 ? '1' : whole(t.sold);
  const tickets = t.sold === 1 ? 'ticket' : 'tickets';
  const line =
    t.sold === 0
      ? 'No tickets are sold. It can’t be undone.'
      : t.paise === 0
        ? `Cancels ${n} free ${tickets}. It can’t be undone.`
        : `Cancels ${n} ${tickets} worth ${inr(t.paise)} at ticket price. Every paid booking is refunded in full, fees included. It can’t be undone.`;
  return { title: 'Cancel event', line, confirm: 'Cancel event', placeholder: 'Reason · the host’s Admins and ticket holders see this', bad: true };
}

/** The page after a write, from the API's answer (the event as its team reads it), never read again: a cancel cancels
 * every confirmed booking, so no seat is sold any more. */
export function afterAct(s: StaffEvent, act: EventAct, answer: TeamEvent): StaffEvent {
  const { onlineLink: _private, ...event } = answer;
  return { ...s, event, tickets: act === 'cancel' ? s.tickets.map((t) => ({ ...t, sold: 0 })) : s.tickets };
}

const price = (p: number) => (p === 0 ? 'Free' : inr(p));

/** Event3: tags, the big number and its line, then Event, Tickets and On the page. */
export function eventFile(s: StaffEvent, promoted: boolean | null) {
  const e: Event = s.event;
  const tags: { text: string; tone: Tone }[] = [
    { text: EVENT_STATUS_WORDS[e.status], tone: EVENT_TONES[e.status] },
    ...(promoted ? [{ text: 'Promoted', tone: 'plain' as const }] : []),
  ];
  const t = ticketsSold(s);
  const big = { value: whole(t.sold), label: [t.of !== null ? `of ${whole(t.of)} sold` : 'sold', ...(t.paise ? [inr(t.paise)] : [])].join(' · ') };
  const details = {
    host: s.host.name,
    category: categories.find((c) => c.slug === e.category)?.label ?? e.category,
    starts: e.startsAt && indiaWhen(e.startsAt),
    ends: e.endsAt && indiaWhen(e.endsAt),
    place: e.place ? `${e.place.venue}, ${e.place.area}` : e.online ? 'Online' : null,
    shown: e.visibility === 'public' ? 'Public' : 'Link only',
    published: e.publishedAt && indiaDay(e.publishedAt),
    cancelled: e.cancelledAt && { day: indiaDay(e.cancelledAt), reason: e.cancelReason },
  };
  const tickets = s.tickets.map((x) => ({ key: x.id, name: x.name, value: `${price(x.pricePaise)} · ${whole(x.sold)}${x.quantity === null ? ' sold' : ` of ${whole(x.quantity)}`}` }));
  // Details' value: the category's boxes that are filled, and the age.
  const filled = keysOf(e.category).filter((k) => !!boxOf(k, e.details)).map((k) => DETAIL_LABELS[k]);
  const onPage = [...filled, ...(e.minAge ? [`${e.minAge}+`] : [])].join(', ');
  return { tags, big, details, tickets, onPage, fest: e.category === 'fests' };
}
