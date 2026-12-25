// The one label an event can carry beside its status, on Home and Search rows (owner, 19 Nov 2026: "add promoted,
// people's choice, etc kind of things"). The first that holds:
//   Promoted: the host paid for reach (Boost; the plan has it after launch, here on mock). A paid slot always says so.
//   People’s choice: at least CHOICE people loved the host's events (Loved it counts people, never taps). Earned only,
//     never set by hand, and the number isn't shown.
//   New on Orbit: the host joined in the last NEW days.
// Only while the event can still be booked: never on a cancelled, ended, sold-out or closed one. Pure, so
// labels.test.ts runs it on Node.
import type { Status } from './status';

export type Label = 'Promoted' | 'People’s choice' | 'New on Orbit';

// ponytail: fixed numbers on mock love; People's choice moves to a share of the area's hosts once love is real.
const CHOICE = 100;
const NEW = 30 * 86_400_000;
const LIVE: readonly Status['kind'][] = ['open', 'justAnnounced', 'fillingFast', 'almostFull', 'opensSoon'];

export function eventLabel(
  e: { promoted?: boolean },
  host: { joined: string; lovedBy?: number },
  st: Status,
  now: number,
): Label | undefined {
  if (!LIVE.includes(st.kind)) return undefined;
  if (e.promoted) return 'Promoted';
  if ((host.lovedBy ?? 0) >= CHOICE) return 'People’s choice';
  if (isNewHost(host, now)) return 'New on Orbit';
  return undefined;
}

/** A host that joined in the last NEW days: New on Orbit on its events, and in Search's New on Orbit. */
export const isNewHost = (host: { joined: string }, now: number) => now - Date.parse(host.joined) < NEW;

/** A list with its first promoted event moved to the top, one per list; nothing added, the rest in order. */
export function promoteOne<E>(events: readonly E[], isPromoted: (e: E) => boolean): E[] {
  const i = events.findIndex(isPromoted);
  return i <= 0 ? [...events] : [events[i]!, ...events.slice(0, i), ...events.slice(i + 1)];
}

// A line's numbers apart from its words, for setting them in figures: odd indexes are the numbers ("3", "7:12 PM",
// "₹900", "Sat 21 Nov"), even ones the words between. "3 of 4 in · 7:12 PM" → ['', '3', ' of ', '4', ' in · ', '7:12 PM', ''].
// A date is one run, its weekday and month included (owner, 16 Dec 2026). A digit inside a word ("PS5", "7pm") stays a
// word. `count` sets only the first few: Search's line ends in what was typed.
const WEEKDAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
const MONTH = '(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)';
const DATE = `(?:${WEEKDAY},? )?\\d{1,2} ${MONTH}(?: \\d{4})?`;
const TIME = `${WEEKDAY} \\d{1,2}(?::\\d{2})? [AP]M`; // "Sat 10:30 AM", a round's
const NUMBER = '[₹+]?\\d(?:[\\d,:.]*\\d)?(?: [AP]M)?%?';
const RUN = new RegExp(`((?<![A-Za-z\\d])(?:${DATE}|${TIME}|${NUMBER})(?![A-Za-z\\d]))`);
export function figureRuns(text: string, count = Infinity): string[] {
  const runs = text.split(RUN);
  return runs.length <= 2 * count + 1 ? runs : [...runs.slice(0, 2 * count), runs.slice(2 * count).join('')];
}

// An API message as a title and the line under it: its first sentence, without its full stop, then the rest. "Can’t reach
// Orbit. Check your connection and try again." → ['Can’t reach Orbit', 'Check your connection and try again.'].
export function titleAndLine(message: string): [title: string, line?: string] {
  const m = /^(.+?)([.!?])\s+(\S.*)$/s.exec(message.trim());
  if (!m) return [message.trim().replace(/\.$/, '')];
  return [m[2] === '.' ? m[1]! : m[1]! + m[2], m[3]!];
}
