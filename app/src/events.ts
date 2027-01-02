// Events and hosts as the screens draw them, and the public reads that fill them (Orbit API /public, Discover flow;
// slice 1, 25 Nov 2026). Pure, so events.test.ts runs it on Node; screens pass it `api` from session.ts.
import { type CategorySlug, cutoffAt, type EventCard, type EventDetails, type EventLanguage, type EventPerson, formatPrice, hiddenFrom, type HostCard, type KindCounts, type LanguageSlug, type PersonCard, type PlaceCard, type PublicEvent, type PublicFestItem, type PublicPerson, type RefundCutoff, untilWords, type WhenChip } from '@orbit/contract';
import type { ImageSourcePropType } from 'react-native';

import type { Tier } from './detail';
import { remember } from './account/seen.ts';
import { kindLabel, markOf } from './hosts.ts';
import type { makeApi, Result } from './api.ts';
import type { PlanEvent, PlanHost, Place } from './home/layout';
import type { MediaItem } from './media';
import { indiaDay, indiaWhen, statusEvent } from './status.ts';
import type { StatusEvent } from './status';

export type Wide = { source: ImageSourcePropType; edge: string };
export type Host = PlanHost & {
  slug: string; // the link: /host/<slug>
  name: string;
  initials: string;
  bg: string;
  fg: string;
  about: string; // the one line on cards
  kind: string; // "Comedy group", under Hosted by
  bio: string; // the host page's About
  followers: number; // shown from 10 (Discover decision 16)
  lovedBy?: number; // people who tapped Loved it on any of its events, once each; never shown (src/labels.ts)
  verified: boolean; // Orbit staff's call (Hosts flow)
  banner?: Wide;
};
// Seats, sale dates, a waitlist or a cancellation give the event its status (src/status.ts).
export type Event = PlanEvent &
  Omit<StatusEvent, 'startsAt' | 'announced' | 'pricePaise' | 'tiers'> & {
  slug: string; // the link: /event/<slug>
  title: string;
  category: CategorySlug; // one per event (Discover decision 12)
  when: string; // pre-formatted in India time until real timestamps reach the UI
  repeats?: string; // only for a series, e.g. "Every Sunday" (Discover decision 15)
  pricePaise: number; // 0 = free
  poster: MediaItem; // 3:4
  wide?: Wide; // 4:3, for the carousel
  // The colour of the poster its page shows (the 4:3 when there is one), sampled once at upload like `edge`: its most
  // common vivid colour, or its dominant one when it has almost none. It tints that page's cards.
  tone: string;
  venue: { name: string; address: string };
  city?: string; // none for an online one
  km?: number; // how far, when the API was told where they are
  about: string;
  tiers?: Tier[]; // ticket types, when there's more than one; pricePaise is then the card's price
  agenda?: { time: string; item: string }[]; // the event's slots, in order, shown when When is tapped
  faq?: { q: string; a: string }[];
  terms?: string[]; // the host's own terms for this event, shown above the usual ones (defaultTerms)
  vibes?: string[]; // "What it's like" tags after the category (orbit-pm X13)
  interested?: number; // how many tapped I'm interested, as the page was read
  lineup?: EventPerson[]; // its people, in order, each with the role staff typed (orbit-pm X14)
  festItems?: PublicFestItem[]; // a fest's insides, in order (X14)
  // Its kind's details (its category's keys), hackathon team count and acts, from its full read only. `inRoom` and its age
  // come on cards too (an API from before APP17 sends the age on the full read alone).
  details?: EventDetails;
  minAge?: 18 | 21 | null;
  refundCutoffHours?: RefundCutoff; // EVENT21; an API from before it: left out, read as 1 day
  languages?: EventLanguage[]; // none said, or an API from before APP22: left out
  teams?: number | null;
  acts?: Host[];
  inRoom?: boolean;
};

// The terms every event's Terms & Conditions ends with, on refunds by the event's own cut-off (EVENT21). They follow the Booking and Money flows: one QR per booking
// admitting everyone on it, refunds per booking, a cancelled event refunded in full.
// ponytail: placeholder wording until Orbit's own terms are written.
const refundTerm = (e: Pick<Event, 'startsAt' | 'refundCutoffHours'>, host: string) =>
  `You can ask for a refund until the event starts. ${host} decides until ${untilWords(cutoffAt(e))}, then Orbit does. Orbit also decides if ${host} hasn’t answered in 3 days. The booking fee isn’t refunded. `;
