// What's on where, as Home last read it, for Location's cities and its search (APP55).
import { useSyncExternalStore } from 'react';

import type { WhatsOn } from './cities';

let now: WhatsOn = null;
const listeners = new Set<() => void>();

/** Home's list came, or there's none to go by. */
export function whatsOnIs(next: WhatsOn) {
  if (next === now) return;
  now = next;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useWhatsOn = () => useSyncExternalStore(subscribe, () => now);
