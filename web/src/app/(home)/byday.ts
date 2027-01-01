import { type EventCard, span } from "@orbit/contract";

const DAY = 86_400_000;

export type Day = { at: string; events: EventCard[] };

/** What's on this week (plan F48 W4): 7 India days from today, each event on its India start day, or on today if it began
 * earlier and still runs; the soonest `cap` a day (3 on today's
 * Home; the new Home takes them all, to count them). `at` is the day's India midnight. Pure, so byday.test.ts runs it on Node. */
export function byDay(events: readonly EventCard[], now: number, cap = 3): Day[] {
  const today = span("today", now)[1] - DAY; // India's midnight today
  const days: Day[] = Array.from({ length: 7 }, (_, i) => ({ at: new Date(today + i * DAY).toISOString(), events: [] }));
  for (const e of [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const i = Math.floor((Date.parse(e.startsAt) - today) / DAY);
    const day = i < 0 ? (Date.parse(e.endsAt) > now ? days[0] : undefined) : days[i];
    if (day && day.events.length < cap) day.events.push(e);
  }
  return days;
}