export const defaultTerms = (e: Pick<Event, 'startsAt' | 'refundCutoffHours' | 'pricePaise' | 'tiers'>, host: string) => [
  'Your ticket admits everyone booked on it. Show its QR code at the door.',
  'Tickets can’t be resold. The host may refuse entry on a ticket that has been.',
  `${[e, ...(e.tiers ?? [])].some((t) => t.pricePaise > 0) ? refundTerm(e, host) : ''}If the host cancels the event, you get your money back in full.`,
  'The host may refuse entry to anyone who breaks the venue’s rules or the host’s code of conduct.',
  'The event may be photographed or filmed.',
];
// Anyone on an event's page: a speaker, a guest, a judge. 1:1 photos come later; the monogram stands in.
export type Person = {
  id: string;
  name: string;
  initials: string;
  bg: string;
  fg: string;
  headline: string; // one line under the name
  bio: string;
  links: { label: string; url: string }[];
};

// A host card as the screens draw a host. The host page reads the full PublicHost for its About and followers.
export function toHost(c: HostCard): Host {
  const m = markOf(c);
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    ...m,
    area: c.city ?? '',
    about: `${kindLabel(c.kind)}${c.city ? ` · ${c.city}` : ''}`,
    kind: kindLabel(c.kind),
    bio: '',
    followers: 0,
    verified: c.verified,
    joined: '',
  };
}

// A place to play (GET /public/places) as a host: its tile and area from the API; near within 25 km like discover's,
// or left to the area list with no point.
export const toPlace = (c: PlaceCard): Host & { tile: CategorySlug } => ({
  ...toHost(c),
  area: c.area,
  about: `${c.tile === 'gaming' ? 'Gaming' : 'Sports'} · ${c.stations} · ${c.area}`, // so typed search finds "gaming", "turf" or "badminton" (src/search.ts)
  tile: c.tile,
  ...(c.distanceKm !== null && { near: c.distanceKm <= 25 }),
});

// An agenda slot's time in India: "7:30 PM" on a one-day event, "Sat 9:00 AM" when it spans days.
const slot = (at: string, sameDay: boolean) => indiaWhen(at).replace(sameDay ? /^.* · / : /^(\w+) \d+ \w+ · /, sameDay ? '' : '$1 ');

// The copy the phone keeps says 25 for near and 26 for not, never how far (src/keptRules.ts), so neither is shown as a distance.
export const knownKm = (km: number | null): km is number => km !== null && km !== 25 && km !== 26;

// `near` is whether discover put it near you (Home's plan reads it instead of an area list).
export function toEvent(c: EventCard | PublicEvent, near?: boolean): Event {
  const t = c.tiers;
  const full = c as Partial<PublicEvent>;
  const { capacity, left, salesOpen, salesClose } = statusEvent(c); // the same sums the website's page uses
  // Sold out with a waitlist is the API's word, over these sums: they count a type whose sales ended with seats unsold as
  // seats left, and would offer Book.
  const waitlist = c.waitlist === true;
  return {
    id: c.id,
    slug: c.slug,
    hostId: c.host.id,
    title: c.title,
    category: (c.category ?? 'events') as CategorySlug,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    announced: c.publishedAt ?? c.startsAt,
    when: indiaWhen(c.startsAt),
    area: c.place?.area ?? 'Online',
    venue: c.place ? { name: c.place.venue, address: c.place.address } : { name: 'Online', address: '' },
    ...(c.place?.city && { city: c.place.city }),
    ...(knownKm(c.distanceKm) && { km: c.distanceKm }),
    cancelled: c.status === 'cancelled',
    // ponytail: null (a published event with no tickets) reads as free; the API can't publish one, so it's only a guard.
    pricePaise: c.pricePaise ?? 0,
    ...(capacity !== undefined && { capacity, left }),
    ...(waitlist && { waitlist, left: 0 }),
    ...(salesOpen && { salesOpen }),
    ...(salesClose && { salesClose }),
    ...(t.length > 1 && { tiers: t.map((x) => ({ name: x.name, pricePaise: x.pricePaise, soldOut: waitlist || (x.left !== null && x.left <= 0) })) }),
    poster: { source: { uri: c.poster ?? '' }, ratio: '3:4' },
    ...(c.wide && { wide: { source: { uri: c.wide }, edge: c.wideEdge ?? c.tone ?? markOf(c.host).bg } }),
    tone: c.tone ?? markOf(c.host).bg,
    about: full.about ?? '',
    ...(full.agenda?.length && { agenda: full.agenda.map((a) => ({ time: slot(a.at, indiaDay(c.startsAt) === indiaDay(c.endsAt)), item: a.item })) }),
    ...(full.faq?.length && { faq: full.faq }),
    ...(full.terms?.length && { terms: full.terms }),
    ...(full.vibes?.length && { vibes: full.vibes }),
    ...(full.interested !== undefined && { interested: full.interested }),
    ...(full.people?.length && { lineup: full.people }),
    ...(full.festItems?.length && { festItems: full.festItems }),
    ...(c.minAge !== undefined && { minAge: c.minAge }),
    ...(c.languages?.length && { languages: c.languages }),
    ...(c.refundCutoffHours && { refundCutoffHours: c.refundCutoffHours }),
    ...(full.details && { details: full.details, teams: full.teams ?? null }),
    ...(full.acts && { acts: full.acts.map(toHost) }),
    inRoom: c.inRoom,
    ...(near !== undefined && { near }),
  };
}

