import { MAX_PER_BOOKING, type MyTickets, type PublicEvent, untilWords } from "@orbit/contract";
import { ticketOf } from "../_event/rules.ts";

/** A ticket type as Book draws it. `note`: the host's own, or why it can't be picked. `most`: as many as the API allows;
 * `one`: the type itself is one a person, so there's nobody to add. `held`: one they have already. */
export type Tier = { id: string; name: string; note: string | null; pricePaise: number; team: boolean; min: number; most: number; one: boolean; off: boolean; held?: Held };
/** A ticket they hold: its link, and how many it lets in. */
export type Held = { link: string; n: number };

/** What Book needs from the public event: whether anything can be booked, as its own page decides it, and the ticket types in
 * the host's order. `held`: the types they have already, by id; each is off. On an 18+ or 21+ event one ticket of any type is
 * all a person can have, as the API counts it. */
export function bookOf(e: PublicEvent, now: number, held: Record<string, Held> = {}) {
  const open = ticketOf(e, now)?.act.kind === "book";
  const done = !!e.minAge && e.tiers.some((t) => held[t.id] && !t.team);
  return { open, tiers: e.tiers.map((t) => tierOf(t, now, held[t.id], !!e.minAge, done)) };
}

/** The types of this event they hold, by id: a confirmed booking, as the API's "booked" rule counts them (bookings.ts). A
 * cancelled or refunded one has no link and doesn't count; a past event isn't on Book. */
export const heldOf = (mine: MyTickets, eventId: string): Record<string, Held> =>
  Object.fromEntries((mine.upcoming ?? []).filter((t) => t.event?.id === eventId && t.status === "confirmed" && t.link && t.ticketType?.id).map((t) => [t.ticketType.id, { link: t.link!, n: Math.max(1, t.quantity) }]));

function tierOf(t: PublicEvent["tiers"][number], now: number, held: Held | undefined, aged: boolean, done: boolean): Tier {
  const gone = t.left !== null && t.left < (t.team?.min ?? 1); // a team is booked whole
  const opens = t.salesStartAt && Date.parse(t.salesStartAt) > now;
  const closed = t.salesEndAt && Date.parse(t.salesEndAt) <= now;
  const why = held ? "Already yours" : gone ? "Sold out" : closed ? "Closed" : opens ? `Opens ${untilWords(new Date(t.salesStartAt!))}` : null;
  const limit = t.team?.max ?? (aged ? 1 : t.perPersonLimit);
  return {
    id: t.id, name: t.name, note: why ?? t.note, pricePaise: t.pricePaise,
    team: !!t.team, min: t.team?.min ?? 1,
    most: Math.max(1, Math.min(MAX_PER_BOOKING, limit, t.left ?? MAX_PER_BOOKING)),
    one: !t.team && limit <= 1,
    off: why !== null || done,
    held,
  };
}
