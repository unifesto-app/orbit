// What the widgets and the icon's long-press menu are given (boards orbit-widgets, 30 Dec 2026), pure so plan.test.ts runs
// it on Node. They sit on the home and lock screens, so it's a closed list, copied out field by field: a title, where and
// when, how many it admits, a picture and the link a tap opens. Never a QR, a code, a price, anyone's name, an answer, an
// online link or a claim link, though the tickets this reads carry them all.
// iPhone: a timeline, the widget as it is at each moment something changes, so it moves on with the app shut. Android has
// none, so it's drawn once (`fixed`) in words that stay true however old they get: the date with every time, never "On
// now" or "Tonight", and nothing that's only true for an hour (seats that freed up).
import { type EventCard, type SlotTicket, statusEvent, type Ticket, units } from '@orbit/contract';

import { dayLabel, HOLD_MS, indiaMidnight, slotTimes, timeLabel } from '../booking.ts';
import { slotLive, slotOf, slotStatus } from '../slots.ts';
import { eventStatus } from '../status.ts';
import { admits, agedTitle, checkInLine, nearDay, statusText } from '../tickets.ts';
import { doorAt, isTheDay } from './day.ts';

export type Line = { title: string; when: string; photo?: string; link: string };
/** A plan with its picture and what it admits, and the two after it. `also`: the day's other one. `big` and `small`: the
 * time on its own, for a tinted or clear home screen. */
export type PlanCard = { is: 'plan'; link: string; title: string; place?: string; when: string; till?: string; n?: number; of?: string; photo?: string; also?: { title: string; when: string }; big: string; small: string; next: Line[] };
/** Words alone: on Pearl for a ticket's news, else on Charcoal (a slot, an online event, seats free). */
export type NoteCard = { is: 'note'; link: string; title: string; paper?: true; line: string; when?: string; button?: string; next: Line[] };
export type NoneCard = { is: 'none'; n?: string; line: string; link: string };
export type TicketCard = PlanCard | NoteCard | NoneCard;
/** The lock screen's three shapes: the title over `line`, `brief` beside the date, and the round one's `big` over `small`,
 * in a ring once `share` of its 3 hours is gone. */
export type LockCard = { link: string; title: string; line: string; brief: string; big?: string; small?: string; share?: number };
export type WeekCard = { is: 'week'; events: Line[] } | NoneCard;

/** The Live Activity, flat and closed, as a push will send it whole one day: iOS draws it again by itself only once, at
 * `at` (the start, an event's end, or a hold's), so it carries both halves. Till then a countdown to `at` over `small`,
 * or `big` in its place (on now, all in, a new start). From then `then` over `thenSmall`, or a countdown to `end`: with the app closed
 * those can stay up for hours, so they're words that stay true. A push has no `photo`: that's a file on this phone. */
export type LiveCard = {
  link: string; title: string; line: string; photo?: string;
  under?: string; // the island's line, when it says more than `line`
  since: number; at: number; // what the bar runs between
  drains?: true; // a hold's bar empties
  small: string; big?: string;
  n?: number; foot?: string; button?: string; // the foot goes at `at`, unless it's a ticket's (`n`)
  thenLine?: string; then?: string; thenSmall: string; end?: number;
};
/** A priced slot held in the Book a slot sheet, till `until` on the phone's clock. */
export type Hold = { title: string; what: string; start: number; end: number; until: number };

/** Each ticket's start as this phone first saw it, and since when it's been another, and what it was. */
export type Starts = Record<string, { at: string; moved?: number; was?: string }>;
export type Input = {
  tickets: readonly Ticket[]; // as this phone has them, the past and cancelled ones too
  slots: readonly SlotTicket[];
  gone: readonly SlotTicket[]; // slots that left the list before their end, as read since
  starts: Starts;
  saved: readonly EventCard[];
  free: readonly { event: EventCard; at: number }[]; // waitlisted, and told then that seats freed up
  near: readonly EventCard[]; // near you, soonest first, as Home shows them
  photos: Readonly<Record<string, string>>; // the files made so far, by the picture's URL
};
export const EMPTY: Input = { tickets: [], slots: [], gone: [], starts: {}, saved: [], free: [], near: [], photos: {} };

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NEWS = 3 * DAY; // how long a moved date or a cancellation leads its ticket
const FRESH = 2 * HOUR; // how long freed seats, or booking just opened, are worth saying
const SOON = 3 * HOUR; // the lock screen counts down from here
const STEP = 5 * MIN; // ponytail: the countdown moves every 5 minutes; every minute is 5 times the entries
// Entries in a timeline. iOS draws every one of them at once in 30 MB, pictures and all, so few where there are pictures.
const MOST = 12;
const MOST_LOCK = 80;
const NEAR_CAP = 100; // discover's own (api/src/events/public.ts), so 100 of them may be more

