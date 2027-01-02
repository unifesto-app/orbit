// Which events this phone has thanked this account for (after.ts), kept so each is asked about once. Another account on the
// same phone starts afresh.
import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { keep, type Thanked } from './after';

const KEY = 'orbit.thanked';
type Kept = { who: string; seen: Thanked; here: readonly string[] };

function read(): Kept {
  try {
    const k = JSON.parse(Storage.getItemSync(KEY) ?? 'null');
    if (typeof k?.who === 'string' && k.seen && typeof k.seen === 'object') return { who: k.who, seen: k.seen, here: [] };
  } catch {
    // Unreadable: as if nothing was shown.
  }
  return { who: '', seen: {}, here: [] };
}

let kept = read();
const listeners = new Set<() => void>();
function put(next: Kept) {
  kept = next;
  listeners.forEach((l) => l());
  try {
    Storage.setItemSync(KEY, JSON.stringify({ who: next.who, seen: next.seen }));
  } catch {
    // Not kept this time: it may be asked again.
  }
}
const mine = (who: string) => (kept.who === who ? kept : { who, seen: {}, here: [] });

/** It's on the page now. */
export function shown(who: string, id: string, now: number) {
  const k = mine(who);
  if (!k.seen[id]) put({ ...k, seen: keep(k.seen, id, now, false) });
}
/** They answered it. `stays`: a love, which stays up till the app is next opened. */
export function answer(who: string, id: string, now: number, stays = false) {
  const k = mine(who);
  put({ ...k, seen: keep(k.seen, id, now, true), here: stays ? [...k.here, id] : k.here.filter((x) => x !== id) });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const none: Thanked = {};
const nobody: readonly string[] = [];
export function useThanked(who: string | undefined): { seen: Thanked; here: readonly string[] } {
  const k = useSyncExternalStore(subscribe, () => kept);
  return k.who === who ? k : { seen: none, here: nobody };
}
