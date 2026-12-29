// The hold this tab made last (WEB52), so the venue page can offer the way back to it, and the hold page knows the pick to
// go back with. Only a pointer: whether it's still held is always the API's to say. Storage can throw (blocked, full);
// without it only that line goes missing.

const KEY = "orbit.hold";
type Held = { slug: string; claim: string; back: string }; // back: the pick's query (venue.ts, pickQuery)

export function remember(h: Held) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(h));
  } catch {}
}

/** The hold remembered at this venue, or null. */
export function remembered(slug: string): Held | null {
  try {
    const h = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Held> | null;
    return h?.slug === slug && typeof h.claim === "string" && typeof h.back === "string" ? (h as Held) : null;
  } catch {
    return null;
  }
}

/** Forgets this hold, not a newer one made since. */
export function forget(slug: string, claim: string) {
  try {
    if (remembered(slug)?.claim === claim) sessionStorage.removeItem(KEY);
  } catch {}
}