export const NONE: NoneCard = { is: 'none', line: 'See what’s near you', link: 'heyorbit://search?when=week' };
const link = (path: string) => `heyorbit:/${path}`;
const short = (at: number) => timeLabel(at).replace(':00', ''); // "8 PM"
const at = (iso: string) => Date.parse(iso);

// "Tonight", "Today", "Sun" within the week, else "Sun 17 Jan"; the date always when it's fixed.
const dayOf = (start: number, now: number, fixed: boolean) => {
  if (fixed) return dayLabel(start);
  const days = Math.round((indiaMidnight(start) - indiaMidnight(now)) / DAY);
  return days === 0 ? nearDay(start, now)! : days > 0 && days < 7 ? dayLabel(start).slice(0, 3) : dayLabel(start);
};
const whenOf = (start: number, now: number, fixed: boolean) => (!fixed && start <= now ? 'On now' : `${dayOf(start, now, fixed)} ${short(start)}`);
const slotWhen = (s: Pick<SlotTicket, 'start' | 'end'>, now: number, fixed: boolean) =>
  !fixed && at(s.start) <= now ? 'On now' : `${dayOf(at(s.start), now, fixed)} ${slotTimes(at(s.start), at(s.end)).replaceAll(':00', '')}`;
const tillOf = (start: number, end: number) => `till ${end - start < DAY ? '' : `${dayLabel(end)}, `}${short(end)}`;
const urlOf = (e: EventCard) => e.wide ?? e.poster;

// One thing they're going to, as it is at `now`, with everything but what comes after it.
type Shown = { card: Omit<PlanCard, 'next'> | Omit<NoteCard, 'next'>; lock: Omit<LockCard, 'link' | 'title'> };
type Going = Shown & { start: number; end: number; leads: boolean; line: Line; off?: true }; // `off`: cancelled, or released

/** The lock screen's words for when: the time alone today, as the date is above it. */
function lockWords(title: string, start: number, now: number, fixed: boolean, when: string, place?: string): Shown['lock'] {
  const today = !fixed && start > now && indiaMidnight(start) === indiaMidnight(now);
  const said = today ? short(start) : when;
  return { brief: said === 'On now' ? `${title}, on now` : `${title} ${said}`, line: today && place ? `${said}, ${place}` : said };
}

