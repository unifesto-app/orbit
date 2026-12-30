// What Play Partner's Today widget and long-press menu are given, pure so widgetPlan.test.ts runs it on Node (boards Play
// Partner, orbit-widgets, approved 30 Dec 2026). It sits on the home and lock screens, so what's kept is a closed list,
// picked field by field from the day Today reads: kinds, counts and times. Never who booked, a code, a price or a
// block's reason. What's free, late or full is day.ts's own sum, as Today's.
// An iPhone draws the claims it knows forward (a slot starts, a walk-in ends), saying from when it knows them; that
// nobody came is only said when Today saw it.
import type { Me } from '@orbit/contract';

import { home, linkTo } from '../links.ts';
import { type Card, type Cards, type Due, hm, type Kind, type Line, loading, type MenuItem, momentsOf, oldLine, onTeams, said, type Shown, STALE, unread } from '../widgetCard.ts';
import { atDoor, type Claim, dayLabel, door, EARLY, HOUR, indiaMidnight, MIN, noShow, nothingBooked, openingDay, type StationType, steps, taken, timeLabel, type Venue } from './day.ts';
import type { fromApi } from './live.ts';
import { heldSeat, seats } from './seats.ts';
import { units } from './words.ts';

const DAY = 24 * HOUR;
const WINDOW = 6; // hours of the day a chart shows

type Type = Pick<StationType, 'id' | 'name' | 'count' | 'unit' | 'step'>;
type Held = Pick<Claim, 'type' | 'kind' | 'count' | 'start' | 'end' | 'checkedIn' | 'in' | 'released' | 'held' | 'holdEnds' | 'paying'>;
export type VenueNow = {
  at: number;
  offline?: boolean; // the last read got no answer
  day?: { open: [number, number]; opens: number; closes: number; types: Type[]; claims: Held[]; next?: number }; // none: the venue isn't set up
};
/** The booking the Live Activity is on: its venue and start, no more. */
export type DueSeen = { host: string; start: number };
export type Kept = { hosts: Record<string, VenueNow>; due?: DueSeen };

/** The next opening after the day that starts at `day`, from the venue's week (Sunday first; only an Admin reads it). */
export function opensNext(week: readonly (readonly [number, number] | null)[] | undefined, day: number): number | undefined {
  for (let n = 1; week && n <= 7; n++) {
    const at = day + n * DAY;
    const open = week[new Date(at + 330 * MIN).getUTCDay()];
    if (open) return at + open[0] * HOUR;
  }
  return undefined;
}

/** Today's day, less everyone's name. `d` null: not set up yet. */
export function venueSeen(d: ReturnType<typeof fromApi> | null, at: number, o: { offline?: boolean; week?: readonly (readonly [number, number] | null)[] } = {}): VenueNow {
  if (!d) return { at };
  const next = opensNext(o.week, d.hours.day);
  return {
    at,
    ...(o.offline && { offline: true }),
    day: {
      open: d.venue.open,
      opens: d.hours.opens,
      closes: d.hours.closes,
      types: d.venue.types.map(({ id, name, count, unit, step }) => ({ id, name, count, unit, step })),
      claims: d.claims.map(({ type, kind, count, start, end, checkedIn, in: inside, released, held, holdEnds, paying }) => ({ type, kind, count, start, end, checkedIn, in: inside, released, held, holdEnds, paying })),
      ...(next !== undefined && { next }),
    },
  };
}

export type Who = { me: Pick<Me, 'teams'>; picked: string | null }; // `picked`: the venue last chosen, where the app starts too
export const prune = (k: Kept, who: Who): Kept => {
  const mine = seats(who.me).map((s) => s.hostId);
  return { hosts: Object.fromEntries(Object.entries(k.hosts).filter(([id]) => mine.includes(id))), ...(k.due && mine.includes(k.due.host) && { due: k.due }) };
};
/** The venue it's about: the only one, or the one chosen in You; '' with several and none chosen yet. */
export const on = (who: Who) => {
  const mine = seats(who.me);
  return mine.length === 1 ? mine[0]!.hostId : (mine.find((s) => s.hostId === who.picked)?.hostId ?? '');
};

/** "5-a-side, 1 pitch". */
const what = (t: Type, n: number) => `${t.name}, ${units(t as StationType, n)}`;

