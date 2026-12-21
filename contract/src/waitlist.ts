import { z } from "zod";

// The waitlist for a sold-out event (plan NB26, "waitlist for full events"; owner, 17 Dec 2026: every default accepted).
// When a seat frees, everyone on it hears once and the first to pay gets the seat. Play slots never use it.

// How many tickets one person waits for: 1 to 10, only 1 on an 18+ or 21+ event.
export const WAITLIST_MAX = 10;
export const WAITLIST_MAX_AGED = 1;
// Caps: open waitlists a person, people an event.
export const MAX_WAITLISTS = 5;
export const WAITLIST_CAP = 1000;

// PUT /me/waitlist/:eventId: join, or change how many. The count is checked by the API (badCount), as the limit
// depends on the event.
export const JoinWaitlist = z.object({ quantity: z.number().int() });
export type JoinWaitlist = z.infer<typeof JoinWaitlist>;

// How the alert can reach them: "push" (a live app device with push on), "email" (a proved email that hasn't
// bounced), or null, when the client says NO_REACH. They're on the list either way, and the inbox item still lands.
export type WaitlistReach = "push" | "email" | null;
export const NO_REACH = "We can't reach you yet. Add an email in Account.";
export type WaitlistJoined = { quantity: number; reach: WaitlistReach };

// GET /me/waitlist: your own rows, oldest first. `alertedAt`: the last "free again" alert, if any.
export type WaitlistSpot = { eventId: string; quantity: number; joinedAt: string; alertedAt: string | null };
export type MyWaitlist = { spots: WaitlistSpot[] };
