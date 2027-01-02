import type { EventCard } from "@orbit/contract";
import { daysUnder21, type WeekDay } from "../_home/rules.ts";

/** What's on when a page isn't: the soonest three of tonight, else of tomorrow, else of the next day with anything. Never
 * more than there is, and null when there's nothing all week. `near`: today, tonight or tomorrow, the words in Resolution. */
export type Next = { label: string; near: boolean; events: EventCard[] };
export function nextOn(days: readonly WeekDay[]): Next | null {
  const i = days.findIndex((d) => d.events.length);
  return i < 0 ? null : { label: days[i]!.long, near: i < 2, events: days[i]!.events.slice(0, 3) };
}

/** The same for someone under 21, when it differs: their three, or their day, may be others. */
export function nextUnder21(days: readonly WeekDay[]): Next | null | "same" {
  const all = nextOn(days);
  const young = nextOn(daysUnder21(days));
  const same = all?.label === young?.label && all?.events.map((e) => e.id).join() === young?.events.map((e) => e.id).join();
  return same ? "same" : young;
}