/** A list of events without the 21+ ones, for someone signed in who's under 21 (Discover d19, APP17). Everywhere events are
 * found, as it's drawn: what was read is kept across a sign-in. Never on their own tickets, history or Loved it. */
export const shownTo = <E extends { minAge?: number | null }>(list: readonly E[], me: Parameters<typeof hiddenFrom>[1], now: number): E[] =>
  list.filter((e) => !hiddenFrom(e, me, now));
/** The age said where a 21+ event is listed or shared; an 18+ one's is on its page only. */
export const ageTag = (e: { minAge?: number | null }) => (e.minAge === 21 ? '21+' : undefined);
/** An event's line in the phone's share sheet, over its link. */
export const shareLine = (e: Pick<Event, 'title' | 'when' | 'area' | 'pricePaise' | 'minAge'>) =>
  [e.title, e.when, e.area, formatPrice(e.pricePaise), ageTag(e)].filter(Boolean).join(' · ');

// The hosts of some events, once each.
export const hostsOf = (cards: readonly EventCard[]): Host[] => [...new Map(cards.map((c) => [c.host.id, toHost(c.host)])).values()];

// Where the viewer is, for the API: the phone's position when the place has one (inside India, as the API checks),
// else its city.
export type Where = { lat?: number; lng?: number; city?: string };
export function whereOf(p: Place | null): Where {
  if (!p) return {};
  // A picked city, or a position with no neighbourhood, has the city's name in `area` and the state in `city`.
  const city = p.source === 'pick' || (p.state && p.city === p.state) ? p.area : p.city;
  const inIndia = p.lat !== undefined && p.lng !== undefined && p.lat >= 6 && p.lat <= 37.5 && p.lng >= 68 && p.lng <= 97.5;
  return { ...(inIndia && { lat: p.lat, lng: p.lng }), ...(city && { city }) };
}

/** Where, as an answer is kept on the phone under it: the city's name, never the position (src/place.ts). */
export const whereKept = (w: Where) => w.city ?? (w.lat === undefined ? '' : 'here');
/** What Home's list is kept on the phone under. */
export const homeKept = (w: Where) => `discover|${whereKept(w)}`;

export type Filters = { q: string; when?: WhenChip; free: boolean; category?: CategorySlug; language?: LanguageSlug };
const query = (o: Record<string, string | number | boolean | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '' && v !== false) s.set(k, String(v));
  return s.toString() ? `?${s}` : '';
};

type Api = Pick<ReturnType<typeof makeApi>, 'call'>;
// What a public read returned is remembered for the Saved screens and the list sheet (src/account/seen.ts).
const keep = async <T>(read: Promise<Result<T>>, cards: (d: T) => EventCard[]) => {
  const r = await read;
  if (r.ok) remember(cards(r.data));
  return r;
};
// Public reads: `call`, never `authed`, so a visitor's read can't touch (or end) a session.
export function eventsApi(api: Api) {
  return {
    discover: (w: Where) =>
      keep(api.call<{ near: EventCard[]; elsewhere: EventCard[] }>('GET', `/public/discover${query(w)}`), (d) => [...d.near, ...d.elsewhere]),
    search: (f: Filters, w: Where) =>
      keep(
        api.call<{ events: EventCard[]; hosts: HostCard[]; people?: PersonCard[] }>('GET', `/public/search${query({ q: f.q.trim(), when: f.when, free: f.free, category: f.category, language: f.language, ...w })}`),
        (d) => d.events,
      ),
    event: (slug: string) => keep(api.call<PublicEvent>('GET', `/public/events/${encodeURIComponent(slug)}`), (d) => [d]),
    places: (w: Where) => api.call<{ places: PlaceCard[] }>('GET', `/public/places${query({ lat: w.lat, lng: w.lng })}`),
    kinds: (w: Where) => api.call<KindCounts>('GET', `/public/kinds${query(w)}`),
    person: (id: string) => api.call<PublicPerson>('GET', `/public/people/${encodeURIComponent(id)}`),
    hostEvents: (slug: string) =>
      keep(api.call<{ upcoming: EventCard[]; past: EventCard[] }>('GET', `/public/hosts/${encodeURIComponent(slug)}/events`), (d) => [...d.upcoming, ...d.past]),
  };
}
