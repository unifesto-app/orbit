// The coupon that's on (EVENT19), kept for its event and whoever put it on, in this tab and nowhere else: the pick can change, and the page be
// reloaded or come back from sign-in to an empty Tickets step, and Continue still asks with it. Never in an address.

const key = (me: string, eventId: string) => `orbit.coupon.${me}.${eventId}`;

/** Keeps the code that's on, or forgets it when none is. */
export function keepCode(me: string, eventId: string, code: string | undefined) {
  try {
    if (code) sessionStorage.setItem(key(me, eventId), code);
    else sessionStorage.removeItem(key(me, eventId));
  } catch {} // storage is off: the code is typed again after a change
}

export function keptCode(me: string, eventId: string): string | undefined {
  try {
    return sessionStorage.getItem(key(me, eventId)) || undefined;
  } catch {
    return undefined;
  }
}
