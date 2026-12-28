import { Names, NewBooking, TeamName } from "@orbit/contract";
import { isId } from "../../../../../session.ts";

// The names of a fest group (APP18): everyone but the booker, asked for only where the event says `askNames`; and a
// hackathon team's (APP23). Pure, so book.test.ts runs it on Node.

/** How many names a pick of `n` tickets needs. */
export const others = (askNames: boolean, n: number) => (askNames ? Math.max(0, n - 1) : 0);

const clean = (typed = "") => typed.replace(/\p{Cc}/gu, " ").trim();
/** The team's name typed, as it's sent; null while it isn't one the API takes. */
export const teamNameOf = (typed: string): string | null => TeamName.safeParse(clean(typed)).data ?? null;

/** The first `count` names typed, as they're sent; null while one is empty or isn't a name (the API's rule). */
export function namesOf(typed: readonly (string | undefined)[], count: number): string[] | null {
  const names = Array.from({ length: count }, (_, i) => clean(typed[i]));
  return Names.safeParse(names).success ? names : null;
}

/** What a browser sent to book, checked by the API's own rules, or null. */
export const seatsOf = (eventId: unknown, ticketTypeId: unknown, quantity: unknown, names: unknown, teamName?: unknown) =>
  isId(eventId) ? (NewBooking.safeParse({ ticketTypeId, quantity, names, ...(teamName !== undefined && { teamName }) }).data ?? null) : null;
