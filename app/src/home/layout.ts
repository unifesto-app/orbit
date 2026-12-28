// What Home shows, from who is looking and what's on. Pure, so it runs on Node in layout.test.ts;
// src/app/index.tsx only draws what this returns. Rules: the Discover flow doc and the picked
// Home B boards on the Orbit canvas (owner, 15 Nov 2026).
import { MIN_PICKS, type Slide as Featured } from '@orbit/contract';

// source: "gps" when found from the phone's position, "pick" when chosen from the city list (src/app/location.tsx).
// `state` is a picked city's state or the geocoder's region; older saved places have none.
// lat and lng come with a position found from the phone: the API's near is within 25 km of it (src/events.ts whereOf).
export type Place = { area: string; city: string; state?: string; nearAreas: readonly string[]; source?: 'gps' | 'pick'; lat?: number; lng?: number };
// The fields of expo-location's LocationGeocodedAddress this reads.
export type Address = { district: string | null; city: string | null; subregion: string | null; region: string | null };

// Where location stands for Orbit, from expo-location's permission (locationStatus in src/place.ts): 'ask' while the
// phone's prompt can still come up (never asked; Android also after one no), 'blocked' once only Settings can.
export function locationStatusOf(p: { granted: boolean; status: string; canAskAgain: boolean }): 'ask' | 'on' | 'blocked' {
  return p.granted ? 'on' : p.status === 'undetermined' || p.canAskAgain ? 'ask' : 'blocked';
}

// What the phone's geocoder calls a spot, as Home's two lines: the neighbourhood over its city ("Gachibowli",
// "Hyderabad"). With no neighbourhood the city leads over its state, the same shape as a picked city. Never the same
// name twice: "Hyderabad, Hyderabad" reads as a bug (the web's rule too).
export function placeName(a: Address): { area: string; city: string; state?: string } | null {
  const city = a.city || a.subregion || '';
  const area = a.district || city;
  if (!area) return null;
  return { area, city: [city, a.region].find((name) => name && name !== area) ?? '', ...(a.region && { state: a.region }) };
}

export type Viewer = {
  signedIn: boolean;
  initial?: string;
  follows: readonly string[]; // host ids
  place: Place | null;
  tickets?: readonly { eventId: string; label: string; id?: string }[]; // the viewer's upcoming bookings; `id` opens the ticket
  interests?: readonly string[]; // category slugs picked on Account › Interests; unset until picked or skipped
  interestsRead?: boolean; // the API's picks have landed for this sign-in (orbit-pm X13); until then they aren't known
};
// `near`: discover's call (within 25 km, or online), which wins over the area list when it's there.
export type PlanEvent = { id: string; slug?: string; endsAt?: string; hostId: string; area: string; startsAt: string; announced: string; category?: string; wide?: unknown; near?: boolean };
// tile: a place to play's. `near`: a place to play's distance from GET /public/places (src/events.ts toPlace).
export type PlanHost = { id: string; slug?: string; area: string; joined: string; banner?: unknown; tile?: string; near?: boolean };
// `custom`: Orbit's own image slide from Galaxy's App content (owner, 19 Nov 2026: "also add custom ads in carousel").
export type Slide<E, H> = { kind: 'event'; event: E } | { kind: 'host'; host: H } | { kind: 'custom'; custom: Featured };

const DAY = 86_400_000;
const MAX_SLIDES = 6; // owner, 15 Nov 2026: "around 6"
const MAX_ORBIT = 3;
const MAX_HOSTS = 4; // two rows of two host cards
const MAX_PLACES = 3;

// For you this week (src/picks.ts): the API's order with each event's reason, and what you hid from the near-you list.
export type HomePicks<E> = { ranked: readonly { event: E; why: string | null }[]; hidden: { events: readonly string[]; hosts: readonly string[] } };

