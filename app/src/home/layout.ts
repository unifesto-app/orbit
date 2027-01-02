// Where someone is and who's looking, as Home and the location screen have them. Pure, so place.test.ts runs it on Node.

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
