// Orbit Station's day at the counter (Play doc, "At the desk"; host apps plan, Station's Today), pure so day.test.ts
// runs it on Node. Times are epoch ms, labelled in India time (UTC+5:30, no summer time) as the people app writes them.
// - A venue books a station type by count, never a named machine: the desk picks the machine (Play).
// - Bookings, walk-ins and blocks are one list of claims; what's free at a step is the count less every claim on it.
// - Check-in opens 15 minutes before the start and closes at the booked end; a late arrival still ends at the booked end.
// - A booking nobody checked in for can be released 15 minutes after its start: no refund, and the booker is told.
// - A walk-in starts at the current step (30 minutes for gaming, the hour for pitches and courts); a booking beats it.
// - The scanner (Event day doc, slots, decision 16): the same QR at the counter, from 15 minutes before the start to the
//   booked end, counted in stations. One station, or a pitch or court booked whole, is in on the scan; several ask how
//   many are here and let nobody in until the desk taps (Event day decision 2).
// ponytail: the slot scanner returns with X7's slot codes (the day has none yet); its last version is app/scan.tsx at git
// d31550c. scan, byCode and admitTo stay here, tested, for it; seenRecently already runs Event Partner's event scanner.
// ponytail: the time labels repeat app/src/booking.ts until shared code moves
// to mobile/ (host apps plan, decision 14).

export const MIN = 60_000;
export const HOUR = 60 * MIN;
const IST = 330 * MIN;
const DAY = 24 * HOUR;
const EARLY = 15 * MIN; // check-in opens this long before the start
const NO_SHOW = 15 * MIN; // and a booking can be released this long after it, if nobody came

export type StationType = {
  id: string;
  name: string; // "Gaming PC", "5-a-side football"
  count: number;
  unit: [string, string]; // one and many: ["pitch", "pitches"]
  step: 30 | 60; // minutes between starts
  whole: boolean; // booked whole by one group: one QR, nobody counted at the door
  price: number; // paise an hour, for one
  // One cheaper window (Play 8): hours from-to (24h India time), on weekdays only or every day.
  offPeak?: { from: number; to: number; weekdays: boolean; price: number };
  coop?: number; // paise an hour for two or three playing on one (gaming); it still counts once
  games?: string; // what's on it, as plain text
};
export type Venue = {
  id: string;
  name: string;
  initials: string;
  bg: string;
  fg: string;
  area: string;
  open: [number, number]; // first and last hour, 24h India time; past 24 runs into the next morning (26 is 2 AM)
  types: StationType[];
};
export type Claim = {
  id: string;
  type: string;
  kind: 'booking' | 'walkin' | 'block';
  count: number;
  start: number;
  end: number;
  who?: string; // a booking's name
  code?: string; // its ticket code
  why?: string; // a block's reason
  checkedIn?: number; // when the first of them was let in
  in?: number; // how many are in so far, of `count`
  by?: string; // who let the first in, for "first at 6:12 PM by Ravi"
  released?: number; // when the desk released it as a no-show
  refunded?: boolean;
  again?: number; // times the desk let someone in again after Already in (logged)
  held?: boolean; // a booking still being paid for (the API's held): it takes its stations but nobody's due yet
  holdEnds?: number; // a held one's: when it lapses unless paid (or confirmed)
  paying?: boolean; // a held one on a priced station: being paid for; else a free one waiting on its confirm
};

/** Where a booking stands at the counter. */
export type Door = 'soon' | 'open' | 'late' | 'noShow' | 'here' | 'ended' | 'missed' | 'released';

/** Midnight in India on the day that holds `at`. */
export const indiaMidnight = (at: number) => at - ((at + IST) % DAY);
/**
 * The day whose opening `now` is in: at 1 AM a café open till 2 AM is still on yesterday's. Before it opens it's the
 * coming one, and after it closes the one that just ended, until midnight.
 */
