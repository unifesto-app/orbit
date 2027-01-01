import { allCities, categories, type CategorySlug, dayWindow, type EventCard, LANGUAGES, type LanguageSlug, MAX_QUERY, SEARCH_EVENTS, WHEN, type WhenChip } from "@orbit/contract";

// Explore's URL: what it reads, the links that change one part of it, and the heading for what it shows. Anything that
// isn't valid is dropped, so the API only ever gets what it takes. Pure, so explore.test.ts runs it on Node.

export type Params = { q?: string; when?: WhenChip; day?: string; free?: true; category?: CategorySlug; language?: LanguageSlug; in?: string };
type Raw = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** A city's own name from any case, or undefined when it isn't one of ours. */
export const cityNamed = (v: string | null | undefined) => {
  const n = v?.trim().toLowerCase();
  return n ? allCities.find((c) => c.name.toLowerCase() === n)?.name : undefined;
};

export function readParams(raw: Raw): Params {
  const q = one(raw.q)?.replaceAll("\0", "").trim().slice(0, MAX_QUERY);
  const d = one(raw.day);
  const day = d && dayWindow(d, 0) ? d : undefined;
  // A day wins over When, as in the API; and an API from before `day` would narrow by a When sent with it.
  const when = day ? undefined : WHEN.find((w) => w.id === one(raw.when))?.id;
  const category = categories.find((c) => c.slug === one(raw.category))?.slug;
  const language = LANGUAGES.find((l) => l.slug === one(raw.language))?.slug;
  const city = cityNamed(one(raw.in));
  return { ...(q && { q }), ...(when && { when }), ...(day && { day }), ...(one(raw.free) === "1" && { free: true as const }), ...(category && { category }), ...(language && { language }), ...(city && { in: city }) };
}

/** The query string, in one order, without the empty parts ("" when there are none). */
export function query(p: Params): string {
  const s = new URLSearchParams();
  if (p.q) s.set("q", p.q);
  if (p.day) s.set("day", p.day);
  else if (p.when) s.set("when", p.when);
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
export const narrowed = (p: Params) => !!(p.q || p.when || p.day || p.free || p.category || p.language);

// "Saturday 2 January", from parts: some ICU versions put a comma after the weekday. UTC, as the day is already India's.
const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
export const dayName = (day: string) => {
  const of = Object.fromEntries(DATE.formatToParts(Date.parse(day)).map((x) => [x.type, x.value]));
  return `${of.weekday} ${of.day} ${of.month}`;
};

/** "Comedy, in Telugu, this weekend", "Free, Saturday 2 January", or "Results" for a plain query. */
export function heading(p: Params): string {
  const language = LANGUAGES.find((l) => l.slug === p.language)?.label;
  const parts = [categories.find((c) => c.slug === p.category)?.label, p.free && "Free", language && `In ${language}`, WHEN.find((w) => w.id === p.when)?.label].filter(
    (x): x is string => !!x,
  );
  const words = parts.map((x, i) => (i ? x[0]!.toLowerCase() + x.slice(1) : x));
  if (p.day) words.push(dayName(p.day)); // last, so its capital stays
  return words.length ? words.join(", ") : "Results";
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

/** The heading when a search found nothing: a day's view names its day, and one gone by has no "yet". */
export function noMatch(p: Params, now: number): string {
  const window = p.day ? dayWindow(p.day, now) : null;
  if (!window) return "Nothing matches yet";
  return `Nothing matches on ${dayName(p.day!)}${window[0] < window[1] ? " yet" : ""}`;
}

/** What search shows of an answer. Web and API deploy in either order, and an API from before `day` ignores it and sends
 * everything upcoming, so a day's view keeps that day's events, by the API's rule, and drops `total`, which an older API
 * counts over every day. The list may be short when such an answer came back at its cap, with more behind it, before the
 * day was out, or when a series' earlier date stood in for the day's.
 * Null (the page says it can't load) when a short list would be counted by the words' heading, or read as nothing on. */
export function onDay<R extends { events: EventCard[]; total?: number }>(r: R, p: Params, now: number): R | null {
  const window = p.day ? dayWindow(p.day, now) : null;
  if (!window) return r;
  const [from, to] = window;
  const midnight = to - 86_400_000;
  const { total, ...rest } = r;
  const events = r.events.filter((e) => {
    const start = Date.parse(e.startsAt);
    // Began earlier: only today's (from is then now, past midnight), while it runs.
    return from < to && start < to && (start >= midnight || (from > midnight && Date.parse(e.endsAt) > now));
  });
  // A total that is the list's own length: exactly the cap, and no more behind it.
  const capped = r.events.length >= SEARCH_EVENTS && total !== r.events.length && Date.parse(r.events.at(-1)!.startsAt) < to;
  const short = from < to && r.events.some((e) => !events.includes(e) && (capped || (!!e.series && Date.parse(e.startsAt) < midnight)));
  if (short && (p.q || !events.length)) return null;
  return { ...rest, events } as R;
}
