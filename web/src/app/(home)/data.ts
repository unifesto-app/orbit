import type { PlaceCard, PublicSlots } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { API_URL } from "../api";
import { placeCard } from "./slots";

// The reads the pages share, from this server.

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

/** The venue page's More places to play (WEB51): the 3 nearest others, each with its price; one that fails to read drops
 * out. Kept a minute, as Home's reads. */
export async function nearby(id: string, lat: number, lng: number) {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const places = await read(`/public/places?lat=${lat}&lng=${lng}`, (r: { places: PlaceCard[] }) => r.places.filter((p) => p.id !== id).slice(0, 3));
  const cards = await Promise.all(places.map((p) => read(`/public/venues/${p.id}/slots`, (r: PublicSlots) => placeCard(p, r.stations)).catch(() => null)));
  return cards.filter((c) => c !== null);
}