/** A venue's day at `t`. */
function todayCards({ hostId: id, name }: { hostId: string; name: string }, v: VenueNow | undefined, here: boolean, t: number, android: boolean): Cards {
  const today = linkTo('station', { to: 'today', host: id });
  if (!v) return here ? loading('Play Partner', today) : unread(name, today);
  const d = v.day;
  const old = oldLine(v.at, t, android);
  const open = { label: 'Open', link: today };
  const say = (title: string, line: string, act: boolean, round: Cards['round'], age: string | null | undefined = old) => said({ is: 'say', title, line, link: today, ...(act && { act: open }), ...(age && { old: age }) }, round);
  if (!d) return say('Nothing set up yet', 'An Admin adds it in Venue', true, { big: '', small: 'Not set up' }, null);
  const venue = { open: d.open, types: d.types } as unknown as Venue;
  const claims = d.claims.filter((c) => !(c.held && (c.holdEnds ?? Infinity) <= t)).map((c, i): Claim => ({ ...c, id: String(i) })); // a hold nobody paid for is free again
  const day = d.opens - d.open[0] * HOUR;
  // Another day's opening by now: nothing here knows it.
  if (openingDay(venue, t) !== day && t > d.closes) return say('Your day here', 'Bookings and what’s free', true, { big: '', small: 'Open' }, null);
  if (!d.types.length) return say('Nothing set up yet', 'An Admin adds it in Venue', true, { big: '', small: 'Not set up' }, null);
  const next = d.next === undefined ? '' : `Opens ${dayLabel(d.next).slice(0, 3)} ${hm(d.next)}`;
  if (d.opens === d.closes) return say('Closed today', next, false, { big: '', small: 'Closed' }, null);
  if (t >= d.closes) return say('Closed for the day', next, false, { big: '', small: 'Closed' }, null);
  const typeOf = (c: Pick<Claim, 'type'>) => d.types.find((x) => x.id === c.type);
  const due = claims.filter((c) => atDoor(c) && typeOf(c) && !c.released && c.checkedIn === undefined && c.end > t).sort((a, b) => a.start - b.start);
  if (t < d.opens) return say(`Opens ${hm(d.opens)}`, due[0] ? `First booking ${hm(due[0].start)}` : 'Nothing booked yet', false, { big: hm(d.opens), small: 'opens' });

  const free = (x: Type, at = t) => taken(claims, x as StationType, at).free;
  /** When a full kind frees, or null when it's full till closing. */
  const freesAt = (x: Type) => claims.filter((c) => c.type === x.id && c.end > t && c.end < d.closes).map((c) => c.end).sort((a, b) => a - b).find((at) => free(x, at) > 0) ?? null;
  const state = (x: Type) => {
    const at = freesAt(x);
    return free(x) > 0 ? `${free(x)} of ${x.count} free` : at ? `till ${hm(at)}` : 'Full till closing';
  };
  const shown = d.types.find((x) => free(x) > 0) ?? d.types[0]!;
  const oneOf = (x: Type) => (d.types.some((y) => y !== x && y.unit[0] === x.unit[0]) ? x.name : x.unit[x.count === 1 ? 0 : 1]);
  const numbers = `${free(shown)} of ${shown.count}`;
  const coming = due.find((c) => c.start > t);
  const comes = coming && { type: typeOf(coming)!, at: hm(coming.start) };

  // The lock screen and Android's 2 x 1 say what's free and who's next, whatever the small one has to say first.
  const base = {
    inline: comes ? `${comes.type.name} at ${comes.at}` : `${numbers} free`,
    rect: comes ? { title: `${comes.type.name} next`, line: `${comes.at}, ${units(comes.type as StationType, coming!.count)}` } : { title: `${shown.name}, ${state(shown)}`, line: `Open till ${hm(d.closes)}` },
    round: { big: String(free(shown)), small: 'free', share: free(shown) / shown.count },
    short: { title: `${numbers} free`, line: comes ? `${comes.type.name} next, ${comes.at}` : `Open till ${hm(d.closes)}` },
  };

  const lateOne = noShow(venue, claims, v.at, v.at >= d.opens, new Set()); // as Today saw it, never worked out ahead
  const late = lateOne && t < lateOne.end ? lateOne : undefined;
  const paying = claims.filter((c) => c.held && c.paying && (c.holdEnds ?? 0) > t && typeOf(c)).sort((a, b) => a.holdEnds! - b.holdEnds!)[0];
  const small = ((): Card => {
    const all = { link: today, old };
    if (v.offline) return { is: 'say', title: 'No signal', line: oneOf(shown) === shown.name ? `${shown.name}, ${numbers} free` : `${numbers} ${oneOf(shown)} free`, link: today, old: old ?? `as of ${timeLabel(v.at)}` };
    if (late) return { is: 'say', title: 'Nobody’s here yet', line: `${typeOf(late)!.name}, ${android ? `due ${hm(late.start)}` : `${Math.floor((t - late.start) / MIN)} min late`}`, act: open, ...all };
    if (paying) {
      const name = typeOf(paying)!.name;
      if (android) return { is: 'say', title: 'Someone’s paying', line: `${name}, held till ${timeLabel(paying.holdEnds!)}`, ...all };
      return { is: 'big', big: `${Math.ceil((paying.holdEnds! - t) / MIN)} min`, line: 'left to pay', name, when: `${indiaMidnight(paying.start) === indiaMidnight(t) ? '' : `${dayLabel(paying.start)} `}${hm(paying.start)}`, ...all };
    }
    if (d.types.every((x) => free(x) === 0)) {
      const first = d.types.map((x) => ({ x, at: freesAt(x) })).filter((f) => f.at !== null).sort((a, b) => a.at! - b.at!)[0];
      return { is: 'big', big: 'Full', line: 'right now', name: first ? `${first.x.name} frees up` : 'Till closing', when: first ? hm(first.at!) : '', ...all };
    }
    if (nothingBooked(claims)) return { is: 'say', title: 'Nothing booked yet', line: `Open till ${hm(d.closes)}`, act: open, ...all };
    return { is: 'big', big: numbers, line: `${oneOf(shown)} free now`, name: comes ? `Next, ${comes.at}` : 'Nobody else due', when: comes ? what(comes.type, coming!.count) : `Open till ${hm(d.closes)}`, ...all };
  })();

  // The evening round now, six hours of it: an hour back, then what's ahead.
  const from = Math.max(d.opens, Math.min(t - ((t + 330 * MIN) % HOUR) - HOUR, d.closes - WINDOW * HOUR));
  const to = Math.min(from + WINDOW * HOUR, d.closes);
  const kinds = d.types.slice(0, 2).map((x): Kind => ({
    name: x.name,
    line: state(x),
    steps: steps(venue, x as StationType, day).filter((s) => s >= from && s < to).map((s) => {
      const n = taken(claims, x as StationType, s <= t && t < s + x.step * MIN ? t : s); // the step it's in reads as it is now
      const parts = ([['b', n.booking], ['w', n.walkin], ['x', n.block], ['f', n.free]] as const).filter(([, c]) => c > 0);
      // A cell a unit while they fit; past 8, each kind as its share of the bar.
      return x.count > 8 ? parts.map(([k, c]) => ({ k, n: c })) : parts.flatMap(([k, c]) => Array.from({ length: c }, () => ({ k, n: 1 })));
    }),
    ticks: (to - from === WINDOW * HOUR ? [from, from + 3 * HOUR] : [from]).map(hm), // the second is the middle
    now: (t - from) / (to - from),
  }));
  const lines = d.types.length > 2 ? d.types.slice(0, 3).map((x): Line => ({ name: x.name, when: '', value: String(free(x)), of: ` of ${x.count} free`, link: today })) : [];
  const age = v.offline ? `No signal, ${old ?? `as of ${timeLabel(v.at)}`}` : old;
  const rows = claims
    .filter((c) => c.kind === 'booking' && typeOf(c) && !c.released && c.end > t && (c.held ? (c.holdEnds ?? 0) > t : c.checkedIn === undefined))
    .sort((a, b) => a.start - b.start)
    .slice(0, lines.length ? 3 : 4)
    .map((c): Due => {
      const s = door(c, t);
      const missed = c === late;
      return {
        at: hm(c.start),
        what: typeOf(c)!.name,
        line: c.held ? (c.paying ? 'Paying' : 'Holding') : missed ? 'Nobody’s here yet' : s === 'soon' ? `Opens ${hm(c.start - 15 * MIN)}` : 'Check-in open',
        on: !c.held && s !== 'soon',
      };
    });
  const chart = { is: 'day' as const, kinds: lines.length ? [] : kinds, lines, link: today, ...(age && { old: age }) };
  return { ...base, small, medium: chart, large: { ...chart, due: rows, act: { label: 'Scan a ticket', link: linkTo('station', { to: 'checkin', host: id }) } } };
}

