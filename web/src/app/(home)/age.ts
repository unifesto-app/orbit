import type { EventCard } from "@orbit/contract";

// 21+ events on the site (APP17, Discover d19). The pages are the same for everyone, so they carry every event; once
// young.tsx has marked <html data-young>, globals.css hides whatever has `data-21`, and shows what has `data-under21`
// in its place. Pure, so age.test.ts runs it on Node.

type Aged = Pick<EventCard, "minAge">;

/** Marks an element as only for 21 and over: a 21+ event's card, or a section all of whose events are 21+. */
export const from21 = (...events: Aged[]): { "data-21"?: "" } => (events.length > 0 && events.every((e) => e.minAge === 21) ? { "data-21": "" } : {});

/** The events someone under 21 is shown. */
export const under21 = <E extends Aged>(events: readonly E[]): E[] => events.filter((e) => e.minAge !== 21);
