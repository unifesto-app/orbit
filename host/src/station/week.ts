// Play Partner's Week (PLAY15, Take 21): which seven days and which one is open, a day's bookings and blocks, and the words
// on a block and in its sheet. The lanes and standings are the contract's (contract/src/week.ts), the Console's too. Pure,
// so week.test.ts runs it on Node.
import { addDays, claimWords, column, type CounterStation, type Look, mondayOf, type SlotClaim, spanOf, spanWords, stateOf, units, type WeekDay, what } from '@orbit/contract';

import { first } from './words.ts';

export const HOUR_PX = 56; // an hour's height
export const MOST = 1.3; // how far a block's words grow with the phone's text size: one line still fits half an hour
export type Live = ReadonlyMap<string, CounterStation>;

/** A day of the address as an instant: its midnight in India. */
export const midnight = (key: string) => `${key}T00:00:00+05:30`;

/** The week from `start`, and its open day: the one tapped, else today, else its Monday. */
export function sevenDays(start: string, today: string, picked: string | null) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return { days, on: picked && days.includes(picked) ? picked : days.includes(today) ? today : start };
}

/** The Monday `n` weeks on; null for the week the venue is in now, which the API works out itself. */
export function turn(start: string, n: number, today: string): string | null {
  const to = addDays(start, n * 7);
  return to === mondayOf(today) ? null : to;
}

export type Drawn = { claims: SlotClaim[]; top: number; height: number; lane: number; lanes: number };
/**
 * A day's heading and its grid: "8 bookings" (the ones that stand: paid, checked in or a live hold), and its own opening's
 * hours with what's on them, soonest first, several `claims` in one being "3 more". No grid when shut or with nothing on
 * it. A hold that ran out since the fetch is gone, as the API would leave it out.
 */
export function dayOf(d: WeekDay, live: Live, now: number) {
  const claims = d.claims.filter((c) => live.has(c.stationId) && c.status !== 'refunded' && (c.status !== 'held' || stateOf(c, now) !== null));
  const n = claims.filter((c) => c.kind === 'booking' && c.status !== 'released').length;
  const head = `${n || 'No'} booking${n === 1 ? '' : 's'}`;
  const span = claims.length ? spanOf([d]) : null;
  if (!span) return { claims, head, grid: null };
  const { blocks, more } = column({ ...d, claims }, live, span[0]);
  const drawn: Drawn[] = [...blocks.map(({ claim, ...b }) => ({ ...b, claims: [claim] })), ...more.map(({ n: _, ...m }) => ({ ...m, lane: m.lanes - 1 }))];
  return { claims, head, grid: { first: span[0], last: span[1], drawn: drawn.sort((a, b) => a.top - b.top || a.lane - b.lane) } };
}

/** A claim's words: who, what ("2 PCs", "6 PCs blocked"), when, its flag on a block and where it stands in the sheet ('' for nothing to say). */
export function wordsOf(c: SlotClaim, s: CounterStation, now: number): { look: Look; who: string; what: string; when: string; flag: string; stands: string } {
  const w = claimWords(c, s, now);
  const flagged = w.look === 'held' || w.look === 'released' || w.look === 'event';
  const said = c.kind === 'booking' ? w.flag : w.look === 'event' || c.status === 'freed' || c.status === 'ended';
  return {
    look: w.look,
    who: w.who,
    what: w.look === 'block' ? `${units(s, c.count)} blocked` : what(s, c.count),
    when: spanWords(c.start, c.end),
    flag: flagged ? w.flag : '',
    stands: said ? w.state.word : '',
  };
}

/** Under "3 more": first names for bookings, saying which are released or still paying; a block's or a walk-in's whole word. */
export const namesOf = (claims: readonly SlotClaim[], live: Live, now: number) =>
  claims
    .map((c) => {
      const w = claimWords(c, live.get(c.stationId)!, now);
      return c.kind !== 'booking' ? w.who : w.look === 'booking' ? first(w.who) : `${first(w.who)} (${w.flag.toLowerCase()})`;
    })
    .join(', ');
/** From the first of them to start to the last to end. */
export const spanOver = (claims: readonly SlotClaim[]) =>
  spanWords(claims.reduce((a, c) => (Date.parse(c.start) < Date.parse(a) ? c.start : a), claims[0]!.start), claims.reduce((a, c) => (Date.parse(c.end) > Date.parse(a) ? c.end : a), claims[0]!.end));

/** The 16pt lines a block has room for under its name, at most two, at the phone's text size; none means one line in all. */
export function linesUnder(hours: number, fontScale: number) {
  const scale = Math.min(fontScale, MOST);
  const room = hours * HOUR_PX - 3 - 2 - 12; // the gap to the next, its edge and its padding
  return Math.max(0, Math.min(2, Math.floor((room - 18 * scale) / (16 * scale))));
}