// `promoted` says which events are marked Promoted now (isPromoted in src/rows.tsx): one leads the carousel, the next is
// the banner in the middle (`ad`). `featured` is staff's live carousel picks and image slides, in their order
// (src/content.ts, useFeatured). `hidden`: an event you hold a ticket to but wouldn't be shown (21+, src/events.ts): only
// your tickets have it. `picks` ranks the near-you list for someone the API knows well enough, and leaves out of it, and
// of nothing else, what they hid.
export function planHome<E extends PlanEvent, H extends PlanHost>(
  viewer: Viewer,
  events: readonly E[],
  hosts: readonly H[],
  now: number,
  promoted: (e: E) => boolean = () => false,
  featured: readonly Featured[] = [],
  hidden: (e: E) => boolean = () => false,
  picks?: HomePicks<E>,
) {
  // Compared as times, not strings, so mixed UTC offsets still sort right.
  // Upcoming until it ends (the API's end time, or its start with none).
  const isUpcoming = (e: PlanEvent) => (e.endsAt ? Date.parse(e.endsAt) > now : Date.parse(e.startsAt) >= now);
  const upcoming = events.filter(isUpcoming).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  // The API says which events are near (`near`); without its word, the place's area list.
  const areaNear = (area: string) => viewer.place?.nearAreas.includes(area) ?? false;
  const isNear = (e: PlanEvent) => e.near ?? areaNear(e.area);
  // A host is near with at least one near event.
  const nearHostIds = new Set(upcoming.filter((e) => e.near).map((e) => e.hostId));
  const hostNear = (h: PlanHost) => h.near ?? (nearHostIds.has(h.id) || areaNear(h.area));
  const following = viewer.signedIn && viewer.follows.length > 0;
  const followed = new Set(following ? viewer.follows : []);

  // The viewer's bookings, soonest first (shown as a Wallet-style stack, owner 15 Nov 2026).
  const booked = new Set(viewer.signedIn ? (viewer.tickets ?? []).map((t) => t.eventId) : []);
  const tickets = upcoming.filter((e) => booked.has(e.id));

  // One card per followed host, its next date; the soonest hosts first.
  const seen = new Set<string>();
  const orbit = upcoming
    .filter((e) => followed.has(e.hostId) && !booked.has(e.id) && !seen.has(e.hostId) && seen.add(e.hostId))
    .slice(0, MAX_ORBIT);

  // Orbit is open across India (owner, 20 Nov 2026), so anywhere with nothing near says so and shows everything coming up.
  const notice: 'noLocation' | 'nothingNear' | null = !viewer.place
    ? 'noLocation'
    : upcoming.some(isNear)
      ? null
      : 'nothingNear';
  const shown = new Set([...tickets.map((e) => e.id), ...orbit.map((e) => e.id)]);
  const kept = (e: E) => !picks?.hidden.events.includes(e.id) && !picks?.hidden.hosts.includes(e.hostId);
  const rest = upcoming.filter((e) => !shown.has(e.id) && kept(e));
  const open = upcoming.filter((e) => !hidden(e));

  // Nothing near or no location: everything upcoming. Otherwise this week near you, and under four of
  // those, everything upcoming near you (decision 4).
  let list: { title: 'For you this week' | 'Near you this week' | 'Coming up'; events: E[]; ranked: boolean; why: ReadonlyMap<string, string> };
  const plain = { ranked: false, why: new Map<string, string>() };
  if (notice) list = { title: 'Coming up', events: rest, ...plain };
  else {
    const near = rest.filter(isNear);
    const week = near.filter((e) => Date.parse(e.startsAt) < now + 7 * DAY);
    // What you hid still counts here, so a tap never turns the whole list into the other.
    const enough = upcoming.filter((e) => !shown.has(e.id) && isNear(e) && Date.parse(e.startsAt) < now + 7 * DAY).length >= 4;
    list = enough && week.length > 0 ? { title: 'Near you this week', events: week, ...plain } : { title: 'Coming up', events: near, ...plain };
  }
  // The kinds of event you picked (Account › Interests, or Home's ask) lead the list, each part still soonest first.
  // They were a section each ("Gaming near you"; owner, 19 Nov 2026: interest cards, "all four") until the owner merged
  // them: "merge all near you's into Near you this week".
  const liked = new Set(viewer.signedIn ? (viewer.interests ?? []) : []);
  const likes = (e: E) => !!e.category && liked.has(e.category);
  list.events = [...list.events.filter(likes), ...list.events.filter((e) => !likes(e))];

  // The API's order takes that list's place, your interests already counted in it: with enough left once your tickets and
  // orbit are out. What you hide while looking at it doesn't count against that, so a tap never swaps the whole list. An
  // event discover has too is drawn as discover's.
  const known = new Map(events.map((e) => [e.id, e]));
  const ranked = (notice ? [] : (picks?.ranked ?? [])).map((p) => ({ ...p, event: known.get(p.event.id) ?? p.event })).filter((p) => isUpcoming(p.event) && !shown.has(p.event.id));
  const forYou = ranked.filter((p) => kept(p.event));
  if (ranked.length >= MIN_PICKS && forYou.length > 0)
    list = { title: 'For you this week', events: forYou.map((p) => p.event), ranked: true, why: new Map(forYou.flatMap((p) => (p.why ? [[p.event.id, p.why] as const] : []))) };
  const listed = new Set(list.events.map((e) => e.id));

  // Places to play, booked by the hour (owner, 19 Nov 2026: "Add to Home too"): near you, or everywhere while Home shows
  // a notice, as the list. They have their own section, so they stay out of Hosts near you.
  const places = hosts.filter((h) => h.tile && (notice || hostNear(h))).slice(0, MAX_PLACES);

  // Promoted events with a 4:3 poster, near you while anything is, not ones you've booked: the first leads the carousel,
  // the second is the banner in the middle of Home (owner, 19 Nov 2026: "promotion banners", "ad banners in middle of
  // home"), so neither shows twice up there.
  const boosts = upcoming.filter((e) => e.wide && promoted(e) && !booked.has(e.id) && (notice || isNear(e)));
  const lead = boosts[0];
  // The banner is the next one no section above already shows (your orbit); the screen keeps it out of
  // the list under them. It stays in `list` here, so "All events" still knows when the list is everything.
  const ad = boosts.slice(1).find((e) => !shown.has(e.id));

  // Hosts near you: up to three to follow, then ones the viewer already follows (owner, 15 Nov 2026), four at most.
  const near = hosts.filter((h) => !h.tile && hostNear(h));
  const nearHosts = [...near.filter((h) => !followed.has(h.id)).slice(0, 3), ...near.filter((h) => followed.has(h.id))].slice(0, MAX_HOSTS);

  return {
    tickets,
    orbit,
    near: notice === null, // whether Places to play is near you
    // Home asks once, signed in, until interests are picked or skipped; never before the API's picks are read (a failed
    // read leaves it hidden rather than asking someone who already answered).
    askInterests: viewer.signedIn && viewer.interestsRead === true && viewer.interests === undefined,
    notice,
    list,
    places,
    hosts: nearHosts,
    hostsFirst: !following, // "Start your orbit" leads until the viewer follows someone
    // The end of Home (owner, 15 Nov 2026): every upcoming event, everywhere. Skipped when the list above already is that.
    all: notice || open.every((e) => listed.has(e.id)) ? [] : open,
    slides: pickSlides(open.filter((e) => e !== ad), hosts, followed, following, notice === null, isNear, hostNear, lead, featured),
    lead, // the carousel's paid slide: the only one marked Promoted there
    ad,
  };
}

