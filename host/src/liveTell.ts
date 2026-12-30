// Telling the API which Live Activity this phone runs (PUT /me/live-activities), so it can move and end it with the app
// closed: what to send and when, pure, for node:test. push.tsx does the sending.
import type { Result } from '@orbit/mobile/api';

/** What one is on, for the API: an event's door, or a venue's next booking due and its start. */
export type What = { on: 'door'; id: string } | { on: 'due'; id: string; at: string };
/** `token`: iOS's push token for that one activity. Never logged. */
export type Running = What & { token: string };

/**
 * The whole list each time, one at a time and the newest last, only when it isn't the one the API last took. A failure is
 * tried again with the next list, or on `again` (the app at the front); an API without the route, at the next launch.
 * `who`: the account signed in; a list is for the sign-in it was made under and goes with it.
 */
export function liveTeller(who: () => string | undefined, put: (running: Running[]) => Promise<Result<unknown>>) {
  type Told = { id?: string; want?: string; took?: string; busy?: boolean };
  let now: Told = {};
  let off = false;
  const go = async (s: Told) => {
    if (s !== now || !s.id || s.id !== who() || s.busy || off || s.want === undefined || s.want === s.took) return;
    const list = s.want;
    s.busy = true;
    const r = await put(JSON.parse(list) as Running[]).catch(() => null);
    s.busy = false;
    s.took = r?.ok ? list : undefined; // one with no answer may have landed all the same
    if (r && !r.ok && r.status === 404) off = true;
    if (r?.ok || s.want !== list) await go(s);
  };
  return {
    tell(list: Running[]) {
      if (now.id !== who()) now = { id: who() };
      now.want = JSON.stringify(list);
      void go(now);
    },
    again: () => void go(now),
    /** The sign-in ended: whatever was still to go is dropped, even if the same person signs in again. */
    signedOut: () => void (now = {}),
  };
}
