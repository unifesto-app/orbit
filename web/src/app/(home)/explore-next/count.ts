/** A results heading's count (plan F48 W16): "1 event", "6 events", and "50+ events" when the search came back at its
 * cap, so there may be more. Pure, so explore-states.test.ts runs it on Node. */
export const counted = (n: number, one: string, cap: number) => `${n >= cap ? `${cap}+` : n} ${one}${n === 1 ? "" : "s"}`;
