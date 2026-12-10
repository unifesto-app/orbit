import type { EventCard, PlaceCard } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { API_URL } from "../../api";

// Explore's browse lists (plan F48 W15), as Home's data.ts: kept a minute in this server, keyed on the city only, the
// clock read in here so the When row's dates and the cards' status agree with the lists. A failed read is null, so the
// page says it can't load rather than "nothing on"; that answer is kept for a second, not a minute, so the next visit
// after the API is back reads again (today's /explore reads on every visit).
export async function exploreData(city: string | undefined) {
  "use cache";
  const now = Date.now();
  const inCity = city ? `in=${encodeURIComponent(city)}` : "";
  const [weekend, places] = await Promise.allSettled([
    read(`/public/search?when=weekend${inCity && `&${inCity}`}`, (r: { events?: EventCard[] }) => r.events ?? []),
    read(`/public/places${inCity && `?${inCity}`}`, (r: { places?: PlaceCard[] }) => r.places ?? []),
  ]);
  if (weekend.status === "rejected" || places.status === "rejected") cacheLife("seconds");
  else cacheLife({ stale: 30, revalidate: 60, expire: 300 }); // Home's values (data.ts says why)
  return {
    now,
    weekend: weekend.status === "fulfilled" ? weekend.value : null,
    places: places.status === "fulfilled" ? places.value : null,
  };
}

async function read<B, T>(path: string, shape: (body: B) => T): Promise<T> {
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return shape((await res.json()) as B);
  } catch (reason) {
    console.error(`Explore: ${path} failed`, reason);
    throw reason;
  }
}
