// The morning after (APP54 S18): which event Home asks about, and for how long. Only one they were let in at that's over
// (src/tickets.ts thanksOf), the newest, and once: till they answer, or till the day it was first shown is done. Pure, so
// after.test.ts runs it on Node; thanked.ts keeps what was shown.
import type { EventCard } from '@orbit/contract';

import { nightOf } from './words.ts';

/** What this phone has shown this account: by event, the day it was first shown, and whether it was answered. */
export type Thanked = Record<string, { day: number; done?: true }>;

/** The event to ask about, or none. `loved`: said already, somewhere else. `here`: said on Home since the app opened, so the
 * answer stays up to be added to or taken back. */
export function afterOf(went: readonly EventCard[], seen: Thanked, loved: readonly string[], here: readonly string[], now: number): EventCard | undefined {
  return went.find((e) => {
    if (here.includes(e.id)) return true;
    const s = seen[e.id];
    return !s?.done && !loved.includes(e.id) && (!s || s.day === nightOf(now));
  });
}

/** Kept to the newest few: an event is only asked about for a week. */
export const keep = (seen: Thanked, id: string, now: number, done: boolean): Thanked =>
  Object.fromEntries([...Object.entries(seen).filter(([k]) => k !== id), [id, { day: seen[id]?.day ?? nightOf(now), ...((done || seen[id]?.done) && { done: true as const }) }]].slice(-20));
