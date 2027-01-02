// What Home reads (APP54): what's coming up near the place and then everywhere (GET /public/discover), who hosts it, and
// whether the last read got through. The screen draws from this, and so does every section on it.
import type { EventCard } from '@orbit/contract';
import { useEffect, useMemo } from 'react';

import { usePromoted } from '../content';
import { type Event, eventsApi, homeKept, type Host, hostsOf, toEvent, whereOf } from '../events';
import { useKept } from '../kept';
import { answered } from '../launch';
import { refreshPlace, usePlace } from '../place';
import { api, picksAsked, useDemo, usePicks, useShown, useTickets, useTicketsOnFocus } from '../session';
import { useNow } from '../useNow';
import { eventLabel } from '../labels';
import { eventStatus } from '../status';
import { nearIs } from '../widgets/host';
import { toCome } from './passes';

const none: EventCard[] = [];

export function useHome() {
  const now = useNow();
  const place = usePlace(); // the place chosen on the location screen, if any
  useEffect(() => {
    refreshPlace(); // once a launch, only if location is already allowed (src/place.ts)
  }, []);
  const where = whereOf(place);
  // For you this week is asked for just before discover, whose answer waits for it a little, so the page lands once and is
  // never swapped under a finger (src/picks.ts).
  const picks = usePicks(where);
  const demo = useDemo(); // a review account's lists are others: signing in reads them again
  // keep: a new place never blanks the page. With no signal, what was last loaded for this place (src/kept.ts).
  const page = useKept(JSON.stringify([where, demo]), async () => (await Promise.all([eventsApi(api).discover(where), picksAsked()]))[0], { keep: true, as: homeKept(where) });
  useEffect(() => {
    if (!page.loading) answered('home'); // the launch parts onto it now
  }, [page.loading]);

  useTicketsOnFocus();
  const tickets = useTickets().data;
  const shown = useShown(); // without the 21+ ones for someone under 21
  const lists = page.data;
  const near = useMemo(() => shown(lists?.near ?? none), [lists, shown]);
  const far = useMemo(() => shown(lists?.elsewhere ?? none), [lists, shown]);
  useEffect(() => {
    if (lists) nearIs(near); // the widgets' near you this week
  }, [lists, near]);

  // With nothing near to come, or no place, the page is about everywhere and each event says its city.
  const anyNear = near.some((c) => toCome(c, now));
  const events = useMemo(() => (anyNear ? near : [...near, ...far]).map((c) => toEvent(c, anyNear)), [anyNear, near, far]);
  const hosts = useMemo(() => new Map(hostsOf([...near, ...far, ...(tickets?.upcoming ?? []).map((t) => t.event)]).map((h) => [h.id, h])), [near, far, tickets]);
  const hostOf = (e: Event): Host => hosts.get(e.hostId)!;
  // Theirs: an event's ticket, by the event. And the events staff marked Promoted (Galaxy's App content), while they can be
  // booked and aren't theirs.
  const mine = useMemo(() => new Map((tickets?.upcoming ?? []).filter((t) => t.status === 'confirmed').map((t) => [t.event.id, t])), [tickets]);
  const marked = usePromoted();
  const promoted = (e: Event) => !mine.has(e.id) && eventLabel({ promoted: marked.has(e.slug) || marked.has(e.id) }, hostOf(e), eventStatus(e, now), now) === 'Promoted';
  return { now, place, page, picks, tickets, mine, events, everywhere: !anyNear, hostOf, promoted };
}
export type Home = ReturnType<typeof useHome>;
