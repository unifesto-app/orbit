// Loved it kept by the API (api/src/loves.ts, plan F48 W11): the read at sign-in and launch, and the taps. Pure, so
// loves.test.ts runs on Node; the session (src/session.ts) gives it the calls, its state and its queue. The same rules
// as Interested (interests.ts), with its own epoch, so a loves read that fails never touches Interests:
// - Every write goes on the session's queue, in tap order, and is never sent for an account that has since left.
// - A read waits for the writes still out, and goes again if a tap landed while it was out.
// - A refused write is put back, to how the API last had that event, only if no later tap has changed it since. Not over yet or not checked in
//   (409, 403) is put back quietly: the heart only shows when it can be loved, so that's a clock or a door edge case.
// - Loves made on this phone before the API had them are sent once, on the first good read (`lovesSent` marks it), and
//   any the API doesn't take are dropped; after that the server's win, so unloving on one phone isn't sent back up by
//   another.
// - What was good (APP40, the sheet in src/app/loved/[event].tsx) rides on the love: sent with `tags`, dropped when it's
//   taken back. An API from before them ignores them and lists none, so the phone keeps its own.
import type { LoveTag, MyLoves } from '@orbit/contract';

import type { Result } from '../api.ts';

export type MyLoved = { who: string; loved?: readonly string[]; loveTags?: LoveTags; lovesSent?: true };
export type LoveTags = Readonly<Record<string, readonly LoveTag[]>>; // by event, the ones with any
type Love = { on: boolean; tags: readonly LoveTag[] };
const OFF: Love = { on: false, tags: [] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRIES = 3;

export function lovesSync(d: {
  mine: () => MyLoved | null; // the signed-in account's, or null signed out
  apply: (patch: Partial<Omit<MyLoved, 'who'>>) => void;
  serial: <T>(send: () => Promise<T>) => Promise<T>; // the session's queue
  get: () => Promise<Result<MyLoves>>;
  mark: (eventId: string, on: boolean, tags?: readonly LoveTag[]) => Promise<Result<unknown>>;
  alert: (title: string, message: string) => void;
}) {
  let epoch = 0; // bumped by every tap and carry-up
  let account = 0; // bumped by reset: a write from before it says nothing about this one's events
  const lastMark = new Map<string, number>(); // each event's latest write
  const stood = new Map<string, Love>(); // how the API last had each event with a write out
  // Sent in turn, and only while the same account is in.
  const send = <T>(who: string, run: () => Promise<Result<T>>) =>
    d.serial(() => (d.mine()?.who === who ? run() : Promise.resolve<Result<T>>({ ok: true, data: undefined as T })));
  const here = (eventId: string): Love => {
    const m = d.mine();
    return { on: !!m?.loved?.includes(eventId), tags: m?.loveTags?.[eventId] ?? [] };
  };
  const show = (eventId: string, { on, tags }: Love) => {
    const m = d.mine();
    const { [eventId]: _was, ...rest } = m?.loveTags ?? {};
    d.apply({
      loved: [...(m?.loved ?? []).filter((x) => x !== eventId), ...(on ? [eventId] : [])],
      loveTags: on && tags.length ? { ...rest, [eventId]: tags } : rest,
    });
  };

  // Sends one event's love, `was` being how the API has it; answers the refusal, if any, and how to put it back, once
  // it's this event's latest write still.
  function write(who: string, eventId: string, was: Love, love: Love, tags?: readonly LoveTag[]) {
    const mine = ++epoch;
    const whose = account;
    lastMark.set(eventId, mine);
    if (!stood.has(eventId)) stood.set(eventId, was);
    return send(who, () => d.mark(eventId, love.on, tags)).then((r) => {
      if (whose !== account) return { r, latest: false, back: OFF };
      if (r.ok) stood.set(eventId, love);
      const back = stood.get(eventId) ?? OFF;
      const latest = lastMark.get(eventId) === mine;
      if (latest) stood.delete(eventId);
      return { r, latest, back };
    });
  }

  // Phone loves on real events the server hasn't got, sent once each, quietly: kept on a yes, dropped on any failure.
  // ponytail: a carried-up love that fails offline right after the read is lost; keep a pending list if anyone misses
  // theirs.
  async function carryUp(who: string, up: readonly string[]) {
    await Promise.all(
      up.map(async (id) => {
        const { r, latest, back } = await write(who, id, OFF, { on: true, tags: [] });
        if (!r.ok && latest) show(id, back);
      }),
    );
  }

  return {
    // A new account, or none: a read or write still out is theirs.
    reset() {
      epoch++;
      account++;
      stood.clear();
    },
    // `tags`: what was good, replacing what was said before; left out, that stays.
    set(eventId: string, on: boolean, tags?: readonly LoveTag[]) {
      const m = d.mine();
      if (!m) return;
      const was = here(eventId);
      const love = on ? { on, tags: tags ?? was.tags } : OFF;
      show(eventId, love);
      if (!UUID.test(eventId)) return; // the old mock's events stay on the phone
      void write(m.who, eventId, was, love, tags).then(({ r, latest, back }) => {
        if (r.ok || !latest) return;
        show(eventId, back);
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
        const loved = [...phone.filter((x) => !UUID.test(x)), ...r.data.events, ...up];
        const said: LoveTags = { ...now.loveTags, ...r.data.tags };
        const loveTags = Object.fromEntries(Object.entries(said).filter(([id]) => loved.includes(id) && (!r.data.tags || !UUID.test(id) || r.data.tags[id])));
        d.apply({ loved, loveTags, lovesSent: true });
        if (up.length) await carryUp(who, up);
        return;
      }
    },
  };
}
