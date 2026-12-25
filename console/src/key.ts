import type { Answer } from "./home.ts";

// A payout ask's idempotency key (API28), kept by what it's for till the API spends it (asked, or keyUsed), so a press
// after a lost answer, even after leaving the page and coming back, gets the first ask back instead of a second. In
// sessionStorage: the tab's, never another tab's. In memory too, for when that throws (private mode, quota).
const PREFIX = "orbit.key.";
const mem = new Map<string, string>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i; // as the API's z.uuid()

/** The target's waiting key, or a new one kept for it (also when what's stored isn't a uuid, which the API refuses). */
export function keyFor(target: string): string {
  const id = PREFIX + target;
  let k = mem.get(id);
  try {
    k = sessionStorage.getItem(id) ?? k;
  } catch {}
  if (!k || !UUID.test(k)) k = crypto.randomUUID();
  mem.set(id, k);
  try {
    sessionStorage.setItem(id, k);
  } catch {}
  return k;
}

/** The target's key is spent: its next press makes a new one. */
export function dropKey(target: string) {
  mem.delete(PREFIX + target);
  try {
    sessionStorage.removeItem(PREFIX + target);
  } catch {}
}

/** A Request's target: the host, the event (or "all", Home's row) and the amount, so the same ask again is a repeat and
 * another amount is a new ask. A Request asks all that's ready, so the amount is also what the page read as left (API33):
 * a read after an ask that landed unseen shows less, and makes a new key. */
export const askTarget = (host: string, eventId: string | undefined, amountPaise: number | null) => `ask:${host}:${eventId ?? "all"}:${amountPaise}`;

/** Whether an answer spends the key: asked, or keyUsed (it went on another amount). A refusal, a failure or no answer
 * keeps it, so the next press is answered by the first. */
export const dropsKey = (a: Answer) => a.state === "done" || a.spent === true;
