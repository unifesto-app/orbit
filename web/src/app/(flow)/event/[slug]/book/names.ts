import { Names, NewBooking } from "@orbit/contract";
import { isId } from "../../../../../session.ts";

// The names of a fest group (APP18): everyone but the booker, asked for only where the event says `askNames`. Pure, so
// book.test.ts runs it on Node.

/** How many names a pick of `n` tickets needs. */
export const others = (askNames: boolean, n: number) => (askNames ? Math.max(0, n - 1) : 0);

/** The first `count` names typed, as they're sent; null while one is empty or isn't a name (the API's rule). */
export function namesOf(typed: readonly (string | undefined)[], count: number): string[] | null {
  const names = Array.from({ length: count }, (_, i) => (typed[i] ?? "").replace(/\p{Cc}/gu, " ").trim());
  return Names.safeParse(names).success ? names : null;
}

/** What a browser sent to book, checked by the API's own rules, or null. */
export const seatsOf = (eventId: unknown, ticketTypeId: unknown, quantity: unknown, names: unknown) =>
  isId(eventId) ? (NewBooking.safeParse({ ticketTypeId, quantity, names }).data ?? null) : null;
