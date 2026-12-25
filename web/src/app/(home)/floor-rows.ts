import { type EventCard, SEARCH_EVENTS } from "@orbit/contract";

// The floor of posters that ends Home (floor.tsx; UI pattern 18). Pure, so floor.test.ts runs it on Node.

export const ROWS = 5;
export const ACROSS = 9;
const FEWEST = 6; // fewer pictures than this and the same one lies beside itself

/** How many are on: "50+" at the most /public/search gives, as the week may hold more than were read. */
export const howMany = (n: number) => (n >= SEARCH_EVENTS ? `${SEARCH_EVENTS}+` : String(n));

/** The rows of posters: this week's events that have a picture, laid over and over, each row three on from the last so no
 * picture touches itself. None with too few pictures. */
export function floorRows<E extends Pick<EventCard, "id" | "wide" | "poster">>(events: readonly E[]): E[][] {
  const seen = new Map(events.filter((e) => e.wide || e.poster).map((e) => [e.id, e]));
  const all = [...seen.values()];
  if (all.length < FEWEST) return [];
  return Array.from({ length: ROWS }, (_, r) => Array.from({ length: ACROSS }, (_, c) => all[(r * 3 + c) % all.length]!));
}
