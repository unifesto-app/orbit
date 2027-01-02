// What Home reads (APP54): what's coming up near the place and then everywhere (GET /public/discover), who hosts it, and
// whether the last read got through. The screen draws from this, and so does every section on it.
import type { EventCard, HostCard, PlaceCard } from '@orbit/contract';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { usePromoted } from '../content';
import { type Event, eventsApi, homeKept, type Host, hostsOf, knownKm, toEvent, toHost, whereKept, whereOf } from '../events';
import { keptAt, useKept } from '../kept';
import { fromWords } from '../keptRules';
import { answered } from '../launch';
import { whatsOnOf } from '../location/cities';
import { whatsOnIs } from '../location/whatsOn';
import { refreshPlace, useSettledPlace } from '../place';
import type { Picture } from '../look/Photo';
import { api, picksAsked, useAccount, useDemo, useLovedIds, usePicks, useShown, useSlots, useTickets, useTicketsOnFocus } from '../session';
import { useNow } from '../useNow';
import { eventLabel } from '../labels';
import { eventStatus } from '../status';
import { nearIs } from '../widgets/host';
import { thanksOf } from '../tickets';
import { afterOf } from './after';
import { useThanked } from './thanked';
import { forgetMissed, landed, notLanded, useMissed } from './landed';
import { toCome } from './passes';
import { type Plan, plansOf } from './plans';
import { isFresh } from './sections';

const none: EventCard[] = [];
const noPlaces: PlaceCard[] = [];
const noEvents: Event[] = [];
const initialsOf = (h: HostCard) => toHost(h).initials;

/** A picture as an event's card has it: its 4:3 one, its poster, or its host's initials. */
const cardPicture = (e: EventCard): Picture => ({ source: e.wide ? { uri: e.wide } : e.poster ? { uri: e.poster } : null, shape: e.wide ? 'wide' : 'tall', initials: initialsOf(e.host) });

