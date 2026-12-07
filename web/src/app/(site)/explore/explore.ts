import type { EventCard, HostCard, PlaceCard } from "@orbit/contract";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../api";
import { type Params, query } from "./params";

// Explore's reads, from the API on each visit (as event/[slug]/event.ts). Null when the API can't be reached, so the page
// says so instead of "nothing matches".

async function read<T>(path: string): Promise<T | null> {
  await connection();
  const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  return res?.ok ? res.json().catch(() => null) : null;
}

/** Events and the hosts that match. The valid params only (params.ts), the city as `in`. Once per request (keyed on the
 * query string, as cache() compares arguments by identity): the page and its metadata share it. */
const searched = cache((qs: string) => read<{ events: EventCard[]; hosts: HostCard[] }>(`/public/search?${qs}`));
export const search = (p: Params) => searched(query(p));

/** Places to play, in the city if one is picked. Once per request too, keyed on the city ("" for none). */
const placed = cache((city: string) => read<{ places: PlaceCard[] }>(`/public/places${city ? `?${new URLSearchParams({ in: city })}` : ""}`));
export const places = (city: string | undefined) => placed(city ?? "");