function ofTicket(t: Ticket, i: Input, now: number, fixed: boolean): Going | null {
  const e = t.event;
  const [start, end] = [at(e.startsAt), at(e.endsAt)];
  const cancelled = t.status === 'cancelledByHost';
  if (end <= now || (t.status !== 'confirmed' && !cancelled)) return null;
  if (cancelled && start <= now) return null;
  const url = urlOf(e);
  const photo = url ? i.photos[url] : undefined;
  const to = link(`/ticket/${t.id}`);
  const when = whenOf(start, now, fixed);
  const base = { link: to, title: e.title };
  const today = indiaMidnight(start) === indiaMidnight(now);
  const line = (said: string): Line => ({ title: e.title, when: said, link: to, ...(photo && { photo }) });
  const news = (said: string, more?: string): Going => ({
    start, end, leads: today, line: line(more ?? said), ...(!more && { off: true }),
    card: { ...base, is: 'note', paper: true, line: said, button: 'View ticket', ...(more && { when: more }) },
    lock: { line: more ?? said, brief: `${e.title}, ${said.toLowerCase()}` },
  });
  if (cancelled) {
    const since = t.cancelledAt ? at(t.cancelledAt) : 0;
    return now < since + NEWS || today ? news(statusText({ status: t.status })!) : null;
  }
  const moved = i.starts[t.id]?.moved;
  if (moved !== undefined && now < moved + NEWS && start > now) return news('The date moved', `Now ${dayOf(start, now, fixed)} ${short(start)}`);
  const small = dayOf(start, now, fixed);
  const face = { big: short(start), small: small === 'Tonight' || small === 'Today' ? small.toLowerCase() : small };
  if (!e.place)
    return {
      start, end, leads: isTheDay(start, now), line: line(when),
      card: { ...base, is: 'note', line: 'Online', when, button: t.onlineLink ? 'Join online' : 'View ticket' },
      lock: { ...lockWords(e.title, start, now, fixed, when), ...face },
    };
  // Checked in: how many are in stands where the time was.
  const inside = t.admitted > 0 ? checkInLine({ ...t, checkedInAt: null }) : undefined;
  const till = tillOf(start, end);
  const said = inside ?? when;
  const n = admits(t);
  const toGo = Math.ceil((start - now) / STEP) * 5;
  const counts = !inside && start > now && start - now <= SOON;
  const of = n === 1 ? 'ticket' : 'tickets';
  return {
    start, end, leads: isTheDay(start, now), line: line(said),
    card: {
      ...base, is: 'plan', place: `${e.place.venue}, ${e.place.area}`, when: said, till, n, of, ...(photo && { photo }),
      ...(inside || (!fixed && start <= now) ? { big: said, small: till } : face),
    },
    lock: {
      ...(inside ? { line: inside, brief: `${e.title}, ${inside}` } : lockWords(e.title, start, now, fixed, when, e.place.venue)),
      ...(counts ? { big: toGo < 60 ? `${toGo} min` : `${Math.floor(toGo / 60)}h${toGo % 60 ? ` ${toGo % 60}` : ''}`, small: 'to go', share: 1 - (toGo * MIN) / SOON } : { big: String(n), small: of }),
    },
  };
}

function ofSlot(s: SlotTicket, now: number, fixed: boolean): Going | null {
  const [start, end] = [at(s.start), at(s.end)];
  const over = slotStatus(s);
  if (end <= now || (!over && !slotLive(s, now))) return null;
  const to = link(`/slot-ticket/${s.id}`);
  const what = s.station.whole ? `${s.station.name}, ${units(s.station, s.count)}` : slotOf(s);
  const when = over ?? slotWhen(s, now, fixed);
  const base = { link: to, title: s.venue.name };
  const day = dayOf(start, now, fixed);
  return {
    start, end, leads: start <= now || indiaMidnight(start) === indiaMidnight(now), ...(over && { off: true }),
    line: { title: `${s.venue.name}, ${s.station.whole ? s.station.name : slotOf(s)}`, when, link: to },
    card: { ...base, is: 'note', line: over ?? what, ...(!over && { when }) },
    lock: over
      ? { line: over, brief: `${s.venue.name}, ${over.toLowerCase()}` }
      : { ...lockWords(s.venue.name, start, now, fixed, when), big: short(start), small: day === 'Tonight' || day === 'Today' ? day.toLowerCase() : day },
  };
}

// What's on, or starts today within 3 hours, leads, the latest day's first: tonight's show goes ahead of a fest that
// started yesterday, till it ends. Then the rest, soonest first.
const dayOn = (g: Going, now: number) => {
  const day = indiaMidnight(g.start);
  return !g.off && (g.start <= now || (day === indiaMidnight(now) && g.start - now <= SOON)) ? day : 0;
};
// Everything they're going to at `now`, in that order.
const goingAt = (i: Input, now: number, fixed: boolean): Going[] =>
  [...i.tickets.map((t) => ofTicket(t, i, now, fixed)), ...[...i.slots, ...i.gone].map((s) => ofSlot(s, now, fixed))].filter((g) => g !== null).sort((a, b) => dayOn(b, now) - dayOn(a, now) || a.start - b.start);

