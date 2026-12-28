import { bookAction, eventStatus, MAX_PER_BOOKING, type MyTickets, type PublicEvent, statusEvent, type TeamSize } from "@orbit/contract";
import { day, timeUp } from "../../../../format.ts";
import type { Tier } from "./book";

/** What Book needs from the public event, on load (page.tsx) and when an order ends with nothing booked (actions.ts
 * `fresh`, W30): its status, whether anything can be booked (not a waitlist: none on the web yet), and the ticket types.
 * When nothing can be, every type is off and says why ("Sold out", "Closed", "Not open yet"). `held` (W31): the types the
 * person already holds, by id, with their ticket's link (heldOf); each reads "Already yours" and is off. */
export function bookOf(e: PublicEvent, at: number, held: Record<string, string> = {}) {
  const status = eventStatus(statusEvent(e), at);
  const { can, label } = bookAction(status, e.tiers.every((t) => t.pricePaise === 0));
  const open = can && status.kind !== "waitlist" && e.tiers.length > 0;
  return { status, open, tiers: e.tiers.map((t) => tierOf(t, at, open ? undefined : label, held[t.id], !!e.minAge)) };
}

/** The types of this event the person holds (W31), by id, with each ticket's link: a confirmed booking, as the API's
 * "booked" rule counts them (bookings.ts). A cancelled or refunded one has no link and doesn't count; a past event isn't
 * on Book. */
export const heldOf = (mine: MyTickets, eventId: string): Record<string, string> =>
  Object.fromEntries((mine.upcoming ?? []).filter((t) => t.event?.id === eventId && t.status === "confirmed" && t.link && t.ticketType?.id).map((t) => [t.ticketType.id, t.link!]));

/** "Team of 2 to 4", "Team of 3" (APP23). */
export const teamLine = (s: TeamSize) => `Team of ${s.min === s.max ? s.min : `${s.min} to ${s.max}`}`;

// A ticket type as Book draws it: a hackathon team's size (APP23; `min` is then its smallest, at 18+ and 21+ too), its note, and few left or why it can't be picked (`shut`: why nothing can be); at
// most what the API allows, one on an 18+ or 21+ event (`aged`). `link`: theirs already.
function tierOf(t: PublicEvent["tiers"][number], at: number, shut?: string, link?: string, aged = false): Tier {
  const opens = t.salesStartAt && Date.parse(t.salesStartAt) > at ? t.salesStartAt : null;
  const why = link
    ? "Already yours"
    : t.left !== null && t.left <= 0
      ? "Sold out"
      : opens
        ? `Opens ${day(opens)}`
        : t.salesEndAt && Date.parse(t.salesEndAt) <= at
          ? "Closed"
          : (shut ?? null);
  const few = !why && t.left !== null && t.left <= 10 ? `${t.left} left` : null;
  return {
    id: t.id,
    name: t.name,
    line: [t.team && teamLine(t.team), t.note, why ?? few].filter(Boolean).join(" · "),
    at: opens && why?.startsWith("Opens") ? timeUp(opens) : undefined,
    pricePaise: t.pricePaise,
    team: !!t.team,
    min: t.team?.min ?? 1,
    max: aged && !t.team ? 1 : Math.max(1, Math.min(MAX_PER_BOOKING, t.team?.max ?? t.perPersonLimit, t.left ?? MAX_PER_BOOKING)),
    off: why !== null,
    held: link,
  };
}
