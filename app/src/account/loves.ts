// Loved it kept by the API (api/src/loves.ts, plan F48 W11): the read at sign-in and launch, and the taps. Pure, so
// loves.test.ts runs on Node; the session (src/session.ts) gives it the calls, its state and its queue. The same rules
// as Interested (interests.ts), with its own epoch, so a loves read that fails never touches Interests:
// - Every write goes on the session's queue, in tap order, and is never sent for an account that has since left.
// - A read waits for the writes still out, and goes again if a tap landed while it was out.
// - A refused write is put back only if no later tap has changed the same event since. Not over yet or not checked in
//   (409, 403) is put back quietly: the heart only shows when it can be loved, so that's a clock or a door edge case.
// - Loves made on this phone before the API had them are sent once, on the first good read (`lovesSent` marks it), and
//   any the API doesn't take are dropped; after that the server's win, so unloving on one phone isn't sent back up by
//   another.
import type { MyLoves } from '@orbit/contract';

import type { Result } from '../api.ts';

export type MyLoved = { who: string; loved?: readonly string[]; lovesSent?: true };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRIES = 3;

export function lovesSync(d: {
  mine: () => MyLoved | null; // the signed-in account's, or null signed out
  apply: (patch: Partial<Omit<MyLoved, 'who'>>) => void;
  serial: <T>(send: () => Promise<T>) => Promise<T>; // the session's queue
  get: () => Promise<Result<MyLoves>>;
  mark: (eventId: string, on: boolean) => Promise<Result<unknown>>;
  alert: (title: string, message: string) => void;
}) {
  let epoch = 0; // bumped by every tap and carry-up
  const lastMark = new Map<string, number>(); // each event's latest write
  // Sent in turn, and only while the same account is in.
  const send = <T>(who: string, run: () => Promise<Result<T>>) =>
    d.serial(() => (d.mine()?.who === who ? run() : Promise.resolve<Result<T>>({ ok: true, data: undefined as T })));
  const turned = (eventId: string, on: boolean) => [...(d.mine()?.loved ?? []).filter((x) => x !== eventId), ...(on ? [eventId] : [])];

  // Sends one event's love; answers the refusal, if any, once it's this event's latest write still.
  function write(who: string, eventId: string, on: boolean) {
    const mine = ++epoch;
    lastMark.set(eventId, mine);
    return send(who, () => d.mark(eventId, on)).then((r) => ({ r, latest: d.mine()?.who === who && lastMark.get(eventId) === mine }));
  }

  // Phone loves on real events the server hasn't got, sent once each, quietly: kept on a yes, dropped on any failure.
  // ponytail: a carried-up love that fails offline right after the read is lost; keep a pending list if anyone misses
  // theirs.
  async function carryUp(who: string, up: readonly string[]) {
    await Promise.all(
      up.map(async (id) => {
        const { r, latest } = await write(who, id, true);
        if (!r.ok && latest) d.apply({ loved: turned(id, false) });
      }),
    );
  }

  return {
    // A new account, or none: a read or write still out is theirs.
    reset() {
      epoch++;
    },
    set(eventId: string, on: boolean) {
      const m = d.mine();
      if (!m) return;
      d.apply({ loved: turned(eventId, on) });
      if (!UUID.test(eventId)) return; // the old mock's events stay on the phone
      void write(m.who, eventId, on).then(({ r, latest }) => {
        if (r.ok || !latest) return;
        d.apply({ loved: turned(eventId, !on) });
        if (r.error.error !== 'notEnded' && r.error.error !== 'notAttended') d.alert('Couldn’t change that', r.error.message);
      });
    },
    // The server's list, with the old mock's loves kept on the phone. A failure leaves what's on the phone.
    async load() {
      const who = d.mine()?.who;
      if (!who) return;
      for (let tries = 0; tries < TRIES; tries++) {
        const at = epoch;
        const r = await d.serial(() => d.get()); // behind the writes out
        const now = d.mine();
        if (now?.who !== who) return;
        if (at !== epoch) continue; // a tap since: read again after it
        if (!r.ok) return;
        const phone = now.loved ?? [];
        const up = now.lovesSent ? [] : phone.filter((x) => UUID.test(x) && !r.data.events.includes(x));
        d.apply({ loved: [...phone.filter((x) => !UUID.test(x)), ...r.data.events, ...up], lovesSent: true });
        if (up.length) await carryUp(who, up);
        return;
      }
    },
  };
}