// Seats that freed up on an event they're waiting for, then booking that opens today on one they saved.
function lead(i: Input, now: number, fixed: boolean): Shown | null {
  const has = new Set(i.tickets.filter((t) => t.status === 'confirmed').map((t) => t.event.id));
  const free = fixed ? undefined : i.free.find((f) => !has.has(f.event.id) && f.at <= now && now < Math.min(f.at + FRESH, at(f.event.startsAt)));
  if (free)
    return {
      card: { is: 'note', link: link(`/book/${free.event.slug}`), title: free.event.title, line: 'You’re on the waitlist', when: 'Seats are free', button: 'Book' },
      lock: { line: 'Seats are free', brief: `${free.event.title}, seats are free` },
    };
  for (const e of i.saved) {
    if (has.has(e.id)) continue;
    const s = statusEvent(e);
    const opens = s.salesOpen ? at(s.salesOpen) : NaN;
    if (!(now >= indiaMidnight(opens) && now < opens + (fixed ? 0 : FRESH))) continue;
    const st = eventStatus(s, now);
    if (!['opensSoon', 'open', 'justAnnounced', 'fillingFast', 'almostFull'].includes(st.kind)) continue;
    const book = s.pricePaise ? 'Booking' : 'Registration'; // eventStatus's words
    const when = fixed ? `${book} from ${dayLabel(opens)} ${short(opens)}` : st.kind === 'opensSoon' ? `${book} opens ${short(opens)}` : `${book} open`;
    const url = urlOf(e);
    const photo = url ? i.photos[url] : undefined;
    const soon = st.kind === 'opensSoon';
    return {
      card: {
        is: 'plan', link: link(`/${soon ? 'event' : 'book'}/${e.slug}`), title: e.title, when, ...(e.place && { place: `${e.place.venue}, ${e.place.area}` }), ...(photo && { photo }),
        big: soon ? short(opens) : 'Open', small: soon ? `${book.toLowerCase()} opens` : 'to book',
      },
      lock: { line: when, brief: `${e.title}, ${when.charAt(0).toLowerCase()}${when.slice(1)}` },
    };
  }
  return null;
}

const weekOf = (i: Input, now: number) => i.near.filter((e) => at(e.endsAt) > now && at(e.startsAt) < now + 7 * DAY);
function noneAt(i: Input, now: number): NoneCard {
  const n = weekOf(i, now).length;
  if (!n) return NONE;
  const more = i.near.length >= NEAR_CAP && at(i.near.at(-1)!.startsAt) < now + 7 * DAY;
  return { ...NONE, n: `${n}${more ? '+' : ''}`, line: 'near you this week' };
}

// What leads at `now`: today's plan, else what they're waiting to book, else the next plan; and every plan.
function leading(i: Input, now: number, fixed: boolean) {
  const all = goingAt(i, now, fixed);
  // Fixed, it could stay up for days, so nothing they're only waiting to book hides a plan.
  const other = all[0]?.leads || (fixed && all.length) ? null : lead(i, now, fixed);
  return { all, other };
}
export function ticketAt(i: Input, now: number, fixed = false): TicketCard {
  const { all, other } = leading(i, now, fixed);
  const [first, second] = all;
  if (other) return { ...other.card, next: all.slice(0, 2).map((g) => g.line) };
  if (!first) return noneAt(i, now);
  // Two in one day: today, or on Android any one day, as its times carry their date.
  const pair = second && first.card.is === 'plan' && indiaMidnight(second.start) === indiaMidnight(first.start) && (fixed || first.leads);
  const also = pair && { title: second.line.title, when: !fixed && second.start > now ? short(second.start) : second.line.when };
  return { ...first.card, next: all.slice(1, 3).map((g) => g.line), ...(also && { also }) };
}
export function lockAt(i: Input, now: number, fixed = false): LockCard {
  const { all, other } = leading(i, now, fixed);
  const it = other ?? all[0];
  if (it) return { link: it.card.link, title: it.card.title, ...it.lock };
  const { n, line, link: to } = noneAt(i, now);
  return n ? { link: to, title: `${n} near you`, line: 'this week', brief: `${n} ${line}`, big: n, small: 'near you' } : { link: to, title: 'Orbit', line, brief: line };
}

export function weekAt(i: Input, now: number, fixed = false): WeekCard {
  const has = new Set(i.tickets.filter((t) => t.status === 'confirmed').map((t) => t.event.id));
  const events = weekOf(i, now)
    .filter((e) => !has.has(e.id))
    .slice(0, 3)
    .map((e): Line => {
      const url = urlOf(e);
      const photo = url ? i.photos[url] : undefined;
      return { title: agedTitle(e), when: whenOf(at(e.startsAt), now, fixed), link: link(`/event/${e.slug}`), ...(photo && { photo }) };
    });
  return events.length ? { is: 'week', events } : NONE;
}

