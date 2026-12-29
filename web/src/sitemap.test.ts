import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventCard, PlaceCard } from "@orbit/contract";
import { entries } from "./app/sitemap-entries.ts";

// The sitemap's pages from the API's lists (WEB55: every venue too).

const S = "https://heyorbit.in";
const event = (slug: string, host: string, x: Partial<EventCard> = {}) => ({ slug, host: { slug: host }, visibility: "public", category: "comedy", place: { city: "Hyderabad" }, poster: null, wide: null, ...x }) as EventCard;
const place = (slug: string) => ({ slug }) as PlaceCard;
const urls = (e: EventCard[], p: PlaceCard[]) => entries(e, p).map((x) => x.url);

test("views, events, then hosts and venues, each once; & escaped", () => {
  const events = [event("a", "attic", { poster: "https://m/p?w=1&h=2" }), event("b", "turf"), event("c", "secret", { visibility: "unlisted" as EventCard["visibility"] })];
  assert.deepEqual(urls(events, [place("turf"), place("arena"), place("arena")]), [
    `${S}/explore?category=comedy`,
    `${S}/explore?in=Hyderabad`,
    `${S}/explore?category=comedy&amp;in=Hyderabad`,
    `${S}/event/a`,
    `${S}/event/b`,
    `${S}/h/attic`,
    `${S}/h/turf`,
    `${S}/h/arena`,
  ]);
  assert.deepEqual(entries(events, [])[3], { url: `${S}/event/a`, changeFrequency: "daily", priority: 0.6, images: ["https://m/p?w=1&amp;h=2"] });
});

test("either list alone, or neither", () => {
  assert.deepEqual(entries([], [place("arena")]), [{ url: `${S}/h/arena`, changeFrequency: "weekly", priority: 0.5 }]);
  assert.equal(urls([event("a", "attic")], []).at(-1), `${S}/h/attic`);
  assert.deepEqual(entries([], []), []);
});
