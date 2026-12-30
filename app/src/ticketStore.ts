// What this account has booked, kept for src/session.ts: event tickets, and slots at places to play. One of these each,
// so a failure of either's read never touches the other. The list is the API's; each one to come is also kept on the
// phone (kv-store, a key each, with the account it belongs to), so its QR opens with no signal. Pure, so
// ticketStore.test.ts runs it on Node.
import type { ApiError } from '@orbit/contract';

import type { Result } from './api.ts';

export type Kv = { getAllKeysSync(): string[]; getItemSync(k: string): string | null; setItemSync(k: string, v: string): void; removeItemSync(k: string): void };
// `data` is null until the first answer (or the phone's copies). `fresh`: it's the API's answer, not the copies, which
// have no past half.
export type Booked<L> = { owner: string; data: L | null; error: ApiError | null; fresh: boolean };

/** One kept on the phone, with whose it is; read back for them alone. Junk reads as nothing. */
export const pack = (owner: string, t: unknown) => JSON.stringify({ owner, t });
export function unpack<T>(raw: string | null, owner: string, ok: (t: Partial<T> & { id?: unknown }) => boolean): T | null {
  try {
    const v = JSON.parse(raw ?? 'null');
    return v?.owner === owner && typeof v.t?.id === 'string' && ok(v.t) ? (v.t as T) : null;
  } catch {
    return null;
  }
}

export function ticketStore<T extends { id: string }, L>(o: {
  kv: Kv;
  prefix: string;
  who: () => string | undefined; // the account signed in now
  read: () => Promise<Result<L>>;
  toCome: (l: L) => readonly T[]; // of the API's list, the ones to keep
  kept: (raws: (string | null)[], owner: string) => T[]; // the phone's copies still to come, soonest first
  asList: (kept: T[]) => L;
  one: (raw: string | null, owner: string) => T | null;
  over?: (t: T) => boolean; // never kept, and its copy goes
  emit: () => void;
}) {
  const NONE: Booked<L> = { owner: '', data: null, error: null, fresh: false };
  const key = (id: string) => `${o.prefix}${id}`;
  const changed = new Map<string, T>(); // this launch's, this account's
  const seen = new Map<string, T>(); // as its own page last read it, until a list asked for after that
  let epoch = 0; // bumped by a booking or cancel here: a list read that started before it is dropped, never kept

  // At launch, the ones kept on this phone for the account signed in, until the API answers.
  function launch(): Booked<L> {
    const owner = o.who();
    if (!owner) return NONE;
    try {
      const raws = o.kv.getAllKeysSync().filter((k) => k.startsWith(o.prefix)).map((k) => o.kv.getItemSync(k));
      const kept = o.kept(raws, owner);
      return kept.length ? { owner, data: o.asList(kept), error: null, fresh: false } : NONE;
    } catch {
      return NONE;
    }
  }
  let state = launch();

  function forget(keep: readonly string[] = []) {
    try {
      for (const k of o.kv.getAllKeysSync()) if (k.startsWith(o.prefix) && !keep.includes(k)) o.kv.removeItemSync(k);
    } catch {
      // unreadable: left until the next read
    }
  }
  function keep(t: T) {
    const owner = o.who();
    if (!owner) return;
    try {
      if (o.over?.(t)) o.kv.removeItemSync(key(t.id));
      else o.kv.setItemSync(key(t.id), pack(owner, t));
    } catch {
      // not kept this time: it still shows while online
    }
  }
  async function load() {
    const who = o.who();
    if (!who) return;
    const at = epoch;
    const before = [...seen];
    const r = await o.read();
    if (o.who() !== who) return; // signed out, or someone else in: not theirs
    if (at !== epoch) return; // a booking or cancel landed meanwhile: this answer may not have it
    const had = state.owner === who ? state : NONE;
    state = r.ok ? { owner: who, data: r.data, error: null, fresh: true } : { owner: who, data: had.data, error: r.error, fresh: had.fresh };
    if (r.ok) {
      for (const [id, t] of before) if (seen.get(id) === t) seen.delete(id);
      const list = o.toCome(r.data);
      list.forEach(keep);
      forget(list.map((t) => key(t.id)));
    }
    o.emit();
  }
  return {
    NONE,
    now: () => state,
    load,
    // One as its page just read it: kept, and told to whoever draws from outside the page (src/widgets/host.tsx).
    keep(t: T) {
      if (!o.who()) return;
      keep(t);
      seen.set(t.id, t);
      o.emit();
    },
    seen: (id: string) => seen.get(id),
    kept(id: string): T | null {
      const owner = o.who();
      if (!owner) return null;
      try {
        return o.one(o.kv.getItemSync(key(id)), owner);
      } catch {
        return null;
      }
    },
    // One booked, cancelled or changed here: kept as it now is, and the list read again (any read already out is
    // dropped). None: something was booked, and only the list has it.
    change(t?: T) {
      if (!o.who()) return; // signed out while it was on its way
      epoch++;
      if (t) {
        changed.set(t.id, t);
        keep(t);
        // Over: out of the list now too, in case the read after this fails.
        if (o.over?.(t) && state.data && state.owner === o.who()) state = { ...state, data: o.asList(o.toCome(state.data).filter((x) => x.id !== t.id)) };
      }
      o.emit();
      void load();
    },
    changed: (id: string) => changed.get(id),
    // Signed out: nothing of the account's stays, here or on the phone.
    reset() {
      state = NONE;
      changed.clear();
      seen.clear();
      forget();
    },
  };
}
