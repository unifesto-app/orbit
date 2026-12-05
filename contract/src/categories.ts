// Orbit's categories, fixed in code (Galaxy flow), one per event (Discover decision 12). No alcohol or nightlife.
// The Discover flow's tiles, in its order (owner, 19 Nov 2026: "The eight tiles"; ten since 26 Nov with Workshops and Run clubs): Jams is
// jamming sessions to start; Events holds everything else, band gigs included (Discover 24). The category decides
// one-tap Fests, Loved it and slots (Discover 21). api/drizzle/0014_eight_tiles.sql moved stored events off the old
// slugs (music to jams; workshops, film and startups to events). Owner, 26 Nov 2026: workshops and run clubs go on
// Orbit as their own kinds, so ten tiles; Workshops is a tile again and no longer moves to Events. Events stays last,
// the catch-all.
// The slug is what URLs and the API carry; the label is what people read; the words are what search also finds it by (F37).
export const categories = [
  { slug: "comedy", label: "Comedy", words: ["stand-up", "standup", "open mic", "improv"] },
  { slug: "jams", label: "Jams", words: ["jam", "jamming", "acoustic"] },
  { slug: "meetups", label: "Meetups", words: ["meetup", "community", "networking"] },
  { slug: "hackathons", label: "Hackathons", words: ["hackathon", "buildathon", "hack"] },
  { slug: "fests", label: "Fests", words: ["fest", "festival", "garba", "dandiya", "navratri"] },
  { slug: "workshops", label: "Workshops", words: ["workshop", "masterclass"] },
  { slug: "gaming", label: "Gaming", words: ["gaming", "esports", "lan", "ps5"] },
  { slug: "sports", label: "Sports", words: ["turf", "football", "cricket", "badminton", "pickleball", "tournament"] },
  { slug: "run-clubs", label: "Run clubs", words: ["run", "running", "walk", "cycling"] },
  { slug: "events", label: "Events", words: ["talk", "expo", "conference", "summit"] },
] as const;

/** Where an old category went (for anything saved before the eight tiles, such as a phone's picked interests). */
export const movedCategory: Record<string, CategorySlug> = { music: "jams", film: "events", startups: "events" };

export type CategorySlug = (typeof categories)[number]["slug"];

/** The categories one search word finds: the word starts the label, one of its words, or a part of one (split on spaces
 * and hyphens), so "sports" doesn't find Gaming through "esports" (F37). The API's /public/search and the app's Search
 * tab both use this. Queries are split on spaces first, so "open mic" finds Comedy through "open" and "mic" each. */
export const categoriesFor = (word: string): CategorySlug[] => {
  const w = word.toLowerCase();
  return categories
    .filter((c) =>
      [c.label, ...c.words].some((t) => {
        const s = t.toLowerCase();
        return [s, ...s.split(/[\s-]+/)].some((p) => p.startsWith(w));
      }),
    )
    .map((c) => c.slug);
};