// The moments a thing's words change: the day it's within a week, its day, its start and its end.
const turns = (start: number, end: number) => [indiaMidnight(start) - 6 * DAY, indiaMidnight(start), start, end];
const steps = (start: number) => Array.from({ length: SOON / STEP + 1 }, (_, k) => start - k * STEP);

/** A widget over time: as it is now, then at each moment it changes. Past `most`, one last entry in words that stay true. */
function over<T>(draw: (now: number, fixed: boolean) => T, moments: readonly number[], now: number, most = MOST): { date: Date; card: T }[] {
  const times = [now, ...[...new Set(moments)].filter((t) => t > now).sort((a, b) => a - b)];
  const out: { date: Date; card: T }[] = [];
  let last = '';
  for (const t of times) {
    const card = draw(t, out.length === most);
    const text = JSON.stringify(card);
    if (text === last) continue;
    last = text;
    out.push({ date: new Date(t), card });
    if (out.length > most) break;
  }
  return out;
}
const moments = (i: Input) => [
  ...[...i.tickets.map((t) => t.event), ...i.near].flatMap((e) => turns(at(e.startsAt), at(e.endsAt))),
  ...[...i.slots, ...i.gone].flatMap((s) => turns(at(s.start), at(s.end))),
  ...[...i.tickets.map((t) => at(t.event.startsAt)), ...i.slots.map((s) => at(s.start))].map((start) => start - SOON),
  ...i.tickets.flatMap((t) => (t.cancelledAt ? [at(t.cancelledAt) + NEWS] : [])),
  ...Object.values(i.starts).flatMap((s) => (s.moved ? [s.moved + NEWS] : [])),
  ...i.free.map((f) => f.at + FRESH),
  ...i.saved.flatMap((e) => {
    const opens = at(statusEvent(e).salesOpen ?? '');
    return Number.isNaN(opens) ? [] : [indiaMidnight(opens), opens, opens + FRESH];
  }),
];
export const ticketTimeline = (i: Input, now: number) => over((t, fixed) => ticketAt(i, t, fixed), moments(i), now);
export const lockTimeline = (i: Input, now: number) => over((t, fixed) => lockAt(i, t, fixed), [...moments(i), ...i.tickets.flatMap((t) => steps(at(t.event.startsAt)))], now, MOST_LOCK);
export const weekTimeline = (i: Input, now: number) =>
  over((t, fixed) => weekAt(i, t, fixed), i.near.flatMap((e) => [...turns(at(e.startsAt), at(e.endsAt)), at(e.startsAt) - 7 * DAY]), now);

const LEAVES = 30 * MIN; // how far into an event its Live Activity stays
type Live = { opens: number; leaves: number; card: LiveCard };
function liveTicket(t: Ticket, i: Input, now: number): Live | null {
  if (t.status !== 'confirmed') return null;
  const e = t.event;
  const [start, end] = [at(e.startsAt), at(e.endsAt)];
  const { moved = 0, was } = i.starts[t.id] ?? {};
  // A start the host moved within its day, heard of from an hour before: that's what they need to see.
  const old = was && indiaMidnight(at(was)) === indiaMidnight(start) && moved >= Math.min(at(was), start) - HOUR ? at(was) : undefined;
  const inside = t.admitted > 0 ? checkInLine({ ...t, checkedInAt: null }) : undefined;
  const url = urlOf(e);
  const photo = url ? i.photos[url] : undefined;
  const place = e.place?.venue ?? 'Online';
  const n = admits(t);
  return {
    opens: doorAt(Math.min(old ?? start, start)),
    leaves: inside ? start : Math.min(start + LEAVES, end),
    card: {
      link: link(`/ticket/${t.id}`), title: e.title, ...(photo && { photo }),
      line: now >= start ? place : inside ? `Starts ${short(start)}` : old ? `was ${short(old)}` : place,
      under: `${place}, ${short(start)}`,
      // Only the app says On now, and iOS draws it again at the end; with the app closed the start is its one redraw.
      since: doorAt(start), at: now < start ? start : end,
      ...(now >= start ? { big: 'On now', small: tillOf(start, end) } : inside ? { big: inside, small: '' } : old ? { big: short(start), small: 'new start' } : { small: 'to start' }),
      ...(!inside && (!old || now >= start) && { n, foot: n === 1 ? 'ticket' : 'tickets', button: 'View ticket' }),
      thenLine: place, then: 'Started', thenSmall: short(start),
    },
  };
}
function liveSlot(s: SlotTicket, now: number): Live | null {
  if (!slotLive(s, now)) return null;
  const [start, end] = [at(s.start), at(s.end)];
  const [what, many] = s.station.whole ? [s.station.name, units(s.station, s.count)] : [slotOf(s), undefined];
  return {
    opens: doorAt(start), leaves: end,
    card: {
      link: link(`/slot-ticket/${s.id}`), title: s.venue.name, line: `${what}, ${slotTimes(start, end).replaceAll(':00', '')}`,
      since: doorAt(start), at: start, small: 'to start', ...(many && { foot: many }), button: 'View ticket',
      thenLine: many ? `${what}, ${many}` : what, thenSmall: `left, ${tillOf(start, end)}`, end,
    },
  };
}
/** The one Live Activity at `now`: the hold being paid for, else the first plan, in the widgets' own order, from an hour
 * before it starts to 30 minutes in (a slot, to its end). `again`: when to ask again, if the app's still open. */
