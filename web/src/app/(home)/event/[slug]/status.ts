import { type EventCard, eventStatus, statusEvent } from "@orbit/contract";

/** An event's status on its own page, and whether it has a waitlist to join (WEB6). The API says when there's one: sold
 * out among the types still selling. Left to itself the status counts a type whose sales have ended with seats unsold as
 * seats left, and would offer Book. Pure, so waitlist.test.ts runs it on Node. */
export function statusOf(e: EventCard, at: number) {
  const plain = eventStatus(statusEvent(e), at);
  const waitlist = !!e.waitlist && !["cancelled", "ended", "onNow", "closed"].includes(plain.kind);
  return { waitlist, status: waitlist ? eventStatus({ ...statusEvent(e), waitlist: true, left: 0, tiers: undefined }, at) : plain };
}