export function openingDay(v: Venue, now: number): number {
  const d = indiaMidnight(now);
  return v.open[1] > 24 && now < d + (v.open[1] - 24) * HOUR ? d - DAY : d;
}
/** When that opening starts and ends, and where `now` is against it. */
export function hours(v: Venue, now: number) {
  const day = openingDay(v, now);
  const opens = day + v.open[0] * HOUR;
  const closes = day + v.open[1] * HOUR;
  return { day, opens, closes, state: now < opens ? ('before' as const) : now < closes ? ('open' as const) : ('after' as const) };
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Sun 22 Nov". */
export function dayLabel(at: number): string {
  const d = new Date(at + IST);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
/** A day as a payout says it: "today", "3 Dec", or "3 Dec 2025" in another year. India time. */
export function shortDay(iso: string, now: number): string {
  const at = Date.parse(iso);
  if (indiaMidnight(at) === indiaMidnight(now)) return 'today';
  const year = new Date(at + IST).getUTCFullYear();
  return `${dayLabel(at).slice(4)}${year === new Date(now + IST).getUTCFullYear() ? '' : ` ${year}`}`; // "Fri 11 Dec" less its weekday
}
/** An opening hour as the head says it: "11 AM", "2 AM" (26), "midnight", "noon". */
export function hourWord(h: number): string {
  const x = h % 24;
  return x === 0 ? 'midnight' : x === 12 ? 'noon' : `${x % 12} ${x < 12 ? 'AM' : 'PM'}`;
}
/** "6:30 PM". */
export function timeLabel(at: number): string {
  const d = new Date(at + IST);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Every start on the opening that begins on `day` (its India midnight), the night's past midnight included. */
export function steps(v: Venue, t: StationType, day: number): number[] {
  const out: number[] = [];
  for (let at = day + v.open[0] * HOUR; at < day + v.open[1] * HOUR; at += t.step * MIN) out.push(at);
  return out;
}

const covers = (c: Claim, at: number) => !c.released && c.start <= at && at < c.end;

/** How many of a type each kind of claim takes at `at`, and how many are left. */
export function taken(claims: readonly Claim[], t: StationType, at: number) {
  const n = { booking: 0, walkin: 0, block: 0 };
  for (const c of claims) if (c.type === t.id && covers(c, at)) n[c.kind] += c.count;
  return { ...n, free: Math.max(t.count - n.booking - n.walkin - n.block, 0) };
}

/** A booking the counter waits for: in Next up, the no-show banner, Check in and Release. Not one still being paid for. */
export const atDoor = (c: Claim) => c.kind === 'booking' && !c.held;
/** An online hold still live, as Next up says it: "Paying, 7 min left" ("Holding" on a free one); null once it's lapsed. */
export function heldLine(c: Claim, now: number): string | null {
  if (c.kind !== 'booking' || !c.held || !c.holdEnds || c.holdEnds <= now) return null;
  return `${c.paying ? 'Paying' : 'Holding'}, ${Math.ceil((c.holdEnds - now) / MIN)} min left`;
}

export function door(c: Claim, now: number): Door {
  if (c.released) return 'released';
  if (c.checkedIn !== undefined) return now < c.end ? 'here' : 'ended';
  if (now >= c.end) return 'missed';
  if (now < c.start - EARLY) return 'soon';
  if (now < c.start) return 'open';
  return now < c.start + NO_SHOW ? 'late' : 'noShow';
}

const SOON = 2 * HOUR; // Next up looks this far ahead

/**
 * Next up: bookings due from `from` (now, or the opening) in the next two hours, soonest first; one still being paid
 * for, whenever it starts; part of a group in (the rest are still due); and any in `kept` (checked in or released here,
 * so the row stays to say so).
 */
export function nextUp(claims: readonly Claim[], now: number, from: number, kept: ReadonlySet<string>): Claim[] {
  return claims
    .filter((c) => {
      if (heldLine(c, now) !== null) return true;
      if (!atDoor(c)) return false;
      const d = door(c, now);
      return kept.has(c.id) || (['soon', 'open', 'late', 'noShow'].includes(d) && c.start <= from + SOON) || (d === 'here' && (c.in ?? 0) < c.count);
    })
    .sort((a, b) => a.start - b.start);
}

/** "7:15", a time whose AM or PM the line around it already says. */
const short = (at: number) => timeLabel(at).slice(0, -3);

/**
 * A Next up row's standing: its line ("25 min late", "2 of 4 in", "Check-in from 7:15"), its dot (in: Lilac, soon: a
 * Lilac ring, late: amber) and whether it shows Check in (before or after the start, until the whole group is in).
 */
export function due(c: Claim, now: number): { line: string; dot: 'in' | 'soon' | 'late'; check: boolean } {
  const held = heldLine(c, now);
  if (held) return { line: held, dot: 'soon', check: false };
  const d = door(c, now);
  const late = `${Math.round((now - c.start) / MIN)} min late`;
  switch (d) {
    case 'soon':
      return { line: `Check-in from ${short(c.start - EARLY)}`, dot: 'soon', check: false };
    case 'open':
      return { line: 'Check-in open', dot: 'soon', check: true };
    case 'late':
    case 'noShow':
      return { line: late, dot: 'late', check: true };
    case 'here':
      return { line: (c.in ?? 0) < c.count ? `${c.in ?? 0} of ${c.count} in` : 'Here', dot: 'in', check: (c.in ?? 0) < c.count };
    case 'ended':
      return { line: 'Played', dot: 'in', check: false };
    case 'missed':
      return { line: 'Never came', dot: 'late', check: false };
    case 'released':
      return { line: 'Released', dot: 'late', check: false };
  }
}

/** The no-show nudge's booking: the first due in that nobody came for 15 minutes in, while it's open and not waited on. */
export const noShow = (v: Venue, claims: readonly Claim[], now: number, open: boolean, waited: ReadonlySet<string>) =>
  open ? claims.find((c) => atDoor(c) && door(c, now) === 'noShow' && !waited.has(c.id) && v.types.some((t) => t.id === c.type)) : undefined;

/** A new venue's first day, or any day with nothing on it yet: no booking, walk-in or block. No nudge, no bars. */
export const nothingBooked = (claims: readonly Claim[]) => claims.length === 0;

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/**
 * Today's numbers, each a value with its label after it: free now per kind ("9", "PCs free now · of 12"; a kind
 * sharing its unit with another goes by its name), then the hours ("2 AM", "Open till · Wed 9 Dec"). While it's shut,
 * each kind's count alone ("12", "PCs").
 */
export function numbers(v: Venue, claims: readonly Claim[], h: { opens: number; closes: number; state: 'before' | 'open' | 'after' }, now: number) {
  const open = h.state === 'open';
  const kinds = v.types.map((t) => {
    const word = v.types.some((x) => x !== t && x.unit[0] === t.unit[0]) ? t.name : cap(t.count === 1 ? t.unit[0] : t.unit[1]);
    return open ? { value: String(taken(claims, t, now).free), label: `${word} free now · of ${t.count}` } : { value: String(t.count), label: word };
  });
  const on = (at: number) => (indiaMidnight(at) === indiaMidnight(now) ? 'Today' : dayLabel(at));
  const until =
    h.opens === h.closes
      ? { value: 'Closed', label: 'Today' }
      : h.state === 'before'
        ? { value: timeLabel(h.opens).replace(':00', ''), label: `Opens · ${on(h.opens)}` }
        : { value: timeLabel(h.closes).replace(':00', ''), label: `${open ? 'Open till' : 'Closed at'} · ${on(h.closes - 1)}` }; // a midnight close is today's
  return [...kinds, until];
}

/** The step a walk-in starts at: the one `now` is in, floored in India time. */
export const walkInStart = (t: StationType, now: number) => {
  const s = t.step * MIN;
  return Math.floor((now + IST) / s) * s - IST;
};

/**
 * A walk-in of `count` for `hours` from the current step, or why not. Bookings already in beat it, so it's refused
 * with the line the counter shows: "Only 1 free until 7:00 PM" when too few are free now, "2 free only until 7:00 PM"
 * when they are but a booking takes them before the end (the desk can offer the shorter time). None while it's shut.
 */
const hoursOf = hours;
export function walkIn(
  claims: readonly Claim[],
  v: Venue,
  t: StationType,
  now: number,
  hours: number,
  count: number,
): { ok: true; claim: Claim } | { ok: false; line: string } {
  const { opens, closes: close, state } = hoursOf(v, now);
  if (state === 'before') return { ok: false, line: `Opens at ${timeLabel(opens)}` };
  if (state === 'after') return { ok: false, line: 'Closed for the day' };
  const start = walkInStart(t, now);
  const end = Math.min(start + hours * HOUR, close);
  const n = (at: number) => taken(claims, t, at).free;
  // The step it starts in is checked from now, so a station freed early this step is free for it.
  for (let at = start; at < end; at += t.step * MIN) {
    if (n(Math.max(at, now)) >= count) continue;
    if (at > start) return { ok: false, line: `${count} free only until ${timeLabel(at)}` };
    let back = at;
    while (back < close && n(back) < count) back += t.step * MIN;
    const few = n(now) === 0 ? 'None free' : `Only ${n(now)} free`;
    return { ok: false, line: back < close ? `${few} until ${timeLabel(back)}` : `${few} till closing` };
  }
  // From the step's start, unless something there ended only now (freed early): then from now, so the bar never
  // counts two groups on one station.
  const from = n(start) >= count ? start : now;
  return { ok: true, claim: { id: `w${from}-${t.id}-${claims.length}`, type: t.id, kind: 'walkin', count, start: from, end } };
}

/** Free one walk-in early (Play's −): the latest on `at` ends then; one of several splits off and ends. */
export function freeOne(claims: readonly Claim[], type: string, at: number): Claim[] {
  const w = claims.filter((c) => c.kind === 'walkin' && c.type === type && covers(c, at)).sort((a, b) => b.start - a.start)[0];
  if (!w) return [...claims];
  const rest = claims.filter((c) => c !== w);
  return w.count > 1 ? [...rest, { ...w, count: w.count - 1 }, { ...w, id: `${w.id}f${at}`, count: 1, end: at }] : [...rest, { ...w, end: at }];
}

/** What the scanner says, in the order it checks: the Event day doc's slot results. */
export type Scan =
  | { kind: 'unknown' } // Not an Orbit ticket
  | { kind: 'elsewhere' } // Not for this venue
  | { kind: 'refunded' }
  | { kind: 'released'; at: number } // Released as a no-show at 6:45 PM
  | { kind: 'ended' }
  | { kind: 'early'; starts: number } // Too early · starts 6:30 PM
  | { kind: 'already'; first: number; by?: string } // All 3 in · first at 6:12 PM by Ravi
  | { kind: 'ask'; left: number } // several, so the desk taps how many are here
  | { kind: 'in'; n: number }; // in on the scan

/** A scanned ticket: the booking found by its QR or code, and whether it's this venue's. */
export function scan(found: { claim: Claim; ours: boolean } | undefined, v: Venue, now: number): Scan {
  const c = found?.claim;
  if (!c || c.kind !== 'booking') return { kind: 'unknown' };
  const t = v.types.find((x) => x.id === c.type);
  if (!found.ours || !t) return { kind: 'elsewhere' };
  if (c.refunded) return { kind: 'refunded' };
  if (c.released !== undefined) return { kind: 'released', at: c.released };
  if (now >= c.end) return { kind: 'ended' };
  if (now < c.start - EARLY) return { kind: 'early', starts: c.start };
  const left = c.count - (c.in ?? 0);
  if (left <= 0) return { kind: 'already', first: c.checkedIn ?? c.start, by: c.by };
  return t.whole || c.count === 1 ? { kind: 'in', n: left } : { kind: 'ask', left };
}

/**
 * Have `total` of a booking in, never fewer than are in already nor more than it holds: so a tap that lands twice
 * still lets in only who was counted. The first time and who did it stay as they were.
 */
export const admitTo = (c: Claim, total: number, now: number, by: string): Claim => ({
  ...c,
  in: Math.min(Math.max(c.in ?? 0, total), c.count),
  checkedIn: c.checkedIn ?? now,
  by: c.by ?? by,
});
/** Let `n` more in. */
export const admit = (c: Claim, n: number, now: number, by: string): Claim => admitTo(c, (c.in ?? 0) + n, now, by);

/**
 * Whether the camera's sight of `text` at `at` is the same ticket seen within `ms` (2.5 seconds, Event day doc), so the
 * scanner ignores it. Each code keeps its own time, so two tickets held up together don't take turns; one still in view
 * stays ignored until it has been away that long.
 */
export function seenRecently(seen: Map<string, number>, text: string, at: number, ms = 2500): boolean {
  const last = seen.get(text);
  seen.set(text, at);
  for (const [k, t] of seen) if (at - t > ms) seen.delete(k);
  return last !== undefined && at - last < ms;
}

/** The booking whose 8-character code a scanned QR or typed code holds: spaces, dashes and case don't matter. */
export function byCode(claims: readonly Claim[], text: string): Claim | undefined {
  const code = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length < 8 ? undefined : claims.find((c) => c.kind === 'booking' && !!c.code && code.includes(c.code));
}

// Changing a venue's setup (Play, Setting up a venue): "Fewer stations, shorter hours or a closed day can't strand a
// booking. The change is refused and names the bookings in the way, which the host cancels and refunds first."
// A hold that lapsed doesn't count (the API ignores it).
const live = (c: Claim, now: number) =>
  c.kind === 'booking' && !c.released && !c.refunded && c.end > now && !(c.held && c.holdEnds !== undefined && c.holdEnds <= now);

/** The bookings that wouldn't fit if `t` had only `count`: every one on a moment that needs more than that. */
export function stranded(claims: readonly Claim[], t: StationType, count: number, now: number): Claim[] {
  const mine = claims.filter((c) => c.type === t.id && live(c, now));
  const out = new Set<Claim>();
  for (const at of new Set([now, ...mine.map((c) => Math.max(c.start, now))])) {
    const on = mine.filter((c) => c.start <= at && at < c.end);
    if (on.reduce((n, c) => n + c.count, 0) > count) on.forEach((c) => out.add(c));
  }
  return [...out].sort((a, b) => a.start - b.start);
}

/**
 * The bookings on the opening of `day` that new hours `open` (or none: closed) would leave outside.
 * ponytail: it reads up to 6 AM the next morning, which is right while `claims` holds one opening; bound it by that
 * opening's own close once the slots API sends more days.
 */
export function outside(claims: readonly Claim[], day: number, open: [number, number] | null, now: number): Claim[] {
  const from = open ? day + open[0] * HOUR : Infinity;
  const to = open ? day + open[1] * HOUR : -Infinity;
  return claims.filter((c) => live(c, now) && c.start >= day && c.start < day + DAY + 6 * HOUR && (c.start < from || c.end > to)).sort((a, b) => a.start - b.start);
}
