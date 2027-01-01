import type { BigEvent, EventCard, Loved, LovedItem, PlaceCard, PublicSlots } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { API_URL } from "../api";
import { byDay } from "./byday";
import { floorEvents } from "./floor-rows";
import { placeCard, rotate, venueRow } from "./slots";

// Home's reads. Home is the busiest page and the API serves the apps too, so they're kept in this server for a minute
// and refreshed behind the scenes, not made on every view; kept this long, the lists are part of the page Next
// prerenders, in its first HTML rather than a moment after it. The clock is read in here too: Date.now() in a
// prerendered component fails the build, or makes the page stream its lists, and the page jumps (PageSpeed: layout
// shift 0.236). The reads (W4, W5, W8, W13) go in one Promise.allSettled, so a failed read empties only its own section.
// The build has no API, so it prerenders the empty sections; the first view after a deploy starts the refresh and the
// views after it get the real lists.
export async function homeData() {
  "use cache";
  // Each value is at Next's limit for prerendering: stale under 30, revalidate 0 or expire under 300 makes Home stream
  // its lists again, and the page jumps.
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  // Each section's read and its shaping in one promise, so an odd body empties only that section.
  // ponytail: /public/search caps at the 50 soonest, so a week with more than 50 listings comes up short on its later
  // days; a day filter on /public/search lifts that (plan F48).
  const [week, big, play, loved] = await Promise.allSettled([
    read("/public/search?when=week", (r: { events?: EventCard[] }) => ({ days: byDay(r.events ?? [], now), count: r.events?.length ?? 0, floor: floorEvents(r.events ?? []) })),
    read("/public/big", (r: { events?: BigEvent[] }) => r.events?.slice(0, 3) ?? []), // the board's three until WEB65 draws four
    playRead(now),
    read("/public/loved", (r: Loved) => r.items?.slice(0, 5) ?? []), // the board's five (loved.module.css colours them)
  ]);
  const { days, count, floor } = settled(week, { days: byDay([], now), count: 0, floor: [] });
  return {
    now,
    week: days,
    weekCount: count, // as read, so 50 at most (floor-rows.ts says "50+")
    floor,
    big: settled(big, [] as BigEvent[]),
    play: settled(play, []),
    loved: settled(loved, [] as LovedItem[]),
  };
}

/** A read and its shaping; a failure is logged and rejects, for allSettled. */
export async function read<B, T>(path: string, shape: (body: B) => T): Promise<T> {
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return shape((await res.json()) as B);
  } catch (reason) {
    console.error(`Read ${path} failed`, reason);
    throw reason;
  }
}

export const settled = <T>(r: PromiseSettledResult<T>, empty: T) => (r.status === "fulfilled" ? r.value : empty);

const same = <T>(body: T) => body;

// Play by the hour (W5): today's 6 of every venue (A to Z, all of India), each with its next free 1-hour starts (else
// its next day's), the 3 soonest kept. A venue that fails to read drops out on its own.
// ponytail: 6 probed and one extra day each, so a day whose 6 are all full or shut shows no Play, and a venue full today
// and shut tomorrow drops out; probe more, or add a "next free start" read to the API, if that shows.
async function playRead(now: number) {
  const places = await read("/public/places", (r: { places: PlaceCard[] }) => r.places);
  const venues = await Promise.all(
    rotate(places, now).map((p) => venueRow(p, (q) => read(`/public/venues/${p.id}/slots${q}`, same<PublicSlots>), now).catch(() => null)),
  );
  return venues
    .filter((v) => v !== null)
    .sort((a, b) => Date.parse(a.starts[0]!.at) - Date.parse(b.starts[0]!.at))
    .slice(0, 3);
}

/** The venue page's More places to play (WEB51): the 3 nearest others, each with its price; one that fails to read drops
 * out. Kept a minute, as Home's reads. */
export async function nearby(id: string, lat: number, lng: number) {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const places = await read(`/public/places?lat=${lat}&lng=${lng}`, (r: { places: PlaceCard[] }) => r.places.filter((p) => p.id !== id).slice(0, 3));
  const cards = await Promise.all(places.map((p) => read(`/public/venues/${p.id}/slots`, (r: PublicSlots) => placeCard(p, r.stations)).catch(() => null)));
  return cards.filter((c) => c !== null);
}
