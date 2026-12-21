import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { PublicEvent } from "@orbit/contract";
import sharp from "sharp";
import { API_URL } from "./app/api.ts";
import { forget, type Kind, serve } from "./app/share/serve.ts";
import { CACHE, eventShare, mediaPath, versionOf } from "./app/share/rules.ts";

// /share/<kind>/<key>/<version>.jpg (plan NB25 WZ3): what each answer is and how long it may be kept, with the API
// stubbed. The drawing itself is share.test.ts's.

const WIDE = "https://api.heyorbit.in/media/events/0b6f8c1e-2f4a-4b7e-9c1d-3a5e7f9b1c2d/AbCdEfGhIjKlMnOpQrStUv.webp";
const ev = (o: Partial<Record<keyof PublicEvent, unknown>> = {}) =>
  ({
    id: "e1", slug: "improv-night", title: "Improv night", startsAt: "2026-12-12T14:30:00Z", about: "Bring a friend.", status: "published",
    visibility: "public", place: { venue: "The Attic", city: "Hyderabad" }, tiers: [{ pricePaise: 29900 }], wide: WIDE, poster: null, ...o,
  }) as PublicEvent;

let events: Record<string, PublicEvent | "down"> = {};
let media: Buffer | "down" | "garbage" = "down";
let calls: string[] = [];
const realFetch = globalThis.fetch;

before(async () => {
  const webp = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#493F6F" } }).webp().toBuffer();
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("data:")) return realFetch(input, init); // Satori's layout engine
    calls.push(url.slice(API_URL.length));
    const m = /^\/public\/events\/([^/]+)$/.exec(url.slice(API_URL.length));
    if (m) {
      const e = events[m[1]!];
      if (e === "down") throw new TypeError("fetch failed");
      return e ? Response.json(e) : Response.json({ error: "notFound" }, { status: 404 });
    }
    if (url.startsWith(`${API_URL}/media/`)) {
      if (media === "down") return new Response("", { status: 500 });
      return new Response(new Uint8Array(media === "garbage" ? Buffer.from("not a picture") : webp));
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  media = webp;
});
after(() => void (globalThis.fetch = realFetch));
beforeEach(() => {
  forget();
  calls = [];
  events = { "improv-night": ev() };
});

const path = (e: PublicEvent) => eventShare(e).path.split("/").slice(2); // ["event", slug, "<version>.jpg"]
const size = async (res: Response) => {
  const m = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
  return [m.format, m.width, m.height];
};

test("the version in an address, and uploads only", () => {
  assert.equal(versionOf("0123456789.jpg"), "0123456789");
  for (const f of ["0123456789.png", "012345678.jpg", "0123456789a.jpg", "ABCDEF0123.jpg", "x.jpg"]) assert.equal(versionOf(f), null, f);
  assert.equal(mediaPath(WIDE), "/media/events/0b6f8c1e-2f4a-4b7e-9c1d-3a5e7f9b1c2d/AbCdEfGhIjKlMnOpQrStUv.webp");
  for (const u of ["https://evil.example/x.webp", "https://api.heyorbit.in/media/events/../secret", "not a url", "https://api.heyorbit.in/public/events/x"])
    assert.equal(mediaPath(u), null, u);
});

test("the current address: the card, kept a year, then from memory", async () => {
  const res = await serve(path(ev()));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), CACHE.current);
  assert.equal(res.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(await size(res), ["jpeg", 1200, 630]);
  assert.deepEqual(calls.filter((c) => c.startsWith("/media/")).length, 1);
  await serve(path(ev()));
  assert.deepEqual(calls.filter((c) => c.startsWith("/media/")).length, 1, "drawn again instead of from memory");
});

test("an old version gets today's image for 5 minutes", async () => {
  const res = await serve(["event", "improv-night", "0000000000.jpg"]);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), CACHE.old);
  assert.equal(res.headers.get("cache-control"), "public, max-age=300");
});

test("two crawlers at once share one drawing", async () => {
  const [a, b] = await Promise.all([serve(path(ev())), serve(path(ev()))]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.equal(calls.filter((c) => c.startsWith("/media/")).length, 1);
});

test("a picture that can't be read: the no-picture state for a minute, not kept", async () => {
  for (const m of ["down", "garbage"] as const) {
    const was = media;
    media = m;
    try {
      const res = await serve(path(ev()));
      assert.equal(res.status, 200, m);
      assert.equal(res.headers.get("cache-control"), CACHE.noPicture, m);
      assert.deepEqual(await size(res), ["jpeg", 1200, 630]);
    } finally {
      media = was;
    }
    const again = await serve(path(ev()));
    assert.equal(again.headers.get("cache-control"), CACHE.current, `${m}: the failed one was kept`);
    forget();
  }
});

test("the API down: the site default, 200, never kept", async () => {
  events["improv-night"] = "down";
  const res = await serve(path(ev()));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), CACHE.fallback);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await size(res), ["jpeg", 1200, 630]);
});

test("unknown slugs, kinds and versions are 404; an invalid slug isn't read", async () => {
  for (const parts of [["event", "nobody-here", "0123456789.jpg"], ["event", "Not A Slug", "0123456789.jpg"], ["venue", "x", "0123456789.jpg"], ["event", "improv-night", "x.jpg"], ["event", "improv-night"], ["toString", "x", "0123456789.jpg"]]) {
    const res = await serve(parts);
    assert.equal(res.status, 404, parts.join("/"));
  }
  assert.deepEqual(calls, ["/public/events/nobody-here"]);
});

test("an old slug moves to the current image; a cancelled event has the site's", async () => {
  events["old-name"] = ev();
  const moved = await serve(["event", "old-name", "0123456789.jpg"]);
  assert.equal(moved.status, 308);
  assert.equal(moved.headers.get("location"), eventShare(ev()).path);
  events["improv-night"] = ev({ status: "cancelled" });
  const res = await serve(path(ev()));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), CACHE.old);
  assert.ok(!calls.some((c) => c.startsWith("/media/")), "the cancelled card was drawn");
});

test("past 4 seconds: the site default, not kept", async () => {
  const slow: Kind<unknown> = { read: () => new Promise(() => {}), draw: async () => Buffer.alloc(0) };
  const t = Date.now();
  const res = await serve(["slow", "x", "0123456789.jpg"], { slow });
  assert.ok(Date.now() - t >= 3900 && Date.now() - t < 6000, `${Date.now() - t} ms`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), CACHE.fallback);
});
