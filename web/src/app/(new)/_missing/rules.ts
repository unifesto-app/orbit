import type { EventCard } from "@orbit/contract";
import { daysUnder21, type WeekDay } from "../_home/rules.ts";

/** What's on when a page isn't: the soonest three of tonight, else of tomorrow, else of the next day with anything. Never
 * more than there is, and null when there's nothing all week. `near`: today, tonight or tomorrow, the words in Resolution.
 * Nothing that's 21+: an address with no page can't ask who's looking (who.tsx's ask is answered 404 too), so it can't
 * know who mustn't see one. */
export type Next = { label: string; near: boolean; events: EventCard[] };
export function nextOn(week: readonly WeekDay[]): Next | null {
  const days = daysUnder21(week);
  const i = days.findIndex((d) => d.events.length);
  return i < 0 ? null : { label: days[i]!.long, near: i < 2, events: days[i]!.events.slice(0, 3) };
}
