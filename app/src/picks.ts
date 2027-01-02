// For you this week (orbit-pm APP20; contract/src/picks.ts): the API's order for the events near you this week, each with
// its one reason, and what you've hidden from it. Pure, so picks.test.ts runs on Node; the session (src/session.ts) gives
// it the calls and holds one, and Home, the host page and Account › Interests draw from that. In memory only: neither the
// place nor the answer is ever written to the phone.
// - Off on the server (`on: false`) or not there at all (an older API's 404), nothing is ranked or hidden.
// - The list never moves while it's looked at. Every visit to Home asks again, but keeps the order already here, and a new
//   order waits for the next visit; what's gone (cancelled, say) and the reasons are put right at once. With none from the
//   last hour (the first load, a new place) Home waits WAIT_MS for one; later than that, the visit stays soonest first.
// - Home waits only on a phone that has heard it's on, and once it hears it's off it doesn't ask again this launch.
// - A hide shows at once, then is sent; writes go one after another, so an Undo never overtakes its hide. A refused one is
//   put back unless a later tap changed the same thing.
import type { EventPick, Picks, PicksSettings } from '@orbit/contract';

import { remember } from './account/seen.ts';
import type { makeApi, Result } from './api.ts';
import type { Where } from './events';

export type Hidden = Picks['hidden'];
export type HideKind = keyof Hidden;

type Api = Pick<ReturnType<typeof makeApi>, 'authed'>;
export const picksApi = (api: Api) => ({
  // The place goes in the body, so no log holds it.
  picks: async (where: Where) => {
    const r = await api.authed<Picks>('POST', '/me/picks', where);
    if (r.ok && !(Array.isArray(r.data?.picks) && r.data.hidden)) return LATE; // not an answer this app can read
    if (r.ok) remember(r.data.picks.map((p) => p.event)); // so a saved one can be drawn, as with every read of events
    return r;
  },
  opened: (eventId: string) => api.authed<null>('POST', '/me/picks/opened', { eventId }),
  hide: (kind: HideKind, id: string, on: boolean) => api.authed<null>(on ? 'PUT' : 'DELETE', `/me/picks/${kind}/${id}`),
  settings: () => api.authed<PicksSettings>('GET', '/me/picks/settings'),
  personalise: (personalise: boolean) => api.authed<PicksSettings>('PUT', '/me/picks/settings', { personalise }),
  reset: () => api.authed<null>('POST', '/me/picks/reset'),
});

const WAIT_MS = 1500;
const HOUR = 3_600_000; // as long as the API keeps an order
const NOTHING: Hidden = { events: [], hosts: [] };
const OFF: Picks = { on: false, ranked: false, picks: [], hidden: NOTHING };
const LATE: Result<never> = { ok: false, status: 0, error: { error: 'late', message: '' } }; // never shown

/** An answer, with whose it is and what was asked (`key`: the sign-in, the settings and the place). */
export type Answer = { who: string; key: string; at: number; picks: Picks };

/** The ranked events to draw. The last answer stays up while a new place's is awaited, never for someone else. `newest`:
 * what's come since for the same place, whose events and reasons these take, in the order already drawn. One that isn't
 * ranked (you've hidden too many, say) waits for the next visit, or the whole list would change. */
export function rankedOf(a: Answer | null, who: string | undefined, key: string | null, loading: boolean, newest: Answer | null = null): readonly EventPick[] {
  if (!a || a.who !== who || (a.key !== key && !loading) || !a.picks.on || !a.picks.ranked) return [];
  if (!newest || newest === a || newest.key !== a.key || !newest.picks.ranked) return a.picks.picks;
  const now = new Map(newest.picks.picks.map((p) => [p.event.id, p]));
  return a.picks.picks.flatMap((p) => now.get(p.event.id) ?? []);
}