export function liveAt(i: Input, hold: Hold | null, now: number): { card: LiveCard | null; again: number | null } {
  const order = goingAt(i, now, false).map((g) => g.line.link);
  const all = [...i.tickets.map((t) => liveTicket(t, i, now)), ...i.slots.map((s) => liveSlot(s, now))].filter((x) => x !== null);
  const next = [...all.flatMap((x) => [x.opens, x.card.at, x.leaves]), hold?.until ?? 0].filter((t) => t > now);
  const again = next.length ? Math.min(...next) : null;
  if (hold && now < hold.until) {
    const when = slotWhen({ start: new Date(hold.start).toISOString(), end: new Date(hold.end).toISOString() }, now, false);
    return {
      // Its own link, which only brings the app to the front, where the checkout still is (heldOpen).
      // Its time up with the app closed, they may have paid or not: its last words are true of both.
      card: { link: `${HELD}${hold.until}`, title: hold.title, line: `${hold.what}, ${when}`, since: hold.until - HOLD_MS, at: hold.until, drains: true, small: 'left', foot: 'Held while you pay', button: 'Back to Orbit', then: 'Open Orbit', thenSmall: 'to see your booking' },
      again,
    };
  }
  const on = all.filter((x) => x.opens <= now && now < x.leaves).sort((a, b) => order.indexOf(a.card.link) - order.indexOf(b.card.link));
  return { card: on[0]?.card ?? null, again };
}

const HELD = 'heyorbit://held/';
/** Where a hold's own link goes; undefined for any other. With the app running, null: it comes to the front as it was, on
 * its checkout, and no second sheet opens over it. Closed since, its hold is out of reach, so Tickets, which has the slot
 * once it's paid. */
export const heldOpen = (path: string, initial: boolean) => (!path.startsWith(HELD) ? undefined : initial ? '/account/tickets' : null);

/** What a Live Activity is on, by its link, as the API is told; undefined for a hold's, which the API doesn't know. */
export function liveOn(to: string): { on: 'ticket' | 'slot'; id: string } | undefined {
  const [, on, id] = /^heyorbit:\/\/(ticket|slot-ticket)\/([\w-]+)$/.exec(to) ?? [];
  return id ? { on: on === 'ticket' ? 'ticket' : 'slot', id } : undefined;
}

/** What one is for: the link it opens and its start (LiveCard `since`), so a plan moved to another time is another. */
export type LiveFor = Pick<LiveCard, 'link' | 'since'>;
const liveKey = (x: LiveFor) => `${x.link}|${x.since}`;
/** Which Live Activity the app has up, by iOS's id, and the ones swiped away, by liveKey, with when that was seen. */
export type LiveKept = { up?: LiveFor & { id: string }; gone: Record<string, number> };
/** What to do with the ones `running` for `to` to be up, or none: `end` these, then `update` that one or `start` anew.
 * `keep` is true before any start, so one that throws leaves nothing behind. Ours that iOS has no more was swiped away,
 * and stays away for a day, longer than any of them lasts; one ended here isn't. One the API ended reads as swiped too:
 * expo-widgets lists only what's running, never why one went. It ended as there was nothing left to show, and a plan
 * moved to the next day still gets its own. */
