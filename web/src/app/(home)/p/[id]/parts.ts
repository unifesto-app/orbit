import type { EventCard, PersonLink } from "@orbit/contract";

// The pure parts of a person's page, so person.test.ts runs them on Node.

/** Their events as of `now`: on until they end (the API's own rule), then past. The API's order is kept. */
export function split(events: EventCard[], now: number): { upcoming: EventCard[]; past: EventCard[] } {
  return { upcoming: events.filter((e) => Date.parse(e.endsAt) > now), past: events.filter((e) => Date.parse(e.endsAt) <= now) };
}

/** Only https links reach an href (the contract allows no other; this holds if the API ever sent one). */
export const httpsOnly = (links: PersonLink[]) => links.filter((l) => /^https:\/\//i.test(l.url));
