import type { EventCard, PlaceCard } from "@orbit/contract";
import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { API_URL } from "./api";
import { SITE } from "./site";
import { entries } from "./sitemap-entries";

// The site's pages, then every listed public event and its host, and every venue. Each opening's own page is found from
// /careers. Dates are the day each last changed. Read on each request (connection()), never at build time, when there's no API: under
// cacheComponents a sitemap that fetched without it would be frozen at build with whatever that read found.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [
    { url: SITE, lastModified: "2026-12-24", changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/explore`, lastModified: "2027-01-02", changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/terms`, lastModified: "2026-12-04", changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacy`, lastModified: "2026-12-24", changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/careers`, lastModified: "2026-11-22", changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE}/for-hosts`, lastModified: "2026-12-07", changeFrequency: "monthly", priority: 0.6 },
    ...(await listed()),
  ];
}

// From /public/discover, 100 a list at most, and /public/places, the first 100 venues by name. A failed read
// leaves out only its own pages.
// ponytail: the API caps places at 100; page it when there are more venues.
async function listed(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [found, venues] = await Promise.all([
    read<{ near?: EventCard[]; elsewhere?: EventCard[] }>("/public/discover"),
    read<{ places?: PlaceCard[] }>("/public/places"),
  ]);
  return entries([...(found?.near ?? []).slice(0, 100), ...(found?.elsewhere ?? []).slice(0, 100)], venues?.places ?? [], Date.now());
}

async function read<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  return res?.ok ? await res.json().catch(() => null) : null;
}