export function picksSync(d: {
  who: () => string | undefined; // this sign-in, or none
  api: ReturnType<typeof picksApi>;
  changed: () => void;
  failed: (text: string, again: () => void) => void;
  wasOn: () => boolean; // what `heard` last said, a launch ago too
  heard: (on: boolean) => void;
  wait?: number;
  now?: () => number;
}) {
  const clock = d.now ?? Date.now;
  const none = { on: false, hidden: NOTHING };
  let mine = none;
  let latest: Answer | null = null; // the newest answer, drawn from the next visit on
  let where: Where | null = null; // what Home last asked for
  let off = false; // heard it's off, this launch
  let round = 0; // bumped once the settings changed: every answer from before is out of date
  let reads = 0;
  let taps = 0;
  let sending = 0; // hides not answered yet
  const lastTap = new Map<string, number>();
  let queue: Promise<unknown> = Promise.resolve();
  let asking: Promise<unknown> = Promise.resolve();

  const set = (next: typeof mine) => {
    mine = next;
    d.changed();
  };
  const keyOf = (w: Where) => {
    const who = d.who();
    return who ? JSON.stringify([who, round, w]) : null;
  };
  const turn = (kind: HideKind, id: string, on: boolean) =>
    set({ ...mine, hidden: { ...mine.hidden, [kind]: [...mine.hidden[kind].filter((x) => x !== id), ...(on ? [id] : [])] } });
  // In turn, and only while the same sign-in is in; null when it has gone.
  async function send<T>(run: () => Promise<Result<T>>): Promise<Result<T> | null> {
    const who = d.who();
    if (!who) return null;
    const out = queue.then(() => (d.who() === who ? run() : null));
    queue = out.catch(() => {});
    const r = await out;
    return d.who() === who ? r : null;
  }

  async function read(w: Where): Promise<Result<Answer>> {
    const who = d.who();
    const key = keyOf(w);
    if (!who || !key) return LATE;
    const n = ++reads;
    const at = sending ? -1 : taps; // a hide still on its way isn't in this answer
    const r = await d.api.picks(w);
    const picks = r.ok ? r.data : r.status === 404 ? OFF : null;
    if (keyOf(w) !== key) return LATE; // signed out, someone else, or the settings changed
    if (!picks) return r as Result<never>;
    const answer = { who, key, at: clock(), picks };
    if (n === reads) {
      latest = answer;
      off = !picks.on;
      if (picks.on !== d.wasOn()) d.heard(picks.on);
      set({ on: picks.on, hidden: !picks.on ? NOTHING : at === taps ? picks.hidden : mine.hidden });
    }
    return { ok: true, data: answer };
  }

  // A change to the settings: what was ranked before it is dropped, and Home, under the settings' screen, asks again.
  async function settings<T>(run: () => Promise<Result<T>>) {
    const r = await send(run);
    if (r?.ok) {
      round++;
      latest = null;
      d.changed();
    }
    return !!r?.ok;
  }

  return {
    mine: () => mine,
    keyOf,
    /** Home's ask, at each visit and for a new place: the answer already here, or a new one if it's quick. */
    ask(w: Where): Promise<Result<Answer>> {
      where = w;
      const key = keyOf(w);
      if (off && key) return Promise.resolve({ ok: true, data: { who: d.who()!, key, at: clock(), picks: OFF } });
      const had = latest?.key === key && clock() - latest.at < HOUR ? latest : null;
      const wait = d.wasOn(); // before the answer changes it
      const got = read(w).catch((): Result<Answer> => LATE);
      const late = new Promise<Result<Answer>>((done) => setTimeout(() => done(LATE), wait ? (d.wait ?? WAIT_MS) : 0));
      const first = had ? Promise.resolve({ ok: true as const, data: had }) : wait ? Promise.race([got, late]) : late;
      asking = first;
      return first;
    },
    latest: () => latest,
    /** Once the latest ask is answered or given up on: Home draws discover's answer then, so the list lands in one go. */
    asked: () => asking,
    /** Not for me (its whole series, which the next answer names) and Hide this host, or back again. True once it's saved. */
    async hide(kind: HideKind, id: string, on: boolean) {
      if (!d.who()) return false;
      const tap = ++taps;
      lastTap.set(id, tap);
      sending++;
      turn(kind, id, on);
      const r = await send(() => d.api.hide(kind, id, on));
      if (!r) return false;
      sending--;
      if (!r.ok && lastTap.get(id) === tap) {
        turn(kind, id, !on);
        d.failed(on ? 'That didn’t hide' : 'That didn’t come back', () => void this.hide(kind, id, on));
      }
      if (!sending && where) void read(where);
      return r.ok;
    },
    personalise: (on: boolean) => settings(() => d.api.personalise(on)),
    startOver: () => settings(() => d.api.reset()),
    // A new account, or none.
    reset() {
      mine = none;
      latest = null;
      where = null;
      off = false;
      d.heard(false);
      sending = 0;
      lastTap.clear();
      queue = asking = Promise.resolve();
    },
  };
}
