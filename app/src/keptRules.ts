// What the phone keeps of the public pages it last loaded, to draw with no signal (src/kept.ts): the newest 40 answers,
// each with when it came. Pure, over any store shaped like expo-sqlite's kv-store, so kept.test.ts runs it on Node.
// Every failure of the store is swallowed: at worst nothing is kept.
import { dayLabel, timeLabel } from './inbox.ts';

type Store = { getItemSync(key: string): string | null; setItemSync(key: string, value: string): void; removeItemSync(key: string): unknown; getAllKeysSync(): string[] };
export type Kept = { at: Date; data: unknown };

const PREFIX = 'orbit.kept'; // on its own, the keys, newest first; each answer is under `orbit.kept.<key>`
export const MOST = 40;
export const LONGEST = 300_000; // characters

// Names only, as src/place.ts: how far each event and venue is would give away where the phone was, so an answer keeps
// only whether each is within the 25 km that counts as near (src/events.ts toPlace). So would places in the API's
// nearest-first order, so they're kept by name.
const byName = (a: { name?: string }, b: { name?: string }) => String(a.name).localeCompare(String(b.name));
const noDistance = (key: string, v: unknown) => (key === 'places' && Array.isArray(v) ? [...v].sort(byName) : key === 'distanceKm' && typeof v === 'number' ? (v <= 25 ? 25 : 26) : v);

/** `build` is the app's: another build may read an answer's shape differently, so it starts afresh. */
export function keeper(store: Store, build: string) {
  const swallow = <T>(fn: () => T): T | null => {
    try {
      return fn();
    } catch {
      return null;
    }
  };
  const at = (key: string) => `${PREFIX}.${key}`;
  const keys = (): string[] => {
    const list: unknown = swallow(() => JSON.parse(store.getItemSync(PREFIX) ?? '[]'));
    return Array.isArray(list) ? list.filter((k) => typeof k === 'string') : [];
  };
  const drop = (key: string) =>
    void swallow(() => {
      store.removeItemSync(at(key));
      store.setItemSync(PREFIX, JSON.stringify(keys().filter((k) => k !== key)));
    });
  return {
    drop,
    put: (key: string, data: unknown, now = Date.now()) =>
      void swallow(() => {
        const raw = JSON.stringify({ build, at: now, data }, noDistance);
        if (raw.length > LONGEST) return drop(key); // and never an older one in its place
        const list = [key, ...keys().filter((k) => k !== key)];
        store.setItemSync(PREFIX, JSON.stringify(list.slice(0, MOST))); // first, so nothing is kept that isn't listed
        store.setItemSync(at(key), raw);
        for (const k of list.slice(MOST)) store.removeItemSync(at(k));
      }),
    get: (key: string): Kept | null =>
      swallow(() => {
        const v = JSON.parse(store.getItemSync(at(key)) ?? 'null');
        return v?.build === build && typeof v.at === 'number' && v.data ? { at: new Date(v.at), data: v.data } : null;
      }),
    clear: () =>
      void swallow(() => {
        for (const k of store.getAllKeysSync()) if (k === PREFIX || k.startsWith(`${PREFIX}.`)) store.removeItemSync(k);
      }),
  };
}

export type Answer<T> = { as: string; at: Date; data: T };
/**
 * What a page draws: its own answer, else the phone's copy, else the page's before (useLoad's `keep`); nothing once the
 * API says it's gone. The copy only once a request got no answer (`status` 0 with an error) or while a slow one is
 * awaited, never after a refusal. `offline`: when it came, if that's this page's and the last request got no answer.
 */
export function drawnOf<T>(
  as: string | null,
  got: { data: Answer<T> | null; error: unknown; status: number; loading: boolean },
  slow: boolean,
  copy: () => Answer<T> | null,
): { data: T | null; offline: Date | null } {
  if (got.status === 404 || got.status === 410) return { data: null, offline: null };
  const noSignal = !!got.error && got.status === 0;
  const own = got.data?.as === as ? got.data : null;
  const drawn = own ?? (noSignal || (got.loading && slow) ? copy() : null) ?? got.data;
  return { data: drawn?.data ?? null, offline: noSignal && drawn?.as === as ? (drawn?.at ?? null) : null };
}

/** When the phone kept something, to go after "kept": "at 5:50 PM", "yesterday at 5:50 PM", "on Fri 1 Jan". */
export function keptWords(at: Date, now = Date.now()) {
  const iso = at.toISOString();
  const day = dayLabel(iso, now);
  return day === 'Today' ? `at ${timeLabel(iso)}` : day === 'Yesterday' ? `yesterday at ${timeLabel(iso)}` : `on ${day}`;
}

/** Over Home as it was last loaded: "No signal, so this is from 6:30 PM." */
export const fromWords = (at: Date, now = Date.now()) => keptWords(at, now).replace(/^(at|on) /, '');

/** Over a page as it was last loaded, in India time: "No signal · As of 6:40 PM", with the day when it isn't today. */
export function offlineLine(at: Date, now = Date.now()) {
  const iso = at.toISOString();
  const day = dayLabel(iso, now);
  return `No signal · As of ${day === 'Today' ? '' : `${day === 'Yesterday' ? 'yesterday' : day}, `}${timeLabel(iso)}`;
}