export function useHome() {
  const now = useNow();
  const place = useSettledPlace(); // the place chosen on the location screen, if any
  useEffect(() => {
    refreshPlace(); // once a launch, only if location is already allowed (src/place.ts)
  }, []);
  const where = whereOf(place);
  // For you this week is asked for just before discover, whose answer waits for it a little, so the page lands once and is
  // never swapped under a finger (src/picks.ts).
  const picks = usePicks(where);
  const demo = useDemo(); // a review account's lists are others: signing in reads them again
  // keep: a new place never blanks the page. With no signal, what was last loaded for this place (src/kept.ts).
  const read = async () => {
    const [r] = await Promise.all([eventsApi(api).discover(where), picksAsked()]);
    if (r.ok) landed(place);
    // The phone's own copy is drawn only when there was no answer, never after a refusal (src/keptRules.ts).
    else if (r.status !== 0 || !keptAt(homeKept(where))) notLanded(place);
    return r;
  };
  const page = useKept(JSON.stringify([where, demo]), read, { keep: true, as: homeKept(where) });
  const missed = useMissed();
  useFocusEffect(useCallback(() => forgetMissed, [])); // said once: gone by the next time they look
  useEffect(() => {
    if (!page.loading) answered('home'); // the launch parts onto it now
  }, [page.loading]);

  // Places to play (GET /public/places), nearest first.
  const placeList = useKept(JSON.stringify([where, demo]), () => eventsApi(api).places(where), { keep: true, as: `places|${whereKept(where)}` });
  const places = placeList.data?.places ?? noPlaces;
  // Free hours go by: read again once they're too old to say, while the page is up and when it's come back to.
  const freshPlaces = !placeList.offline && isFresh(placeList.asOf, now);
  const again = !!placeList.asOf && !freshPlaces && !placeList.loading && !placeList.error;
  const readPlaces = placeList.reload;
  useEffect(() => {
    if (again) readPlaces();
  }, [again, readPlaces]);
  // A refusal isn't asked about again while they look, only when they come back.
  const refused = useRef(false);
  useEffect(() => {
    refused.current = !!placeList.error;
  }, [placeList.error]);
  useFocusEffect(useCallback(() => void (refused.current && readPlaces()), [readPlaces]));
  const who = useAccount()?.id;
  const thanked = useThanked(who);
  const loved = useLovedIds();

  useTicketsOnFocus();
  const tickets = useTickets().data;
  const slots = useSlots().data;
  const plans = plansOf(tickets?.upcoming ?? [], slots ?? [], now); // what they're going to, soonest first
  const shown = useShown(); // without the 21+ ones for someone under 21
  const lists = page.data;
  const near = useMemo(() => shown(lists?.near ?? none), [lists, shown]);
  const far = useMemo(() => shown(lists?.elsewhere ?? none), [lists, shown]);
  useEffect(() => {
    if (lists) nearIs(near); // the widgets' near you this week
  }, [lists, near]);
  // What each city has on, for the Location panel: only from an answer that's good now, never the phone's own copy.
  const on = useMemo(() => (lists && !page.offline && !page.error ? whatsOnOf(lists) : null), [lists, page.offline, page.error]);
  useEffect(() => whatsOnIs(on), [on]);

  // With nothing near to come, or no place, the page is about everywhere and each event says its city.
  const anyNear = near.some((c) => toCome(c, now));
  const events = useMemo(() => (anyNear ? near : [...near, ...far]).map((c) => toEvent(c, anyNear)), [anyNear, near, far]);
  const hosts = useMemo(() => new Map(hostsOf([...near, ...far, ...(tickets?.upcoming ?? []).map((t) => t.event)]).map((h) => [h.id, h])), [near, far, tickets]);
  const hostOf = (e: Event): Host => hosts.get(e.hostId)!;
  const cards = useMemo(() => new Map([...near, ...far].map((c) => [c.host.id, c.host])), [near, far]);
  const cardOf = (e: Event): HostCard => cards.get(e.hostId)!;
  // Theirs: an event's ticket, by the event. And the events staff marked Promoted (Galaxy's App content), while they can be
  // booked and aren't theirs.
  const mine = useMemo(() => new Map((tickets?.upcoming ?? []).filter((t) => t.status === 'confirmed').map((t) => [t.event.id, t])), [tickets]);
  const marked = usePromoted();
  const promoted = (e: Event) => !mine.has(e.id) && eventLabel({ promoted: marked.has(e.slug) || marked.has(e.id) }, hostOf(e), eventStatus(e, now), now) === 'Promoted';
  // The one line over the stack, for when it isn't simply what's on near them now.
  const says = page.offline
    ? `No signal, so this is from ${fromWords(page.offline, now)}.`
    : missed
      ? `${missed.place} didn’t load. This is ${missed.now}.`
      : page.error && lists
        ? page.asOf
          ? `Orbit didn’t answer, so this is from ${fromWords(page.asOf, now)}.`
          : place && !anyNear && `${place.area} didn’t load. Showing everywhere.`
        : lists && place && !page.loading && !anyNear && events.length
          ? `Nothing near ${place.area} yet. Showing everywhere.`
          : undefined;
  // What the page knows of somewhere they're going: a slot's place to play has its banner and how far it is.
  const venueOf = (p: Plan) => (p.slot ? places.find((x) => x.id === p.slot.venue.id) : undefined);
  const planPicture = (p: Plan): Picture => {
    if (p.event) return cardPicture(p.event);
    const banner = venueOf(p)?.banner;
    return { source: banner ? { uri: banner } : null, shape: 'wide', initials: initialsOf(p.slot.venue) };
  };
  const planKm = (p: Plan) => {
    const km = p.event ? [...near, ...far].find((c) => c.id === p.event.id)?.distanceKm : venueOf(p)?.distanceKm;
    return km !== undefined && knownKm(km) ? km : undefined;
  };
  // Last night's, to say thanks for: with no signal the past isn't read, so there's none.
  const went = who ? afterOf(thanksOf(tickets, now), thanked.seen, loved, thanked.here, now) : undefined;
  const after = went && who ? { event: went, who, picture: cardPicture(went) } : undefined;
  const allowed = (c: EventCard) => shown([c]).length > 0;
  // Your hosts' events are theirs wherever they are, so the ones far off are there for that section alone.
  const afar = useMemo(() => (anyNear ? far.map((c) => toEvent(c, false)) : noEvents), [anyNear, far]);
  return { after, allowed, afar, says: says || undefined, plans, planPicture, planKm, places, now, place, page, picks, tickets, mine, events, everywhere: !anyNear, hostOf, cardOf, promoted, freshPlaces };
}
export type Home = ReturnType<typeof useHome>;
