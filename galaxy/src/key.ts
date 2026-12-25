// A money write's idempotency key (API28), kept by what it's for till the API spends it (made, or keyUsed), so a press
// after a lost answer, even after leaving the page and coming back, gets the first answer back instead of doing it
// twice. In sessionStorage: the tab's, never another tab's. In memory too, for when that throws (private mode, quota).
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

/** Which money form a keyed Act is. */
export type Keyed = "refund" | "payout";
const field = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** The form's target, read at press time: `refund:<payment>:<left>` (not by amount: another amount after a lost one is
 * keyUsed), or `payout:<event or host>:<paise>:<left>` (the same amount again is a repeat, another is a new payout).
 * `left`: what the page read as left (its hidden field), so the page read again after one that landed unseen makes a
 * new key (API33), and a press with no read since keeps it. */
export const keyTarget = (keyed: Keyed, f: FormData) =>
  keyed === "refund"
    ? `refund:${field(f, "id")}:${field(f, "left")}`
    : `payout:${field(f, "eventId") || field(f, "hostId")}:${Math.round(Number(field(f, "rupees")) * 100) || 0}:${field(f, "left")}`;
