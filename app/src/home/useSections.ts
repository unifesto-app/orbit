// What's under Home's stack (APP54 S19): which sections there are, and what's in each once the stack and the ones above it
// have taken theirs. Nothing shows twice (sections.ts).
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { MIN_PICKS } from '@orbit/contract';

import { useFeatured } from '../content';
import { type Event, toEvent, toHost } from '../events';
import { followsNow, useInterestsStatus, useSession } from '../session';
import { toCome } from './passes';
import { daysAfter, ENOUGH, forYou, holdPlaces, hostsToMeet, isQuiet, nightsOf, partOfDay, placesNear } from './sections';
import { type Gone, useGone } from './useGone';
import type { Home } from './useHome';

const MANY = 100; // the lists stop there, so there may be more

/** `stacked` are the events in the stack, and `first` when its first one starts. `posters`: how many of your hosts' stand
 * side by side. */
export function useSections({ events, mine, picks, allowed, everywhere, now, place, places, hostOf, cardOf }: Home, stacked: ReadonlySet<string>, first: number | undefined, posters: number) {
  const me = useSession();
  const shown = new Set([...stacked, ...mine.keys()]); // what they have a ticket for is in the pocket
  const follows = me?.follows ?? none;
  const liked = me?.interests ?? none;
  const asked = useInterestsStatus() === 'ready';
  // Whether they're only starting is settled as they come to the page, so following a third never moves it under a finger.
  const [starting, setStarting] = useState(() => followsNow().length < ENOUGH);
  useFocusEffect(useCallback(() => setStarting(followsNow().length < ENOUGH), []));

  const part = partOfDay(first, now);
  const near = placesNear(places, everywhere, place ? (place.source === 'pick' ? place.area : place.city) : undefined);
  const nights = nightsOf(events, follows, shown, now, posters);
  // Theirs, in the API's own order (src/picks.ts), only while the page is about near them, as that's what it ranks.
  const { gone, hide, undo } = useGone();
  const ranked = holdPlaces((everywhere ? [] : picks.ranked).filter((p) => allowed(p.event)).map((p) => ({ event: toEvent(p.event, true), host: toHost(p.event.host), why: p.why })), gone);
  const mineNext = forYou(ranked, new Set([...shown, ...nights.map((e) => e.id)]), MIN_PICKS, now);
  const above = new Set([...shown, ...nights.map((e) => e.id), ...mineNext.map((p) => p.event.id)]);
  const slide = useFeatured().find((f) => f.kind === 'image');
  const meet = hostsToMeet(events, follows, new Set(places.map((p) => p.id)), above, now);
  const taken = new Set([...above, ...(meet[0] ? [meet[0].next.id] : [])]);
  // What isn't for them is left out of these too, and of nothing else on the page.
  const kept = (e: Event) => !picks.on || (!picks.hidden.events.includes(e.id) && !picks.hidden.hosts.includes(e.hostId));
  const days = daysAfter(events.filter(kept), taken, liked, now);
  const coming = events.filter((e) => toCome(e, now)).length;
  const quiet = !everywhere && isQuiet(events, now);
  const row = (event: Event) => ({ event, host: hostOf(event) });
  return {
    part, places: near, starting, follows, slide,
    forYou: mineNext, hidden: picks.hidden, hides: picks.on, gone, undo,
    hide: (g: Omit<Gone, 'at'>) => hide({ ...g, at: ranked.findIndex((p) => p.event.id === g.pick.event.id) }),
    // Asked once, and never before the API has said whether they answered already.
    asks: me !== null && asked && me.interests === undefined,
    nights: nights.map(row),
    days: days.map(row),
    daysTitle: quiet ? 'Coming up near you' : `After ${part}`,
    seeAll: quiet ? 'See everything on Orbit' : coming >= MANY ? 'See all' : `See all ${coming}`,
    meet: meet.map((m) => ({ host: cardOf(m.next), next: m.next })),
  };
}
const none: readonly string[] = [];
