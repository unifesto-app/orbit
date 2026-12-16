import { type EventCard, HostSlug, type PublicHost } from "@orbit/contract";
import { notFound, permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { API_URL } from "../../../api";

// A host's page, read from the API on each visit (as event/[slug]/event.ts), once per request: the page and its metadata
// share it. The host and its events are read side by side. An unknown or private host is the site's 404; any old link
// the host has had moves to its current one. Null when the API can't be reached, so the page says so; events that fail
// to read leave their sections out.

export type Host = { h: PublicHost; upcoming: EventCard[]; past: EventCard[] };

const get = async (path: string) => {
  await connection();
  return fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
};

export const host = cache(async (slug: string): Promise<Host | null> => {
  if (!HostSlug.safeParse(slug).success) notFound();
  const [res, evRes] = await Promise.all([get(`/public/hosts/${slug}`), get(`/public/hosts/${slug}/events`)]);
  if (res?.status === 404) notFound();
  const h: PublicHost | null = res?.ok ? await res.json().catch(() => null) : null;
  if (!h) return null;
  // ponytail: inside the page's Suspense this streams as a client-side redirect, not a 308; a 308 needs proxy.ts.
  if (h.slug !== slug) permanentRedirect(`/h/${h.slug}`);
  const ev: { upcoming?: EventCard[]; past?: EventCard[] } | null = evRes?.ok ? await evRes.json().catch(() => null) : null;
  return { h, upcoming: ev?.upcoming ?? [], past: ev?.past ?? [] };
});
