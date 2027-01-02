import type { EventCard, PublicEvent } from "@orbit/contract";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../api";
import { event } from "../../(home)/event/[slug]/event";

// The Event page's reads: the event as today's page reads it, then what else its host has coming (the shape
// (home)/h/[slug]/host.ts reads). Once per request.

export async function upcoming(hostSlug: string): Promise<EventCard[]> {
  await connection();
  const res = await fetch(`${API_URL}/public/hosts/${hostSlug}/events`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  const r: { upcoming?: EventCard[] } | null = res?.ok ? await res.json().catch(() => null) : null;
  return r?.upcoming ?? [];
}

/** Null when the event can't be read. Its host's dates are empty when they can't be, and on a link-only event. */
export const eventPage = cache(async (slug: string): Promise<{ e: PublicEvent; hostEvents: EventCard[] } | null> => {
  const e = await event(slug);
  return e && { e, hostEvents: e.visibility === "public" ? await upcoming(e.host.slug) : [] };
});
