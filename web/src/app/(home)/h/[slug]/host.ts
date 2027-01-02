import { type EventCard, HostSlug, type PublicHost, type PublicSlots } from "@orbit/contract";
import { notFound, permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../../api";

// A host's page, read from the API on each visit (as event/[slug]/event.ts), once per request: the page and its metadata
// share it. The host and its events are read side by side. An unknown or private host is the site's 404; any old link
// the host has had moves to its current one. Null when the API can't be reached, so the page says so. `unread`: its events
// couldn't be, which a venue leaves out and a host's page can't do without.

export type Host = { h: PublicHost; upcoming: EventCard[]; past: EventCard[]; unread: boolean };

const get = async (path: string) => {
  await connection();
  return fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
};

/** The host by any slug it has had, "missing" for a private or unknown link, or null when the API can't be read. Also
 * the share image's (share/[...path]/route.ts), which answers those its own way. */
export async function readHost(slug: string): Promise<PublicHost | "missing" | null> {
  if (!HostSlug.safeParse(slug).success) return "missing";
  const res = await get(`/public/hosts/${slug}`);
  if (res?.status === 404) return "missing";
  return res?.ok ? await res.json().catch(() => null) : null;
}

/** A venue's free slots on one India day (none given: the opening now, or today's); "missing" when it isn't taking
 * bookings, null when the API can't be read. Once per request, as `host`: the page, its picker and its metadata share it,
 * and each action, a request of its own, reads afresh. */
export const readSlots = cache(async (hostId: string, day?: string): Promise<PublicSlots | "missing" | null> => {
  const res = await get(`/public/venues/${hostId}/slots${day ? `?day=${day}` : ""}`);
  if (res?.status === 404) return "missing";
  return res?.ok ? await res.json().catch(() => null) : null;
});

export const host = cache(async (slug: string): Promise<Host | null> => {
  const [h, evRes] = await Promise.all([readHost(slug), HostSlug.safeParse(slug).success ? get(`/public/hosts/${slug}/events`) : null]);
  if (h === "missing") notFound();
  if (!h) return null;
  // ponytail: inside the page's Suspense this streams as a client-side redirect, not a 308; a 308 needs proxy.ts.
  if (h.slug !== slug) permanentRedirect(`/h/${h.slug}`);
  const ev: { upcoming?: EventCard[]; past?: EventCard[] } | null = evRes?.ok ? await evRes.json().catch(() => null) : null;
  return { h, upcoming: ev?.upcoming ?? [], past: ev?.past ?? [], unread: !ev };
});
