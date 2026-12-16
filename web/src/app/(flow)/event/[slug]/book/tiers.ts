import { bookAction, eventStatus, MAX_PER_BOOKING, type PublicEvent, statusEvent } from "@orbit/contract";
import { day, timeUp } from "../../../../format.ts";
import type { Tier } from "./book";

/** What Book needs from the public event, on load (page.tsx) and when an order ends with nothing booked (actions.ts
 * `fresh`, W30): its status, whether anything can be booked (not a waitlist: none on the web yet), and the ticket types.
 * When nothing can be, every type is off and says why ("Sold out", "Closed", "Not open yet"). */
export function bookOf(e: PublicEvent, at: number) {
  const status = eventStatus(statusEvent(e), at);
  const { can, label } = bookAction(status, e.tiers.every((t) => t.pricePaise === 0));
  const open = can && status.kind !== "waitlist" && e.tiers.length > 0;
  return { status, open, tiers: e.tiers.map((t) => tierOf(t, at, open ? undefined : label)) };
}

// A ticket type as Book draws it: its note, and few left or why it can't be picked (`shut`: why nothing can be); at
// most what the API allows.
function tierOf(t: PublicEvent["tiers"][number], at: number, shut?: string): Tier {
  const opens = t.salesStartAt && Date.parse(t.salesStartAt) > at ? t.salesStartAt : null;
  const why =
    t.left !== null && t.left <= 0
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
    line: [t.note, why ?? few].filter(Boolean).join(" · "),
    at: opens && why?.startsWith("Opens") ? timeUp(opens) : undefined,
    pricePaise: t.pricePaise,
    max: Math.max(1, Math.min(MAX_PER_BOOKING, t.perPersonLimit, t.left ?? MAX_PER_BOOKING)),
    off: why !== null,
  };
}
