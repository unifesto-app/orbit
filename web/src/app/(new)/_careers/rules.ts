import { OPENING_KINDS, type OpeningCard, type OpeningPage } from "@orbit/contract";

// How Careers and an opening read what staff wrote in Galaxy. Pure, so careers-rules.test.ts runs it on Node.

// Grouped by city (owner, 22 Nov 2026: "group the careers page by city"): the city is what Where says before its first
// comma ("Pune, mostly from home" is Pune; "Remote in India" is its own group). Cities A to Z, so none reads as first in
// line; roles A to Z within each. Spellings that differ only in case or punctuation ("Pune", "pune") are one city, shown
// as first spelled; a city whose name makes no link id (all punctuation) gets "city-2" and the like, so every jump and
// heading stays its own.
export type City = { city: string; id: string; roles: OpeningCard[] };
export const cityOf = (place: string) => place.split(",")[0]!.trim() || place;
const slug = (s: string) => s.toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
export function byCity(list: readonly OpeningCard[]): City[] {
  const groups = new Map<string, { city: string; roles: OpeningCard[] }>();
  for (const o of list) {
    const city = cityOf(o.place);
    const key = slug(city) || city;
    const group = groups.get(key) ?? { city, roles: [] };
    group.roles.push(o);
    groups.set(key, group);
  }
  const az = (a: string, b: string) => a.localeCompare(b, "en-IN");
  return [...groups.values()]
    .sort((a, b) => az(a.city, b.city))
    .map((g, i) => ({ city: g.city, id: slug(g.city) || `city-${i + 1}`, roles: g.roles.sort((a, b) => az(a.title, b.title)) }));
}

/** A jump to each city once there are more than a screen shows: drawn with five, and not with three. */
export const jumps = (cities: readonly City[]) => cities.length > 3;

/** The title without the city said beside it: "Venue Partnerships, Hyderabad" in Hyderabad is "Venue Partnerships". */
export const titleIn = (title: string, city: string) => (title.endsWith(`, ${city}`) && title.length > city.length + 2 ? title.slice(0, -city.length - 2) : title);

const outOf = (place: string, city: string) => (place.startsWith(`${city}, `) ? place.slice(city.length + 2) : place === city ? "" : place);
const say = (parts: (string | undefined)[], more?: string) => [parts.filter(Boolean).join(", "), more].filter(Boolean).join(". ");

/** Under a role in its city's list: "Community, mostly from home. Internship" */
export const roleLine = (o: OpeningCard, city: string) => say([o.team, outOf(o.place, city)], OPENING_KINDS[o.kind]);

/** Under the place on its own page: "Partnerships, Full-time. ₹6 to 8 lakh a year" */
export const factsLine = (o: Pick<OpeningPage, "team" | "kind" | "pay">) => say([o.team, OPENING_KINDS[o.kind]], o.pay);

/** Staff's text, a paragraph to each run of lines. */
export const paragraphs = (about: string) => about.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** A long title, or one with a word too wide for a phone, is drawn a size down. */
export const long = (title: string) => [...title].length > 22 || Math.max(...title.split(/[\s-]+/).map((w) => [...w].length)) > 13;
