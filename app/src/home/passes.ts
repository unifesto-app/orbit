// Home's stack of passes (APP54 S14): what's in it and in what order, and how tall a pass is. Soonest first: what's left of
// tonight, then tomorrow, and on to the days after while it's short. Pure, so passes.test.ts runs it on Node.
import { nightOf } from './words.ts';

/** An evening with more than this many has the first few as passes, and then one pass that lists the next of the rest. */
const FULL = 7;
const SHOWN = 6;
/** The stack goes on past tomorrow until it has this many. */
const LEAST = 3;

export type Timed = { id: string; startsAt: string; endsAt?: string };
export type Item<E> = { kind: 'event'; event: E } | { kind: 'more'; day: number; rest: E[] };

const startOf = (e: Timed) => Date.parse(e.startsAt);
/** Still to come or on now: until it ends, or its start when nothing says. */
export const toCome = (e: Timed, now: number) => (e.endsAt ? Date.parse(e.endsAt) > now : startOf(e) >= now);

/** The passes, in order. */
export function stackOf<E extends Timed>(events: readonly E[], now: number): Item<E>[] {
  const today = nightOf(now);
  const days = new Map<number, E[]>();
  for (const e of events.filter((x) => toCome(x, now)).sort((a, b) => startOf(a) - startOf(b))) {
    const day = Math.max(today, nightOf(startOf(e))); // one that began days ago and is still on is today's
    days.set(day, [...(days.get(day) ?? []), e]);
  }
  const out: Item<E>[] = [];
  for (const [day, all] of days) {
    if (day > today + 1 && out.length >= LEAST) break;
    const shown = all.length > FULL ? all.slice(0, SHOWN) : all;
    out.push(...shown.map((event) => ({ kind: 'event' as const, event })));
    if (shown.length < all.length) out.push({ kind: 'more', day, rest: all.slice(SHOWN) });
  }
  return out;
}

// As the drawings have it: from the pass to the next section's title, which is half seen under it, and from there to the
// bar or the tickets at the foot. Where that leaves too short a pass, the title waits below.
const TITLE = 40 + 36;
const LOW = { bar: 24, pocket: 19 };
const ALONE = { bar: 24, pocket: 40 };
const TALLEST = 642;
const SHORTEST = 360;

/** A pass's height. `top`: where it starts. `foot`: where the bar starts, or the tickets when there's a `pocket` of them.
 * `grown`: how large the words are (sizes.ts's grownBy). `beside`: the next section is at its side and not under it. */
export function passHeight({ top, foot, pocket, grown, beside }: { top: number; foot: number; pocket: boolean; grown: number; beside: boolean }): number {
  const at = pocket ? 'pocket' : 'bar';
  const peeking = foot - LOW[at] - TITLE - top;
  const alone = foot - (beside ? 40 : ALONE[at]) - top;
  const height = !beside && peeking >= 440 + 160 * grown ? peeking : alone;
  return Math.round(Math.min(TALLEST, Math.max(SHORTEST, height)));
}

/** How a pass `i` places behind the front one stands: up by 10 and in by 10 each, and no more than two are seen. */
export const behind = (i: number, width: number) => ({ up: -10 * Math.min(i, 2), scale: (width - 20 * Math.min(i, 2)) / width, seen: i <= 2 ? 1 : 0 });
