// The coupon that's on (EVENT19), kept for its event in this tab and nowhere else: the pick can change, and the page be
// reloaded or come back from sign-in to an empty Tickets step, and Continue still asks with it. Never in an address.

const key = (eventId: string) => `orbit.coupon.${eventId}`;

/** Keeps the code that's on, or forgets it when none is. */
export function keepCode(eventId: string, code: string | undefined) {
  try {
    if (code) sessionStorage.setItem(key(eventId), code);
    else sessionStorage.removeItem(key(eventId));
  } catch {} // storage is off: the code is typed again after a change
}

export function keptCode(eventId: string): string | undefined {
  try {
    return sessionStorage.getItem(key(eventId)) || undefined;
  } catch {
    return undefined;
  }
}
