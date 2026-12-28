import { allCities, categories, type CategorySlug, LANGUAGES, type LanguageSlug, MAX_QUERY, WHEN, type WhenChip } from "@orbit/contract";

// Explore's URL: what it reads, the links that change one part of it, and the heading for what it shows. Anything that
// isn't valid is dropped, so the API only ever gets what it takes. Pure, so explore.test.ts runs it on Node.

export type Params = { q?: string; when?: WhenChip; free?: true; category?: CategorySlug; language?: LanguageSlug; in?: string };
type Raw = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** A city's own name from any case, or undefined when it isn't one of ours. */
export const cityNamed = (v: string | null | undefined) => {
  const n = v?.trim().toLowerCase();
  return n ? allCities.find((c) => c.name.toLowerCase() === n)?.name : undefined;
};

export function readParams(raw: Raw): Params {
  const q = one(raw.q)?.replaceAll("\0", "").trim().slice(0, MAX_QUERY);
  const when = WHEN.find((w) => w.id === one(raw.when))?.id;
  const category = categories.find((c) => c.slug === one(raw.category))?.slug;
  const language = LANGUAGES.find((l) => l.slug === one(raw.language))?.slug;
  const city = cityNamed(one(raw.in));
  return { ...(q && { q }), ...(when && { when }), ...(one(raw.free) === "1" && { free: true as const }), ...(category && { category }), ...(language && { language }), ...(city && { in: city }) };
}

/** The query string, in one order, without the empty parts ("" when there are none). */
export function query(p: Params): string {
  const s = new URLSearchParams();
  if (p.q) s.set("q", p.q);
  if (p.when) s.set("when", p.when);
  if (p.free) s.set("free", "1");
  if (p.category) s.set("category", p.category);
  if (p.language) s.set("language", p.language);
  if (p.in) s.set("in", p.in);
  return s.toString();
}

/** /explore with some parts changed (undefined drops one). */
export const exploreHref = (p: Params, change: Partial<Record<keyof Params, unknown>>) => {
  const qs = query({ ...p, ...change } as Params);
  return qs ? `/explore?${qs}` : "/explore";
};

/** Whether anything narrows the list: then Explore shows one results grid instead of This weekend and Places. */
export const narrowed = (p: Params) => !!(p.q || p.when || p.free || p.category || p.language);

/** "Comedy, in Telugu, this weekend", "Free, next 7 days", or "Results" for a plain query. */
export function heading(p: Params): string {
  const language = LANGUAGES.find((l) => l.slug === p.language)?.label;
  const parts = [categories.find((c) => c.slug === p.category)?.label, p.free && "Free", language && `In ${language}`, WHEN.find((w) => w.id === p.when)?.label].filter(
    (x): x is string => !!x,
  );
  return parts.length ? parts.map((x, i) => (i ? x[0]!.toLowerCase() + x.slice(1) : x)).join(", ") : "Results";
}

// What search reads of a view (8 Dec 2026): a category and a city make a page of their own ("Comedy in Hyderabad"), with
// its own canonical, title and description; the words, the day, Free and the language are ways of looking at one, and point to it.
export const DESCRIPTION = "What’s on this weekend, by category and city, and places to play by the hour, on Orbit.";

/** The canonical path, the title (the root adds " · Orbit") and the description for a view. */
export function seo(p: Params): { canonical: string; title: string; description: string } {
  const label = categories.find((c) => c.slug === p.category)?.label;
  const city = p.in;
  if (!label && !city) return { canonical: "/explore", title: "Explore", description: DESCRIPTION };
  return {
    canonical: exploreHref({ category: p.category, in: city }, {}),
    title: label ? (city ? `${label} in ${city}` : label) : `What’s on in ${city}`,
    description: `Dates, places and ticket prices for ${label?.toLowerCase() ?? "events"}${city ? ` in ${city}` : ""}, on Orbit.`,
  };
}
