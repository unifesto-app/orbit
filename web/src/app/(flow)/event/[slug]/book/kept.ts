// The coupon that's on (EVENT19), kept for its event and whoever put it on, in this tab and nowhere else: the pick can
// change, and the page be reloaded or come back from sign-in to an empty Tickets step, and Continue still asks with it. Never in an address.
// Beside it in memory, so where storage is blocked it still lasts until a reload. Only the browser ever writes it.

const memory = new Map<string, string>();
const key = (me: string, eventId: string) => `orbit.coupon.${me}.${eventId}`;

/** Keeps the code that's on, or forgets it when none is. */
export function keepCode(me: string, eventId: string, code: string | undefined) {
  if (code) memory.set(key(me, eventId), code);
  else memory.delete(key(me, eventId));
  try {
    if (code) sessionStorage.setItem(key(me, eventId), code);
    else sessionStorage.removeItem(key(me, eventId));
  } catch {}
}

export function keptCode(me: string, eventId: string): string | undefined {
  const here = memory.get(key(me, eventId));
  if (here) return here;
  try {
    return sessionStorage.getItem(key(me, eventId)) || undefined;
  } catch {
    return undefined;
  }
}
