// Which Live Activity is up and which were swiped away, worked out for liveActivity.ts; pure, for node:test.
const DAY = 86_400_000;
const LASTS = 8 * 3_600_000; // iOS ends one itself by then

/** What one is for: the link its tap opens, fixed when it starts, and the booking under it ('' for a door). */
export type For = { link: string; key: string };
/** The one the app has up, by iOS's id, with when it started, and the ones swiped away, by `nameOf`, with when that was seen. */
export type LiveKept = { up?: For & { id: string; at: number }; gone: Record<string, number> };
export const nameOf = (x: For) => `${x.link}|${x.key}`;

/**
 * What to do with the ones `running` for `to` to be up, or none: `end` these, then `update` that one, which may move on to
 * the next booking at its venue, or `start` anew. `keep` is true before any start, so one that throws leaves nothing
 * behind. Ours that iOS has no more was swiped away, and stays away for a day; one ended here isn't, nor one that ran its
 * 8 hours. `over`: what it was for is over, so the API may have ended it, and one gone isn't taken for a swipe.
 */
export function liveNext(kept: LiveKept, running: readonly string[], to: For | null, now: number, over = false): { end: string[]; update?: string; start?: true; keep: LiveKept } {
  const { up } = kept;
  const gone = Object.fromEntries(Object.entries(kept.gone).filter(([, t]) => now - t < DAY));
  const swiped = !!up && !running.includes(up.id);
  if (swiped && !over && now - up.at < LASTS) gone[nameOf(up)] = now;
  const update = to && up && !swiped && up.link === to.link ? up.id : undefined;
  return {
    end: running.filter((id) => id !== update),
    keep: { ...(update && { up: { id: update, at: up!.at, link: to!.link, key: to!.key } }), gone },
    ...(update ? { update } : to && !(nameOf(to) in gone) && { start: true as const }),
  };
}

const SETTLED = 5000; // the API looks for something newer to push every 5 seconds
/** Whether an answer read `at` may be drawn over the card that's up, whose last from this phone was read at `drawn`. iOS
 * won't say what the card shows, so one that has lain about may be older than a push that came since. */
export const newEnough = (at: number, drawn: number, now: number) => at >= drawn && now - at <= SETTLED;

/** Whether a pick of a host or venue takes the app off what's up: not the first pick of the one it was on all along, nor
 * one of the very host or venue it's about. `was` and `now`: the one the app is on. */
export const movesOff = (about: { host: string } | undefined, was: string, now: string) => was !== now && about?.host !== now;
