import type { EventCard, HostCard } from "@orbit/contract";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../api";
import { exploreData } from "./data";
import { onDay, type Params, query } from "./params";

// Explore's search, from the API on each visit (as event/[slug]/event.ts); the browse lists are data.ts. Null when the
// API can't be reached, so the page says so instead of "nothing matches".

async function read<T>(path: string): Promise<T | null> {
  await connection();
  const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  return res?.ok ? res.json().catch(() => null) : null;
}

/** Events and the hosts that match. The valid params only (params.ts), the city as `in`. Once per request (keyed on the
 * query string, as cache() compares arguments by identity): the page and its metadata share it. */
const searched = cache((qs: string) => read<{ events: EventCard[]; total?: number; hosts: HostCard[] }>(`/public/search?${qs}`));
/** A day's view keeps only that day's events (params.ts onDay), whichever API answered. */
export const search = async (p: Params) => {
  const r = await searched(query(p));
  return r && onDay(r, p, Date.now());
};

/** What a kind's, a city's or both's view shows (rules.ts exploreView), for its share image: the reads the page draws
 * from, so on that view it's no second one. Null when they failed. Also the share image's (share/[...path]/route.ts). */
export const onView = async (view: Params): Promise<EventCard[] | null> =>
  view.category ? ((await search(view))?.events ?? null) : view.in ? (await exploreData(view.in)).weekend : [];
