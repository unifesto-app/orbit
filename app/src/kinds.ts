// What each kind of event or place shows beyond the usual page (owner, 19 Nov 2026: detail screens for Standup Comedy,
// Musical Jams, Hackathons, Meetups, Turf/Court/Ground, Gaming Café/Zone and Fests), keyed off the ten tiles'
// categories (comedy, jams, meetups, hackathons, fests, workshops, gaming, sports, run-clubs, events; Workshops and Run
// clubs added 26 Nov 2026, with no sections of their own yet). From the flow docs:
// - Comedy and Jams: "with [act]" under "by host", the acts being Performer hosts (Discover 23; Performer).
// - Hackathons: tracks and briefs, prizes, rounds with times, criteria with weights and the number of teams, never their
//   names (Running hackathons 4, 5).
// - Meetups: one line about the inRoom (inRoom 15); Join is on the ticket after check-in.
// - Fests: one-click booking for the group (Booking 13); events inside a fest are Later (Discover 14, 27).
// - Turfs, courts and gaming cafés: a Venue host with stations, prices and hours, booked by the hour (Play 7, 8, 19).
// Outside the docs, and the owner's to change: comedy's runtime and seating, a jam's style and what to bring,
// and a fest's type.
// The host fills them in on the event; these are the rules for drawing them.
import { type EventDetails, type EventLanguage, formatPrice, languagesLine } from '@orbit/contract';

import { indiaDay, indiaWhen } from './status.ts';

/** "with" and up to three names, the rest as "+N": the names to link, and the count left over. */
export function withActs<T>(list: readonly T[], shown = 3): { names: T[]; more: number } {
  return { names: list.slice(0, shown), more: Math.max(list.length - shown, 0) };
}

/** What's spoken or sung, on any event: "Telugu and English", "No words", or what an older app typed for comedy; '' for none. */
export const languageOf = (e: { languages?: readonly EventLanguage[]; details?: EventDetails }) => languagesLine(e.languages) || (e.details?.language ?? '');

/** How long it runs, from an event's start and end, to the half hour: "About 2 hours", "About 45 minutes". */
export function runtime(startsAt: string, endsAt: string): string {
  const mins = Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000);
  if (mins < 60) return `About ${mins} minutes`;
  const h = Math.round(mins / 30) / 2;
  return `About ${h} hour${h === 1 ? '' : 's'}`;
}

/** A fest's days in India time: "One day, 10:00 AM to 11:00 PM", or "3 days, Fri 27 Nov to Sun 29 Nov". */
export function festDays(startsAt: string, endsAt: string): string {
  const [from, to] = [indiaDay(startsAt), indiaDay(endsAt)];
  if (from === to) return `One day, ${indiaWhen(startsAt).split(' · ')[1]} to ${indiaWhen(endsAt).split(' · ')[1]}`;
  const day = (at: string) => Math.floor((Date.parse(at) + 330 * 60_000) / 86_400_000); // India's calendar day
  const days = day(endsAt) - day(startsAt) + 1;
  return `${days} days, ${from} to ${to}`;
}

/** A hackathon's details as its page draws them: empty lists for what's not filled in. */
export const hackathonOf = (d: EventDetails, teams: number | null) => ({
  ...((d.teamMin ?? d.teamMax) !== undefined && { team: [d.teamMin ?? 1, d.teamMax ?? 10] as [number, number] }),
  teams,
  tracks: d.tracks ?? [],
  prizes: d.prizes ?? [],
  rounds: d.rounds ?? [],
  criteria: d.criteria ?? [],
});

/** A place to play (Play): a pitch, a court or a gaming café. */
export type Venue = { kind: 'turf' | 'court' | 'gaming' };

/** An hour's price as the venue page writes it: "₹162/hr". */
export const perHour = (paise: number) => (paise ? `${formatPrice(paise)}/hr` : formatPrice(0));

/**
 * How a booking starts (Play 7, 19): a pitch or court is booked whole by one person for the group, on the hour; a
 * gaming station starts every 30 minutes, solo or co-op.
 */
export const startsLine = (v: Venue) =>
  v.kind === 'gaming' ? 'Starts every 30 minutes, for as many whole hours as you like' : 'Booked whole for your group, starting on the hour';