export function liveNext(kept: LiveKept | null, running: readonly string[], to: LiveFor | null, now: number): { end: string[]; update?: string; start?: true; keep: LiveKept } {
  const up = kept?.up;
  const gone = Object.fromEntries(Object.entries(kept?.gone ?? {}).filter(([, t]) => now - t < DAY));
  const swiped = !!up && !running.includes(up.id);
  if (swiped) gone[liveKey(up)] = now;
  const update = up && !swiped && up.link === to?.link ? up.id : undefined;
  return { end: running.filter((id) => id !== update), keep: { ...(update && { up: { ...up!, since: to!.since } }), gone }, ...(update ? { update } : to && !(liveKey(to) in gone) && { start: true as const }) };
}

export type Photo = { url: string; wide: boolean; mini?: true };
/** The pictures to have on the phone, four at most: the next plan's, the week's three, then the plans after it. `wide`:
 * the 4:3, else the 3:4 poster. And the Live Activity's own small one (`mini`): iOS may refuse one bigger than its place. */
export function photosFor(i: Input, now: number): Photo[] {
  const wide = new Map([...i.tickets.map((t) => t.event), ...i.saved, ...i.near].flatMap((e) => (urlOf(e) ? [[urlOf(e)!, !!e.wide] as const] : [])));
  const all = { ...i, photos: Object.fromEntries([...wide.keys()].map((url) => [url, url])) };
  const card = ticketAt(all, now);
  const week = weekAt(all, now);
  const live = liveAt(all, null, now).card?.photo;
  const wanted = [card.is === 'plan' && card.photo, ...(week.is === 'week' ? week.events : []).map((e) => e.photo), ...(card.is === 'none' ? [] : card.next).map((e) => e.photo)];
  return [...new Set(wanted.filter((u): u is string => !!u))].slice(0, 4).map((url): Photo => ({ url, wide: wide.get(url)! })).concat(live ? [{ url: live, wide: wide.get(live)!, mini: true }] : []);
}

/** Each live ticket's start, kept from when it was first seen, so a date the host moves is known as moved. */
export function startsNow(had: Starts, tickets: readonly Ticket[], now: number): Starts {
  return Object.fromEntries(
    tickets
      .filter((t) => t.status === 'confirmed')
      .map((t) => {
        const was = had[t.id];
        return [t.id, !was ? { at: t.event.startsAt } : at(was.at) === at(t.event.startsAt) ? was : { at: t.event.startsAt, moved: now, was: was.at }];
      }),
  );
}

/** Whether the tickets are asked for again as the app comes to the front: not within a minute of the last time. A clock
 * set back counts as long ago. */
export const loadDue = (asked: number | null, now: number) => asked === null || now < asked || now - asked >= MIN;

export type MenuItem = { id: 'ticket' | 'search' | 'saved' | 'chat' | 'login'; title: string; subtitle?: string; href: string };
/** The icon's long-press menu. Nothing moves it on by itself on either phone, so its time has its date. Android shows at
 * most 10 characters, so its View ticket is Ticket. */
export function menuFor(i: Input | null, now: number, android: boolean): MenuItem[] {
  const search: MenuItem = { id: 'search', title: 'Search', href: '/search' };
  if (!i) return [search, { id: 'login', title: 'Sign in', href: '/login' }];
  // Only one they can still use: never a cancelled one, or a slot that's gone.
  const next = goingAt({ ...i, tickets: i.tickets.filter((t) => t.status === 'confirmed'), gone: [], starts: {} }, now, true)[0];
  return [
    ...(next ? [{ id: 'ticket' as const, title: android ? 'Ticket' : 'View ticket', ...(!android && { subtitle: `${next.card.title}, ${dayLabel(next.start)} ${short(next.start)}` }), href: next.card.link.slice('heyorbit:/'.length) }] : []),
    search,
    { id: 'saved', title: 'Saved', href: '/account/saved' },
    { id: 'chat', title: 'Ask Orbit', href: '/chat' },
  ];
}
