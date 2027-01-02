// What's under Home's stack (APP54 S19): which sections there are, and what's in each once the stack and the ones above it
// have taken theirs. Nothing shows twice (sections.ts).
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Event } from '../events';
import { followsNow, useSession } from '../session';
import { toCome } from './passes';
import { daysAfter, ENOUGH, hostsToMeet, isQuiet, nightsOf, partOfDay, placesNear } from './sections';
import type { Home } from './useHome';

const MANY = 100; // the lists stop there, so there may be more

/** `stacked` are the events in the stack, and `first` when its first one starts. `posters`: how many of your hosts' stand
 * side by side. */
export function useSections({ events, mine, everywhere, now, place, places, hostOf, cardOf }: Home, stacked: ReadonlySet<string>, first: number | undefined, posters: number) {
  const me = useSession();
  const shown = new Set([...stacked, ...mine.keys()]); // what they have a ticket for is in the pocket
  const follows = me?.follows ?? none;
  const liked = me?.interests ?? none;
  // Whether they're only starting is settled as they come to the page, so following a third never moves it under a finger.
  const [starting, setStarting] = useState(() => followsNow().length < ENOUGH);
  useFocusEffect(useCallback(() => setStarting(followsNow().length < ENOUGH), []));

  const part = partOfDay(first, now);
  const near = placesNear(places, everywhere, place ? (place.source === 'pick' ? place.area : place.city) : undefined);
  const nights = nightsOf(events, follows, shown, now, posters);
  const meet = hostsToMeet(events, follows, new Set(places.map((p) => p.id)), new Set([...shown, ...nights.map((e) => e.id)]), now);
  const taken = new Set([...shown, ...nights.map((e) => e.id), ...(meet[0] ? [meet[0].next.id] : [])]);
  const days = daysAfter(events, taken, liked, now);
  const coming = events.filter((e) => toCome(e, now)).length;
  const quiet = !everywhere && isQuiet(events, now);
  const row = (event: Event) => ({ event, host: hostOf(event) });
  return {
    part, places: near, starting, follows,
    nights: nights.map(row),
    days: days.map(row),
    daysTitle: quiet ? 'Coming up near you' : `After ${part}`,
    seeAll: quiet ? 'See everything on Orbit' : coming >= MANY ? 'See all' : `See all ${coming}`,
    meet: meet.map((m) => ({ host: cardOf(m.next), next: m.next })),
  };
}
const none: readonly string[] = [];
