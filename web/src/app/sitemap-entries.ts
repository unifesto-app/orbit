import { type EventCard, type PlaceCard, span } from "@orbit/contract";
import type { MetadataRoute } from "next";
import { query, readParams } from "./(new)/_explore/params.ts";
import { SITE } from "./site.ts";

// The sitemap's pages from the API's lists (sitemap.ts), pure so sitemap.test.ts runs it on Node.

// An Explore view search can index (8 Dec 2026), its URL built as its canonical is (params.ts), so the two match.
const explore = (qs: string) => ({ url: xml(`${SITE}/explore?${qs}`), changeFrequency: "daily" as const, priority: 0.7 });

// Next writes <loc> as given (checked 8 Dec 2026, next 16.4.6), and a bare & makes the whole sitemap invalid XML.
const xml = (url: string) => url.replaceAll("&", "&amp;");

/** Each category and city with a public event this week, and each category in a city, is an Explore view with something on (an
 * empty one would be noindexed); then the events, then their hosts and every venue, each once. */
export function entries(listed: EventCard[], places: PlaceCard[], now: number): MetadataRoute.Sitemap {
  const events = listed.filter((e) => e.visibility === "public");
  const hosts = [...new Set([...events.map((e) => e.host.slug), ...places.map((p) => p.slug)])];
  const views = new Set<string>();
  const [, week] = span("week", now);
  for (const e of events.filter((e) => Date.parse(e.startsAt) < week)) {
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
