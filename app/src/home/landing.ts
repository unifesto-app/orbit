// The place Home's list last came for, so one that doesn't load goes back to it: "Kochi didn’t load. This is Gachibowli."
// (APP54 S16). Answers can come late and out of order, so only one for the place that's chosen now counts. Pure, so
// landing.test.ts runs it on Node; landed.ts gives it the app's own place.
import type { Place } from './layout';

export type Missed = { place: string; now: string } | null;

export function landing(d: { chosen: () => Place | null; choose: (p: Place) => void }) {
  let last: Place | null = null;
  let missed: Missed = null;
  const listeners = new Set<() => void>();
  const say = (next: Missed) => {
    if (missed === next) return;
    missed = next;
    listeners.forEach((l) => l());
  };
  const current = (p: Place | null) => {
    const c = d.chosen();
    return p === c || (!!p && !!c && p.area === c.area && p.city === c.city);
  };
  return {
    /** The list came for this place. */
    landed(place: Place | null) {
      if (!current(place)) return;
      if (missed && place?.area !== missed.now) say(null);
      last = place;
    },
    /** It didn't, and there's nothing of it to show: back to the place before, if there was one. */
    notLanded(place: Place | null) {
      if (!place || !current(place) || !last || last.area === place.area) return;
      say({ place: place.area, now: last.area });
      d.choose(last);
    },
    forget: () => say(null),
    missed: () => missed,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
