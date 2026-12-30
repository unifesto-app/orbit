// What the widgets and the icon's long-press menu are given (boards orbit-widgets, 30 Dec 2026), pure so plan.test.ts runs
// it on Node. They sit on the home and lock screens, so it's a closed list, copied out field by field: a title, where and
// when, how many it admits, a picture and the link a tap opens. Never a QR, a code, a price, anyone's name, an answer, an
// online link or a claim link, though the tickets this reads carry them all.
// iPhone: a timeline, the widget as it is at each moment something changes, so it moves on with the app shut. Android has
// none, so it's drawn once (`fixed`) in words that stay true however old they get: the date with every time, never "On
// now" or "Tonight", and nothing that's only true for an hour (seats that freed up).
import { type EventCard, type SlotTicket, statusEvent, type Ticket, units } from '@orbit/contract';

import { dayLabel, indiaMidnight, slotTimes, timeLabel } from '../booking.ts';
import { slotLive, slotOf, slotStatus } from '../slots.ts';
import { eventStatus } from '../status.ts';
import { admits, agedTitle, checkInLine, nearDay, statusText } from '../tickets.ts';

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

/** Each ticket's start as this phone first saw it, and since when it's been another. */
export type Starts = Record<string, { at: string; moved?: number }>;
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
const slotWhen = (s: SlotTicket, now: number, fixed: boolean) =>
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
      start, end, leads: today || start <= now, line: line(when),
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
    start, end, leads: today || start <= now, line: line(said),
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

export type Photo = { url: string; wide: boolean };
/** The pictures to have on the phone, four at most: the next plan's, the week's three, then the plans after it. `wide`:
 * the 4:3, else the 3:4 poster. */
export function photosFor(i: Input, now: number): Photo[] {
  const wide = new Map([...i.tickets.map((t) => t.event), ...i.saved, ...i.near].flatMap((e) => (urlOf(e) ? [[urlOf(e)!, !!e.wide] as const] : [])));
  const all = { ...i, photos: Object.fromEntries([...wide.keys()].map((url) => [url, url])) };
  const card = ticketAt(all, now);
  const week = weekAt(all, now);
  const wanted = [card.is === 'plan' && card.photo, ...(week.is === 'week' ? week.events : []).map((e) => e.photo), ...(card.is === 'none' ? [] : card.next).map((e) => e.photo)];
  return [...new Set(wanted.filter((u): u is string => !!u))].slice(0, 4).map((url) => ({ url, wide: wide.get(url)! }));
}

/** Each live ticket's start, kept from when it was first seen, so a date the host moves is known as moved. */
export function startsNow(had: Starts, tickets: readonly Ticket[], now: number): Starts {
  return Object.fromEntries(
    tickets
      .filter((t) => t.status === 'confirmed')
      .map((t) => {
        const was = had[t.id];
        return [t.id, !was ? { at: t.event.startsAt } : at(was.at) === at(t.event.startsAt) ? was : { at: t.event.startsAt, moved: now }];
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