/** The widget at `t`, for every venue the account has. Signed out (`who` null) or with no seat, nothing of any. */
export function stationPlan(k: Kept, who: Who | null, t: number, android: boolean): { Today: Shown } {
  const mine = who ? seats(who.me) : [];
  if (!who || !mine.length) {
    const link = home('station');
    return { Today: { hosts: {}, picked: '', none: said({ is: 'say', title: 'Your day here', line: 'Bookings and what’s free', act: { label: who ? 'Open' : 'Sign in', link }, link }, { big: '', small: who ? 'Open' : 'Sign in' }, 'Play Partner') } };
  }
  const link = linkTo('station', { to: 'venues' });
  const none = said({ is: 'say', title: 'Which venue?', line: onTeams(mine.length), act: { label: 'Choose', link }, link }, { big: '', small: 'Choose' });
  return { Today: { hosts: Object.fromEntries(mine.map((s) => [s.hostId, todayCards(s, k.hosts[s.hostId], s.hostId === on(who), t, android)])), picked: on(who), none } };
}

/** When what it says changes by itself: a slot starts or ends, a hold runs out, the venue opens or shuts, a number gets old. */
export const stationMoments = (k: Kept, t: number): number[] =>
  momentsOf(t, Object.values(k.hosts).flatMap((v) => {
    const d = v.day;
    if (!d) return [];
    const lapses = d.claims.filter((c) => c.held && c.holdEnds).map((c) => c.holdEnds!);
    const holds = d.claims.filter((c) => c.held && c.paying && (c.holdEnds ?? 0) > t).flatMap((c) => Array.from({ length: Math.ceil((c.holdEnds! - t) / MIN) }, (_, n) => c.holdEnds! - n * MIN));
    const late = d.claims.some((c) => door({ ...c, id: '' }, v.at) === 'noShow') ? [5, 10, 15, 20, 25, 30].map((n) => v.at + n * MIN) : [];
    return [v.at + STALE, d.opens, d.closes, indiaMidnight(d.closes - 1) + DAY, indiaMidnight(d.opens) + DAY + Math.max(d.open[1] - 24, 0) * HOUR, ...lapses, ...holds.slice(0, 12), ...late, ...d.claims.flatMap((c) => [c.start - 15 * MIN, c.start, c.end])];
  }));

