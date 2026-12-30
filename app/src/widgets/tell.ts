// Which Live Activity this phone runs, told to the API (PUT /me/live-activities), so it can move it on and end it with the
// app closed. The phone's parts are handed in, so tell.test.ts runs it on Node. Nothing here logs: a list has a token.
// iOS's push-to-start token isn't sent: a card a push starts can't be ended until the app has woken and reported that
// card's own token, which only a TestFlight build can prove.
export type Running = { token: string; on: 'ticket' | 'slot'; id: string };

/** Sends the whole list whenever it isn't the last one sent, one at a time, the newest last. One the API didn't take goes
 * again once it changes, or at the front (`again`); an API without the route isn't asked until the next launch. */
export function teller(o: {
  who: () => string | undefined; // this sign-in; none signed out
  list: () => Promise<Running[] | null>; // null on a phone that has none
  put: (running: Running[]) => Promise<{ ok: true } | { ok: false; status: number }>;
}) {
  let last: string | null = null; // whose, and what, as last sent
  let failed = false;
  let out = false;
  let more = false; // asked while one was out
  let off = false;
  return async function tell(again = false): Promise<void> {
    if (again && failed) last = null;
    if (out) {
      more = true;
      return;
    }
    out = true;
    try {
      do {
        more = false;
        const who = o.who();
        if (!who || off) return;
        const running = await o.list();
        const key = JSON.stringify([who, running]);
        // Signed out, or someone else in, while it was read: not theirs. `put` keeps to the sign-in it starts under.
        if (!running || key === last || o.who() !== who) continue;
        last = key;
        const r = await o.put(running);
        failed = !r.ok;
        if (!r.ok && r.status === 404) off = true;
      } while (more);
    } catch {
      failed = true;
    } finally {
      out = false;
    }
  };
}
