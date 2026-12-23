import { type EventCard, EventSlug, type PublicEvent } from "@orbit/contract";
import { notFound, permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../../api";

// An event's page, read from the API on each visit (as careers/openings.ts), once per request: the page and its
// metadata share it. A draft or unknown link is the site's 404; any old link the event has had moves to its current one.
// Null when the API can't be reached, so the page says so.

const get = async (path: string) => {
  await connection();
  return fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
};

/** The event by any slug it has had, "missing" for a draft or unknown link, or null when the API can't be read. Also
 * the share image's (share/[...path]/route.ts), which answers those its own way. */
export async function readEvent(slug: string): Promise<PublicEvent | "missing" | null> {
  if (!EventSlug.safeParse(slug).success) return "missing";
  const res = await get(`/public/events/${slug}`);
  if (res?.status === 404) return "missing";
  return res?.ok ? await res.json().catch(() => null) : null;
}

export const event = cache(async (slug: string): Promise<PublicEvent | null> => {
  const e = await readEvent(slug);
  if (e === "missing") notFound();
  // ponytail: inside the page's Suspense this streams as a client-side redirect, not a 308; a 308 needs proxy.ts.
  if (e && e.slug !== slug) permanentRedirect(`/event/${e.slug}`);
  return e;
});

// What else is on this weekend in its city, without it: the first three (the boards', plan F51 W24). None when the
// read fails.
export const weekend = cache(async (e: Pick<PublicEvent, "id" | "place">): Promise<EventCard[]> => {
  const q = new URLSearchParams({ when: "weekend", ...(e.place && { city: e.place.city }) });
  const res = await get(`/public/search?${q}`);
  const r: { events?: EventCard[] } | null = res?.ok ? await res.json().catch(() => null) : null;
  return (r?.events ?? []).filter((c) => c.id !== e.id).slice(0, 3);
});

// Read with the page, so its status (Booking open, Filling fast…) is as of this request.
export const now = () => Date.now();
