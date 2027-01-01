import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventCard, PlaceCard } from "@orbit/contract";
import { entries } from "./app/sitemap-entries.ts";

// The sitemap's pages from the API's lists (WEB55: every venue too).

const S = "https://heyorbit.in";
const NOW = Date.parse("2027-01-01T12:00:00Z");
const event = (slug: string, host: string, x: Partial<EventCard> = {}) => ({ slug, host: { slug: host }, visibility: "public", category: "comedy", place: { city: "Hyderabad" }, poster: null, wide: null, startsAt: "2027-01-02T12:00:00Z", ...x }) as EventCard;
const place = (slug: string) => ({ slug }) as PlaceCard;
const urls = (e: EventCard[], p: PlaceCard[]) => entries(e, p, NOW).map((x) => x.url);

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
  assert.deepEqual(entries(events, [], NOW)[3], { url: `${S}/event/a`, changeFrequency: "daily", priority: 0.6, images: ["https://m/p?w=1&amp;h=2"] });
});

test("either list alone, or neither", () => {
  assert.deepEqual(entries([], [place("arena")], NOW), [{ url: `${S}/h/arena`, changeFrequency: "weekly", priority: 0.5 }]);
  assert.equal(urls([event("a", "attic")], []).at(-1), `${S}/h/attic`);
  assert.deepEqual(entries([], [], NOW), []);
});

test("a kind with nothing this week has no view of its own yet; its event is listed", () => {
  const later = event("later", "attic", { category: "hackathons", startsAt: "2027-01-12T12:00:00Z", place: null });
  assert.deepEqual(urls([later], []), [`${S}/event/later`, `${S}/h/attic`]);
});