// The carousel only shows things with a 4:3 visual: an event's landscape poster ("Book ticket") or a host's
// banner ("View events"). Following hosts: their newest events, plus new hosts near you to follow (owner, 15 Nov 2026:
// "add some view events"). Otherwise the newest events and hosts near you, or anywhere when nothing is near.
// Newest = announced (events) or joined (hosts).
// A promoted event leads (owner, 19 Nov 2026: "promotion banners", the promoted slide picked), following or not. One
// at most. Then staff's featured slides in their order (owner, 19 Nov 2026: "featured", "Lead Home's carousel"),
// anywhere, unlabelled: a pick shows only while its event is coming up with a 4:3 poster, or its host has a banner.
// Then the usual picks. Nothing twice, six slides in all.
function pickSlides<E extends PlanEvent, H extends PlanHost>(
  upcoming: readonly E[],
  hosts: readonly H[],
  followed: ReadonlySet<string>,
  following: boolean,
  hasNear: boolean,
  isNear: (e: PlanEvent) => boolean,
  hostNear: (h: PlanHost) => boolean,
  lead: E | undefined,
  featured: readonly Featured[],
): Slide<E, H>[] {
  const picked = featured.flatMap((f): Slide<E, H>[] => {
    if (f.kind === 'image') return [{ kind: 'custom', custom: f }];
    const [, page, id] = (f.href ?? '').split('/');
    // A pick's link carries the slug (`id` only when it has none).
    const event = page === 'event' ? upcoming.find((e) => (e.slug ?? e.id) === id && e.wide) : undefined;
    const host = page === 'host' ? hosts.find((h) => (h.slug ?? h.id) === id && h.banner) : undefined;
    return event ? [{ kind: 'event', event }] : host ? [{ kind: 'host', host }] : [];
  });
  const rest = pickRest(upcoming.filter((e) => e !== lead), hosts, followed, following, hasNear, isNear, hostNear);
  const seen = new Set<unknown>();
  const once = (s: Slide<E, H>) => {
    const key = s.kind === 'event' ? s.event : s.kind === 'host' ? s.host : s.custom;
    return !seen.has(key) && !!seen.add(key);
  };
  return [...(lead ? [{ kind: 'event' as const, event: lead }] : []), ...picked, ...rest].filter(once).slice(0, MAX_SLIDES);
}

function pickRest<E extends PlanEvent, H extends PlanHost>(
  upcoming: readonly E[],
  hosts: readonly H[],
  followed: ReadonlySet<string>,
  following: boolean,
  hasNear: boolean,
  isNear: (e: PlanEvent) => boolean,
  hostNear: (h: PlanHost) => boolean,
): Slide<E, H>[] {
  const events = upcoming.filter((e) => e.wide).map((e) => ({ slide: { kind: 'event', event: e } as const, at: e.announced, near: isNear(e), hostId: e.hostId }));
  const hostSlides = hosts
    .filter((h) => h.banner && !followed.has(h.id))
    .map((h) => ({ slide: { kind: 'host', host: h } as const, at: h.joined, near: hostNear(h) }));
  const nearOnly = <T extends { near: boolean }>(items: T[]) => items.filter((s) => !hasNear || s.near);

  const fromOrbit = events.filter((s) => followed.has(s.hostId));
  const pool = following && fromOrbit.length ? [...fromOrbit, ...nearOnly(hostSlides)] : nearOnly([...events, ...hostSlides]);
  return pool.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_SLIDES).map((s) => s.slide);
}
