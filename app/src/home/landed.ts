// The place Home's list last came for, so one that doesn't load goes back to it: "Kochi didn’t load. This is Gachibowli."
// (APP54 S16). Kept outside the screen, as the answer comes after the tap and may come after the page has gone.
import { useSyncExternalStore } from 'react';

import { setPlace } from '../place';
import type { Place } from './layout';

let last: Place | null = null;
let missed: { place: string; now: string } | null = null;
const listeners = new Set<() => void>();
const say = (next: typeof missed) => {
  if (missed === next) return;
  missed = next;
  listeners.forEach((l) => l());
};

/** The list came for this place. */
export function landed(place: Place | null) {
  if (missed && place?.area !== missed.now) say(null);
  last = place;
}
/** It didn't, and the phone has no copy of it: back to the place before, if there was one. */
export function notLanded(place: Place | null) {
  const back = last;
  if (!place || !back || back.area === place.area) return;
  say({ place: place.area, now: back.area });
  setPlace(back);
}
export const forgetMissed = () => say(null);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useMissed = () => useSyncExternalStore(subscribe, () => missed);
