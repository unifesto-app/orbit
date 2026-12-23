import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { PublicEvent } from "@orbit/contract";
import sharp from "sharp";
import { drawEvent } from "./app/share/draw.ts";
import { cacheControl, column, mediaKey, DRAWABLE, drawable, eventShare, INVERTER, pictureWidth, titleFont, titleLines, titleSize, venueLines } from "./app/share/rules.ts";

// An event's link-preview image (plan NB25 WZ2): what it says, and that it draws without calling out.
// SHARE_OUT=<dir> writes each drawn image there, to set beside the W-Z boards.

const tier = (rupees: number) => ({ pricePaise: rupees * 100 });
const ev = (o: Partial<Record<keyof PublicEvent, unknown>>) =>
  ({
    slug: "improv-night", title: "Improv night", startsAt: "2026-12-12T14:30:00Z", about: "Bring a friend.",
    place: { venue: "The Attic", city: "Hyderabad" }, tiers: [tier(299), tier(499)], wide: null, poster: null, ...o,
  }) as PublicEvent;

test("the title's size steps at 30 and 60 characters, and the cuts", () => {
  assert.deepEqual([30, 31, 60, 61].map((n) => titleSize("x".repeat(n))), [56, 44, 44, 36]);
  assert.equal(titleSize("é".repeat(30)), 56); // characters, not bytes
  assert.deepEqual([56, 44, 36].map(titleLines), [null, 3, 3]);
  assert.deepEqual([venueLines("x".repeat(28)), venueLines("x".repeat(29))], [null, 2]);
});

test("wide before poster, the picture's width and the words' column", () => {
  assert.deepEqual(eventShare(ev({ wide: "w.webp", poster: "p.webp" })).picture, { url: "w.webp", ratio: "4:3" });
  assert.deepEqual(eventShare(ev({ poster: "p.webp" })).picture, { url: "p.webp", ratio: "3:4" });
  assert.equal(eventShare(ev({})).picture, null);
  assert.deepEqual([pictureWidth("4:3"), pictureWidth("3:4")], [691, 388]);
  assert.deepEqual([column("4:3"), column("3:4"), column(null)], [349, 652, 560]);
});

test("price words as the event page's description", () => {
  const price = (tiers: unknown[]) => eventShare(ev({ tiers })).words.price;
  assert.equal(price([tier(299), tier(499)]), "From ₹299");
  assert.equal(price([tier(0), tier(0)]), "Free");
  assert.equal(price([tier(0), tier(499)]), "Free to ₹499");
  assert.equal(price([]), null);
});

test("the words, where, the path and alt", () => {
  const s = eventShare(ev({}));
  assert.deepEqual(s.words, { title: "Improv night", when: "Sat 12 Dec, 8 pm", where: "The Attic, Hyderabad", price: "From ₹299" });
  assert.equal(eventShare(ev({ place: null })).words.where, "Online");
  assert.match(s.path, /^\/share\/event\/improv-night\/[0-9a-f]{10}\.jpg$/);
  assert.equal(s.alt, "Improv night");
});

test("the version changes with what's drawn, never with about", () => {
  const v = (o: Parameters<typeof ev>[0]) => eventShare(ev(o)).path;
  const base = v({});
  for (const o of [{ title: "Improv nite" }, { startsAt: "2026-12-12T15:00:00Z" }, { tiers: [tier(199)] }, { wide: "w.webp" }, { poster: "p.webp" }, { place: { venue: "Other Hall", city: "Hyderabad" } }])
    assert.notEqual(v(o), base, JSON.stringify(o));
  assert.equal(v({ about: "Something else entirely." }), base);
});

test("cache: a year for the current version, 5 minutes for an old one or a cancelled event, a minute without its picture, never for a fallback", () => {
  assert.equal(cacheControl("current"), "public, max-age=31536000, immutable");
  assert.equal(cacheControl("old"), "public, max-age=300");
  assert.equal(cacheControl("cancelled"), "public, max-age=300");
  assert.equal(cacheControl("noPicture"), "public, max-age=60");
  assert.equal(cacheControl("fallback"), "no-store");
});