/** The long-press menu: the counter's three and the Week; the Week alone once it's shut for the day or has nothing to run. */
export function stationMenu(k: Kept, who: Who | null, t: number): MenuItem[] {
  const mine = who ? seats(who.me) : [];
  const seat = mine.find((s) => s.hostId === heldSeat(mine, who!.picked)); // the one the app starts on
  if (!seat) return [];
  const d = k.hosts[seat.hostId]?.day;
  const link = (to: 'checkin' | 'walkin' | 'block' | 'week') => linkTo('station', { to, host: seat.hostId });
  const week: MenuItem = { id: 'week', title: 'Week', icon: 'day', link: link('week') };
  if (seat.status === 'archived' || !d || !d.types.length || t >= d.closes) return [week];
  return [{ id: 'scan', title: 'Scan a ticket', icon: 'scan', link: link('checkin') }, { id: 'walkin', title: 'Add a walk-in', icon: 'walkin', link: link('walkin') }, { id: 'block', title: 'Block time', icon: 'block', link: link('block') }, week];
}

// ---------- the Live Activity ----------
/**
 * All the next booking's Live Activity is given (dueLayout.tsx), small and flat, so a push can send the same. iPhone
 * draws it again by itself once, at its stale date, with no reading in between: the `later` words are for then.
 */
export type DueNow = {
  title: string;
  line: string;
  name: string; // the kind, on the island and the watch
  head: string; // the open island's own line
  hours: string; // "7 to 8 PM"
  big: string; // '': a timer, down to the start, then up from it
  small: string; // the word under it
  foot: string; // '': its age instead
  aged: string; // before `old`, "As of"; '': no age to say
  old: string; // when the day was read
  laterTitle: string;
  laterSmall: string; // '': no number any more
  past: boolean; // the start has gone by
  share: number; // of a group in; 0 before anyone is
  start: number;
  end: number;
  opens: number; // when check-in opened, the bar's start
};

