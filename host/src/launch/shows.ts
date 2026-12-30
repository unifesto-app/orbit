// The shows a host is on, other hosts' events with it as an act (EVENT25; docs/context/event25-performers-plan.md, boards
// Shows, ShowsBoth, ShowsLeave, ShowsRepeat, ShowsStarted and ShowsCancelled, approved 30 Dec 2026), from GET
// /hosts/:id/shows. The section is on Events (app/(launch)/events.tsx), the sheet in showSheet.tsx.
import type { HostEvents, HostShow, HostShows } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { clock } from '@orbit/mobile/format';

import { ARM_WAIT } from './cancel.ts';
import { startsToday } from './day.ts';
import { dayLabel, istDate } from './money.ts';

const day = (s: HostShow, now: number) => (startsToday(s.startsAt, now) ? 'Today' : dayLabel(istDate(Date.parse(s.startsAt))));
const time = (s: HostShow) => clock(new Date(s.startsAt));

/** A row's line: "Sat 9 Jan · 9:00 PM · Punchline", "On now · Punchline", "Sat 16 Jan · Cancelled · Footlights". */
export function showLine(s: HostShow, now: number) {
  const on = s.status === 'published' && Date.parse(s.startsAt) <= now && now < Date.parse(s.endsAt);
  return `${on ? 'On now' : `${day(s, now)} · ${s.status === 'cancelled' ? 'Cancelled' : time(s)}`} · ${s.host.name}`;
}

/** Nothing of the host's own, not a draft. */
export const noEvents = (e: HostEvents) => !e.upcoming.length && !e.drafts.length && !e.past.length;

/** Events' shows from their load: those coming up and past, and whether they come first (nothing of the host's own).
 * `missing`: 404, an API without shows yet, so no section and no failure. */
export function showsOn(load: { status: number; data: HostShows | null }, events: HostEvents | null) {
  const missing = load.status === 404;
  const { upcoming = [], past = [] } = (!missing && load.data) || {};
  return { missing, upcoming, past, first: !!events && noEvents(events) && upcoming.length > 0 };
}

/** A show's sheet: its rows, its page, and what it offers: Leave, Ask Orbit once it has started, or nothing (cancelled, or
 * its own host can't change anything now). */
export function showSheet(s: HostShow, now: number) {
  const where = s.venue ? [s.venue, s.area].filter(Boolean).join(', ') : s.online ? 'Online' : (s.area ?? s.city);
  const rows: { label: string; value: string }[] = [
    { label: 'When', value: `${day(s, now)}, ${time(s)}` },
    ...(where ? [{ label: 'Where', value: where }] : []),
    { label: 'Host', value: s.host.name },
    ...(s.status === 'cancelled' ? [{ label: 'Status', value: 'Cancelled' }] : []),
  ];
  const offer = s.status === 'cancelled' ? null : Date.parse(s.startsAt) <= now ? ('started' as const) : s.canLeave ? ('leave' as const) : null;
  return { rows, page: s.slug && `https://heyorbit.in/event/${s.slug}`, offer };
}

/** What the show's host hears, said before the second tap. */
export const toldLine = (s: HostShow) => `${s.host.name} is told, and can’t add you again.`;

/** DELETE's path; `rest`: this date and the later ones. */
export const leavePath = (hostId: string, s: HostShow, rest: boolean) => `/hosts/${hostId}/shows/${s.eventId}${rest && s.later > 0 ? '?rest=1' : ''}`;

/** The open sheet's show as last read, else as it was opened (it's off the list, or the read failed). */
export const asRead = (list: readonly HostShow[], was: HostShow) => list.find((s) => s.eventId === was.eventId) ?? was;

/** Leave's two taps: which dates, and when the first was. Another pill starts again. */
export type Leaving = { rest: boolean; armedAt: number | null };
export const pickDates = (rest: boolean): Leaving => ({ rest, armedAt: null });
/** The first tap arms, for as long as the sheet is open; a second within ARM_WAIT is the rest of a double tap. */
export const tapLeave = (l: Leaving, now: number): { next: Leaving; fire: boolean } =>
  l.armedAt === null ? { next: { ...l, armedAt: now }, fire: false } : { next: l, fire: now - l.armedAt >= ARM_WAIT };

/** DELETE's answer. 404 is off already (its host took it off): left. 409, it started or was cancelled since: read the
 * list again. `say`: the refusal, in the API's words. */
export function leaveAnswer(r: Result<unknown>): { left: boolean; reread: boolean; say: string | null } {
  if (r.ok || r.status === 404) return { left: true, reread: true, say: null };
  return { left: false, reread: r.status === 409, say: r.error.message };
}
