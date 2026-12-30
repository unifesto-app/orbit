// When an event's door is open, and the word over it on Events (take 1, approved 22 Nov 2026; direction C from the app's
// Console, 16 Nov). Ported from the Orbit app's Console, removed from the app on 19 Nov (git 58351ce^1:
// app/src/console/day.ts and app/src/modes.ts).
import type { EventRow } from '@orbit/contract';
import { clock, plural } from '@orbit/mobile/format';

import { dayLabel, istDate } from './money.ts';

const IST = 19_800_000; // +05:30, all year
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// A moment's day in India time, as a count of days: two moments on the same India day share it.
export const istDay = (t: number) => Math.floor((t + IST) / DAY);
const night = (t: number) => {
  const hour = new Date(t + IST).getUTCHours();
  return hour >= 17 || hour < 5;
};

// Check-in is open from 24 hours before the start until 3 hours after the end (Event day doc).
export const CHECK_IN_CLOSES_AFTER = 3 * HOUR;
export const checkInOpen = (startsAt: string, endsAt: string, now: number) =>
  now >= Date.parse(startsAt) - 24 * HOUR && now <= Date.parse(endsAt) + CHECK_IN_CLOSES_AFTER;

// Whether an event starts on today's India day: its card then shows the time alone, else its date too.
export const startsToday = (startsAt: string, now: number) => istDay(Date.parse(startsAt)) === istDay(now);

// "Today", "Tonight" or "Tomorrow" in India time. An open event starts today or tomorrow, or began on an earlier day
// and is still running; that one takes its word from now. Night is 5 PM to 5 AM, so a show still going at 12:30 AM is
// still tonight's.
export type DayWord = 'Today' | 'Tonight' | 'Tomorrow';

export function dayWord(startsAt: string, now: number): DayWord {
  const start = Date.parse(startsAt);
  if (istDay(start) > istDay(now)) return 'Tomorrow';
  return night(istDay(start) < istDay(now) ? now : start) ? 'Tonight' : 'Today';
}

// Events' sections: those whose check-in is open under their day word, the word whose first event starts soonest first
// (so a show still running sits above one not yet begun); then what's coming, soonest first; then what's past, newest
// first.
export function split<E extends { startsAt: string }>(events: readonly E[], endsAt: (e: E) => string, now: number) {
  const sorted = [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const open = sorted.filter((e) => checkInOpen(e.startsAt, endsAt(e), now));
  const next = sorted.filter((e) => !open.includes(e) && Date.parse(endsAt(e)) >= now);
  const past = sorted.filter((e) => !open.includes(e) && !next.includes(e)).reverse();
  const groups: { word: DayWord; events: E[] }[] = [];
  for (const e of open) {
    const word = dayWord(e.startsAt, now);
    const group = groups.find((g) => g.word === word);
    if (group) group.events.push(e);
    else groups.push({ word, events: [e] });
  }
  return { groups, next, past };
}

// Events in the new look (plan NB31, EVENT4; event-partner-canvas/Main.dc.html): its sections, row lines and Needs you.
type Listed = Pick<EventRow, 'id' | 'status' | 'sold' | 'capacity'> & { startsAt: string; endsAt: string | null };
const ends = (e: Listed) => e.endsAt ?? e.startsAt;
const date = (at: string) => dayLabel(istDate(Date.parse(at))); // "Sat 12 Dec"

// Tonight holds open events not cancelled, under their day word; a cancelled one whose door would be open stays in
// Coming up, soonest first. Past is newest first. Drafts are kept apart by the API.
export function sections<E extends Listed>(events: readonly E[], now: number) {
  const { groups, next, past } = split(events, ends, now);
  const tonight = groups.map((g) => ({ word: g.word, events: g.events.filter((e) => e.status !== 'cancelled') })).filter((g) => g.events.length);
  const cancelled = groups.flatMap((g) => g.events.filter((e) => e.status === 'cancelled'));
  return { tonight, coming: [...cancelled, ...next], past };
}

/** Tonight's "8:00 PM · Check-in open", with the date first unless it starts today. */
export const doorLine = (startsAt: string, now: number) => `${startsToday(startsAt, now) ? '' : `${date(startsAt)} · `}${clock(new Date(startsAt))} · Check-in open`;

/** Who's in of whom: the tickets sold, as the Door's own "20 of 33 in". */
export const doorOf = (e: Pick<EventRow, 'sold'>) => e.sold;

/** A Coming up row's line: "Sat 12 Dec · 86 of 120 sold", "… · 86 sold" with no limit, "… · Cancelled". */
export const soldLine = (e: Listed) =>
  `${date(e.startsAt)} · ${e.status === 'cancelled' ? 'Cancelled' : e.capacity === null ? `${e.sold} sold` : `${e.sold} of ${e.capacity} sold`}`;

/** A draft's line: "Sun 10 Jan · 7:00 PM", or "No date yet". */
export const draftLine = (startsAt: string | null) => (startsAt ? `${date(startsAt)} · ${clock(new Date(startsAt))}` : 'No date yet');

// GET /hosts/:id/events sends at most this many past events (PAST_SHOWN in api/src/events/routes.ts).
export const PAST_SHOWN = 50;

/** Past folded into one row: "6 events · last on Fri 4 Dec" (newest first in); "50+ events" when the API cut it. `what`:
 * "show" for the shows it was on (shows.ts), which the API cuts at the same number. */
export const pastLine = (past: readonly { startsAt: string }[], what = 'event') =>
  past.length
    ? `${past.length >= PAST_SHOWN ? `${PAST_SHOWN}+` : past.length} ${plural(past.length, what)} · last on ${date(past[0]!.startsAt)}`
    : '';

export type Ask = { key: 'payout' | 'invites'; n: number; what: string };

/** Needs you: a payout ready to ask for, and invites accepted that wait for this Admin, who sent them, to confirm. Only
 * what's there. */
// Refund requests join them in Events itself (EVENT11), from GET /hosts/:id/refund-requests.
// `held`: an Admin's ask to be the owner is open (EVENT27), so there's no payout to ask for.
export function asks(o: { readyPaise: number | null | undefined; held?: boolean; invites: readonly { accepted: boolean; addedBy: string }[]; me: string }): Ask[] {
  const invites = o.invites.filter((i) => i.accepted && i.addedBy === o.me).length;
  return [
    { key: 'payout' as const, n: !o.held && (o.readyPaise ?? 0) > 0 ? 1 : 0, what: 'payout ready' },
    { key: 'invites' as const, n: invites, what: plural(invites, 'invite') + ' waiting' },
  ].filter((a) => a.n > 0);
}

/** The charts show once anything sold or earned in the 30 days (a new host has none). */
export const anySales = (days: readonly { tickets: number; earningsPaise: number }[]) => days.some((d) => d.tickets > 0 || d.earningsPaise !== 0);
