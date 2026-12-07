import type { EventCard } from "@orbit/contract";
import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { API_URL } from "./api";
import { query, readParams } from "./(site)/explore/params";
import { SITE } from "./site";

// The site's pages, then every listed public event and its host. Each opening's own page is found from /careers. Dates
// are the day each last changed. Read on each request (connection()), never at build time, when there's no API: under
// cacheComponents a sitemap that fetched without it would be frozen at build with whatever that read found.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [
    { url: SITE, lastModified: "2026-12-07", changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/explore`, lastModified: "2026-12-07", changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/terms`, lastModified: "2026-12-04", changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacy`, lastModified: "2026-12-06", changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/careers`, lastModified: "2026-11-22", changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE}/for-hosts`, lastModified: "2026-12-07", changeFrequency: "monthly", priority: 0.6 },
    ...(await listed()),
  ];
}

// An Explore view search can index (8 Dec 2026), its URL built as its canonical is (params.ts), so the two match.
const explore = (qs: string) => ({ url: xml(`${SITE}/explore?${qs}`), changeFrequency: "daily" as const, priority: 0.7 });

// Next writes <loc> as given (checked 8 Dec 2026, next 16.4.6), and a bare & makes the whole sitemap invalid XML.
const xml = (url: string) => url.replaceAll("&", "&amp;");

// From /public/discover, 100 a list at most; a failed read leaves only the pages above. Each category and city with a
// public event, and each category in a city, is an Explore view with something on; an empty one would be noindexed.
async function listed(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const res = await fetch(`${API_URL}/public/discover`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  const r: { near?: EventCard[]; elsewhere?: EventCard[] } | null = res?.ok ? await res.json().catch(() => null) : null;
  const events = [...(r?.near ?? []).slice(0, 100), ...(r?.elsewhere ?? []).slice(0, 100)].filter((e) => e.visibility === "public");
  const hosts = [...new Set(events.map((e) => e.host.slug))];
  const views = new Set<string>();
  for (const e of events) {
    const p = readParams({ category: e.category ?? undefined, in: e.place?.city });
    if (p.category) views.add(query({ category: p.category }));
    if (p.in) views.add(query({ in: p.in }));
    if (p.category && p.in) views.add(query(p));
  }
  return [
    ...[...views].map(explore),
    ...events.map((e) => {
      const image = e.poster ?? e.wide;
      return { url: `${SITE}/event/${e.slug}`, changeFrequency: "daily" as const, priority: 0.6, ...(image && { images: [xml(image)] }) };
    }),
    ...hosts.map((slug) => ({ url: `${SITE}/h/${slug}`, changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