/**
 * The booking the counter waits for at `at`, by the counter's own rules (day.ts door): from check-in opening, the
 * soonest nobody has come for, all at that start together, one 15 minutes late after the rest; then a group partly in. `was`: the start the activity is on
 * already, so once they're in it says so till the next is due. Null: nobody's due.
 */
export function dueNow(d: VenueNow['day'], at: number, was?: number): { start: number; end: number; stale: number; now: DueNow } | null {
  const typeOf = (c: Pick<Claim, 'type'>) => d?.types.find((x) => x.id === c.type);
  const all = (d?.claims ?? []).map((c): Claim => ({ ...c, id: '' })).filter((c) => atDoor(c) && typeOf(c)).sort((a, b) => a.start - b.start);
  const here = all.filter((c) => door(c, at) === 'here');
  const out = all.filter((c) => ['open', 'late', 'noShow'].includes(door(c, at)));
  const some = here.find((c) => (c.in ?? 0) < c.count);
  const due = out.find((c) => door(c, at) !== 'noShow') ?? out[0]; // one nobody released never hides the next
  const c = due ?? some ?? here.filter((x) => x.start === was).sort((a, b) => b.checkedIn! - a.checkedIn!)[0];
  if (!c) return null;
  const group = due ? out.filter((x) => x.start === c.start) : [c];
  const type = typeOf(c)!;
  const { start } = c;
  const end = Math.max(...group.map((x) => x.end));
  const till = hm(end);
  const from = hm(start);
  const hours = `${from.slice(-2) === till.slice(-2) ? from.slice(0, -3) : from} to ${till}`;
  const ended = { laterTitle: `Ended ${till}`, laterSmall: '' };
  const base = { name: type.name, head: hours, hours, big: '', foot: '', aged: '', old: timeLabel(at), past: at >= start, share: 0, start, end, opens: start - EARLY };
  const is = (stale: number, now: Omit<DueNow, keyof typeof base> & Partial<DueNow>) => ({ start, end, stale, now: { ...base, ...now } });

  if (!due && c === some) {
    const title = units(type as StationType, c.count);
    const inside = c.in ?? 0;
    return is(at + STALE, { title, line: hours, head: title, big: `${inside} of ${c.count}`, small: 'in', foot: `${c.count - inside} still to come`, aged: 'As of', laterTitle: title, laterSmall: 'in', share: inside / c.count });
  }
  if (!due) {
    const title = `Checked in ${timeLabel(c.checkedIn!)}`;
    return is(end, { title, line: what(type, c.count), head: title, big: till, small: 'ends', ...ended });
  }
  const several = group.length > 1;
  const title = several ? `${group.length} due at ${from}` : `${type.name}, ${from}`;
  const kinds = [...new Set(group.map((x) => typeOf(x)!.name))].join(', ');
  const face = { title, line: several ? kinds : `${units(type as StationType, c.count)}, till ${till}`, ...(several && { name: `${group.length} due`, head: kinds }) };
  // Another phone may let them in with this app closed, so past the start it always says when they weren't in, and once
  // that's 15 minutes old it no longer calls them late.
  const since = { aged: 'Not in as of', laterTitle: title, laterSmall: 'since start' };
  if (at < start) return is(start, { ...face, small: 'to start', foot: 'Check-in open', ...since });
  const late = { ...face, small: 'late', ...since, ...(at + STALE >= end && ended) };
  const nobody = !several && door(c, at) === 'noShow' && { title: 'Nobody’s here yet', line: `${type.name}, ${hours}`, head: 'Nobody’s here yet' };
  return is(Math.min(at + STALE, end), { ...late, ...nobody });
}

/** Its tap, and the key of the booking it's for: today's day at that venue. It never checks in or releases. No end of its
 * own: the API may have moved the card on to the next booking, so Today's next read ends it, or the API does. */
export const dueAt = ({ host, start }: DueSeen) => ({ link: linkTo('station', { to: 'today', host }), key: String(start), ends: null, as: { on: 'due' as const, id: host, at: new Date(start).toISOString() } });
/** The booking the activity still up at a launch was last for. */
export const dueUp = ({ due }: Kept) => (due ? dueAt(due) : null);