test("only the API's own event pictures are fetched", () => {
  const bases = ["https://api.heyorbit.in/media/", "http://localhost:4000/media/"];
  const key = "events/0b6f1c2e-6a4d-4c43-9a51-2f0d3c9e8a11/AbCdEfGhIjKlMnOpQrSt_-.webp";
  assert.equal(mediaKey(`https://api.heyorbit.in/media/${key}`, bases), key);
  assert.equal(mediaKey(`http://localhost:4000/media/${key}`, bases), key);
  for (const url of [
    `https://api.heyorbit.in.evil.com/media/${key}`,
    `https://evil.com/?https://api.heyorbit.in/media/${key}`,
    "https://api.heyorbit.in/media/../auth/x",
    "https://api.heyorbit.in/media/events/%2e%2e/x",
    `https://api.heyorbit.in/media/${key}?x=1`,
    `https://api.heyorbit.in/media/${key}\n`,
    `https://api.heyorbit.in/media/${key.replace(".webp", ".png")}`,
    "http://localhost:3000/_next/static/media/jam.webp",
  ])
    assert.equal(mediaKey(url, bases), null, url);
});

test("lines from people: only what the fonts draw", () => {
  assert.equal(drawable("Improv night 🎭"), "Improv night");
  assert.equal(drawable("\u2764\uFE0F Love  \u{1F468}\u200D\u{1F469}\u200D\u{1F467} jam 1\uFE0F\u20E3 \u{1F1EE}\u{1F1F3}"), "Love jam");
  assert.equal(drawable("Café Fiesta: noite de fado à beira-mar"), "Café Fiesta: noite de fado à beira-mar");
  assert.equal(drawable("Café"), "Café"); // composed
  assert.equal(drawable("Żubrówka – “Łódź” night…"), "Żubrówka – “Łódź” night…");
  assert.equal(drawable("హైదరాబాద్ కామెడీ నైట్"), null);
  assert.equal(drawable("Comedy night హైదరాబాద్"), null);
  assert.equal(drawable("कॉमेडी नाइट"), null);
  assert.equal(drawable("Пицца"), null);
  assert.equal(drawable("🎭🎉"), null);
  assert.equal(drawable("Improv🎭night"), "Improv night");
  assert.equal(drawable("🎭, Hyderabad"), "Hyderabad");
  assert.equal(drawable("co\u00ADoperate"), "cooperate"); // soft hyphen
  assert.equal(drawable("a\u200Bb\u2060c\uFEFF"), "abc");
  assert.equal(drawable("Tickets €5"), null);
  assert.equal(drawable("Jam © 2026 ®"), "Jam © 2026 ®");
  assert.equal(eventShare(ev({ title: "కామెడీ" })).words.title, null);
  assert.equal(eventShare(ev({ place: { venue: "ది అటిక్", city: "Hyderabad" } })).words.where, null);
});

// Every character drawable() keeps, in runs short enough to stay on the image.
// Code points a font maps to a glyph, from its cmap (formats 4 and 12).
function cmap(file: string): Set<number> {
  const b = readFileSync(path.join(process.cwd(), "..", "tokens", "fonts", file));
  let off = 0;
  for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString("latin1", 12 + i * 16, 16 + i * 16) === "cmap") off = b.readUInt32BE(20 + i * 16);
  const set = new Set<number>();
  for (let i = 0; i < b.readUInt16BE(off + 2); i++) {
    const t = off + b.readUInt32BE(off + 8 + i * 8);
    if (b.readUInt16BE(t) === 4) {
      const n = b.readUInt16BE(t + 6) / 2;
      const [ends, starts, deltas, ranges] = [t + 14, t + 16 + n * 2, t + 16 + n * 4, t + 16 + n * 6];
      for (let s = 0; s < n; s++) {
        const [end, start, delta, range] = [b.readUInt16BE(ends + s * 2), b.readUInt16BE(starts + s * 2), b.readInt16BE(deltas + s * 2), b.readUInt16BE(ranges + s * 2)];
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const g = range ? b.readUInt16BE(ranges + s * 2 + range + (c - start) * 2) : c;
          if (g && (g + delta) & 0xffff) set.add(c);
        }
      }
    } else if (b.readUInt16BE(t) === 12) {
      for (let g = 0; g < b.readUInt32BE(t + 12); g++) for (let c = b.readUInt32BE(t + 16 + g * 12); c <= b.readUInt32BE(t + 20 + g * 12); c++) set.add(c);
    }
  }
  return set;
}

