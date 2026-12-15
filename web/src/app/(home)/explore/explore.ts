import type { EventCard, HostCard } from "@orbit/contract";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../api";
import { type Params, query } from "./params";

// Explore's search, from the API on each visit (as event/[slug]/event.ts); the browse lists are data.ts. Null when the
// API can't be reached, so the page says so instead of "nothing matches".

async function read<T>(path: string): Promise<T | null> {
  await connection();
  const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  return res?.ok ? res.json().catch(() => null) : null;
}

/** Events and the hosts that match. The valid params only (params.ts), the city as `in`. Once per request (keyed on the
 * query string, as cache() compares arguments by identity): the page and its metadata share it. */
const searched = cache((qs: string) => read<{ events: EventCard[]; hosts: HostCard[] }>(`/public/search?${qs}`));
export const search = (p: Params) => searched(query(p));
