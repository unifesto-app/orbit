import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { EventCard } from "@orbit/contract";
import sharp from "sharp";
import { readParams } from "./app/(home)/explore/params.ts";
import { drawExplore } from "./app/share/draw.ts";
import { exploreKey, exploreShare, SLOT_H, SLOT_W, viewNamed, viewOf } from "./app/share/rules.ts";
import { viewRead } from "./app/share/serve.ts";

// Explore's link-preview image (plan NB25 WZ6; boards WZExplore, WZExploreFew). SHARE_OUT=<dir> writes the samples.

const media = (n: number) => `https://api.heyorbit.in/media/events/0b6f8c1e-2f4a-4b7e-9c1d-3a5e7f9b1c2${n % 10}/AbCdEfGhIjKlMnOpQrSt${String(n).padStart(2, "0")}.webp`;
const card = (n: number, o: Partial<EventCard> = {}) =>
  ({ id: `e${n}`, slug: `e${n}`, title: `Event ${n}`, status: "published", wide: n % 2 ? media(n) : null, poster: media(100 + n), tone: "#493F6F", ...o }) as EventCard;
const events = (n: number) => Array.from({ length: n }, (_, i) => card(i + 1));
const view = (qs: string) => viewOf(readParams(Object.fromEntries(new URLSearchParams(qs))));

test("the address for a kind, a city and both, and back", () => {
  const cases: [string, string][] = [["category=comedy", "comedy"], ["in=Hyderabad", "in-hyderabad"], ["category=comedy&in=Hyderabad", "comedy-in-hyderabad"], ["in=navi mumbai", "in-navi-mumbai"], ["category=comedy&in=Vasco da Gama", "comedy-in-vasco-da-gama"]];
  for (const [qs, key] of cases) {
    assert.equal(exploreKey(view(qs)), key, qs);
    assert.deepEqual(viewNamed(key), view(qs), key);
    assert.match(exploreShare(view(qs), events(1))!.path, new RegExp(`^/share/explore/${key}/[0-9a-f]{10}\\.jpg$`));
  }
  for (const key of ["", "in-", "in-atlantis", "nope", "comedy-in-", "comedy-in-atlantis", "comedyx", "in-hyderabad-in-pune"]) assert.equal(viewNamed(key), null, key);
});

test("words, a day and Free share the kind-and-city view's image", () => {
  const base = exploreShare(view("category=comedy&in=Hyderabad"), events(3))!.path;
  for (const qs of ["q=improv&category=comedy&in=Hyderabad", "when=weekend&category=comedy&in=Hyderabad", "free=1&category=comedy&in=Hyderabad"])
    assert.equal(exploreShare(view(qs), events(3))!.path, base, qs);
  // The page and the route read the same thing for a view.
  assert.equal(viewRead(view("category=comedy&in=Navi Mumbai")), "/public/search?category=comedy&in=Navi+Mumbai");
  assert.equal(viewRead(view("in=Navi Mumbai")), "/public/search?when=weekend&in=Navi%20Mumbai");
});

test("plain /explore, and no pictures, have the site's image", () => {
  assert.equal(exploreShare(view(""), events(3)), null);
  assert.equal(exploreShare(view("q=improv"), events(3)), null);
  assert.equal(exploreShare(view("in=Hyderabad"), []), null);
  assert.equal(exploreShare(view("in=Hyderabad"), [card(1, { wide: null, poster: null })]), null);
});

test("0, 1, 2, 3 and 5 events: up to three slots, the 4:3 first, skipping those with no picture", () => {
  const slots = (es: EventCard[]) => exploreShare(view("in=Hyderabad"), es)?.slots.length ?? 0;
  assert.deepEqual([0, 1, 2, 3, 5].map((n) => slots(events(n))), [0, 1, 2, 3, 3]);
  const s = exploreShare(view("in=Hyderabad"), [card(1), card(2, { wide: null, poster: null }), card(3, { status: "cancelled" }), card(4), card(5)])!;
  assert.deepEqual(s.slots.map((x) => x.ratio), ["4:3", "3:4", "4:3"]); // events 1, 4 and 5
  assert.deepEqual(s.slots[0], { url: media(1), ratio: "4:3", tone: "#493F6F" });
  assert.equal(exploreShare(view("in=Hyderabad"), [card(2, { tone: "red" })])!.slots[0]!.tone, "#2A2342");
  assert.equal(s.title, "What’s on in Hyderabad");
  assert.equal(exploreShare(view("category=comedy&in=Hyderabad"), events(1))!.alt, "Comedy in Hyderabad");
  assert.deepEqual([Math.round(SLOT_W * 100) / 100, SLOT_H], [346.67, 260]);
});

test("the version changes when the three pictures change, not the fourth", () => {
  const v = (es: EventCard[]) => exploreShare(view("in=Hyderabad"), es)!.path;
  const base = v(events(4));
  assert.notEqual(v([card(9), ...events(4).slice(1)]), base);
  assert.notEqual(v([card(1, { tone: "#8E7ECF" }), ...events(4).slice(1)]), base);
  assert.equal(v([...events(3), card(9)]), base);
  assert.equal(v(events(4).map((e) => ({ ...e, title: "Renamed" }))), base);
});

test("draws three, two and one as JPEGs, without calling out", async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("data:")) return realFetch(input, init);
    calls.push(String(input));
    throw new Error("no fetch while drawing");
  };
  try {
    const pic = (w: number, h: number, bg: string) => sharp({ create: { width: w, height: h, channels: 3, background: bg } }).webp().toBuffer();
    const [wide, tall] = [await pic(1200, 900, "#8E7ECF"), await pic(900, 1200, "#BEB6E8")];
    const out = process.env.SHARE_OUT;
    if (out) mkdirSync(out, { recursive: true });
    for (const n of [3, 2, 1]) {
      const s = exploreShare(view("category=comedy&in=Hyderabad"), events(n))!;
      const jpg = await drawExplore(s, s.slots.map((x, i) => (i === 1 ? null : x.ratio === "4:3" ? wide : tall)));
      const m = await sharp(jpg).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 630], `${n}`);
      assert.ok(jpg.length < 300 * 1024, `${n}: ${jpg.length} bytes`);
      if (out) writeFileSync(path.join(out, `explore-${n}.jpg`), jpg);
    }
    assert.deepEqual(calls, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});