test("the character lists match the fonts", () => {
  const [inverter, dm] = [cmap("Inverter-Bold.otf"), cmap("DMSans-Medium.ttf")];
  for (let c = 0; c <= 0xffff; c++) {
    const ch = String.fromCharCode(c);
    if (DRAWABLE.test(ch)) assert.ok(inverter.has(c) || dm.has(c), `U+${c.toString(16)} is in neither font`);
    assert.equal(INVERTER.test(ch), DRAWABLE.test(ch) && inverter.has(c), `U+${c.toString(16)}`);
  }
  assert.equal(titleFont("Improv night: à la “Café” – ₹299…"), "Inverter");
  assert.deepEqual(["Tickets $5", "Łódź jam", "Ørsted"].map(titleFont), ["DM Sans", "DM Sans", "DM Sans"]);
});

const every = [...Array(0x2100).keys()].map((c) => String.fromCodePoint(c)).filter((ch) => ch !== " " && DRAWABLE.test(ch));
const runs = Array.from({ length: Math.ceil(every.length / 24) }, (_, i) => every.slice(i * 24, i * 24 + 24).join(""));

test("draws every board sample as a JPEG, without calling out", async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  // Satori's layout engine loads itself from a data: URL; anything else is a call out.
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("data:")) return realFetch(input, init);
    calls.push(String(input));
    throw new Error("no fetch while drawing");
  };
  try {
    // Stand-ins for uploads, WebP as every Orbit upload is: Take 3's colourways, 4:3 and 3:4.
    const webp = (w: number, h: number, bg: string, fg: string) =>
      sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h / 6}" fill="${fg}"/><rect x="${w * 0.08}" y="${h * 0.7}" width="${w * 0.5}" height="${h * 0.16}" fill="${fg}"/></svg>`)).webp().toBuffer();
    const wide = await webp(1200, 900, "#493F6F", "#DFDAD7");
    const tall = await webp(900, 1200, "#8E7ECF", "#121215");
    const free = [tier(0)];
    const samples: [string, PublicEvent, Buffer | null][] = [
      ["improv", ev({ wide: "w.webp" }), wide],
      ["jam", ev({ title: "Sunday Jam Circle", startsAt: "2026-12-13T11:30:00Z", place: { venue: "Backyard Café", city: "Hyderabad" }, tiers: free, poster: "p.webp" }), tall],
      ["run", ev({ title: "Sunday 10K", startsAt: "2026-12-13T00:30:00Z", place: { venue: "Lake Gate", city: "Hyderabad" }, tiers: free }), null],
      ["long", ev({
        title: "Build Weekend: a 36-hour hackathon for first-time builders, with mentors from Hyderabad startups and meals all weekend",
        startsAt: "2026-12-12T03:30:00Z", tiers: [tier(499)], wide: "w.webp",
        place: { venue: "Hall 2, Hyderabad International Convention Centre, Novotel and HICC Complex, near HITEC City", city: "Hyderabad" },
      }), wide],
      ["accented", ev({ title: "Café Fiesta: noite de fado à beira-mar", tiers: [tier(0), tier(499)], poster: "p.webp" }), tall],
      ["emoji", ev({ title: "Improv night 🎭🎉", wide: "w.webp" }), wide],
      ["dollar", ev({ title: "Tickets $5 at Łódź", wide: "w.webp" }), wide],
      ["telugu", ev({ title: "హైదరాబాద్ కామెడీ నైట్", place: null, tiers: [] }), null],
      ...runs.map((r, i): [string, PublicEvent, null] => [`every-${i}`, ev({ title: r, place: { venue: r, city: "x" } }), null]),
    ];
    const out = process.env.SHARE_OUT;
    if (out) mkdirSync(out, { recursive: true });
    for (const [name, e, picture] of samples) {
      const jpg = await drawEvent(eventShare(e), picture);
      const m = await sharp(jpg).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 630], name);
      assert.ok(jpg.length < 300 * 1024, `${name}: ${jpg.length} bytes`);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), jpg);
    }
    assert.deepEqual(calls, []);
    await assert.rejects(drawEvent(eventShare(ev({ wide: "w.webp" })), Buffer.from("not a picture")));
  } finally {
    globalThis.fetch = realFetch;
  }
});
