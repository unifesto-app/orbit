import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { PublicEvent, PublicHost, PublicPerson } from "@orbit/contract";
import sharp from "sharp";
import { cmap } from "./cmap.ts";
import { drawEvent, drawHost, drawPerson } from "./app/share/draw.ts";
import { block } from "./app/share/pango.ts";
import { column, COMMON, DEVANAGARI, DRAWABLE, drawable, drawn, eventShare, hostColumn, hostShare, indic, latinFace, personShare, runs, scriptOf, TELUGU } from "./app/share/rules.ts";

// Hindi and Telugu lines (plan NB25 WZ7, Q1 (a)): drawn by Pango in Noto, set into the layout as pictures.
// SHARE_OUT=<dir> writes the samples, for the owner to read.

// The lines tested on 17 Dec, when next/og broke them, and the longest a title can be.
const TITLE_TE = "హైదరాబాద్ కామెడీ నైట్";
const TITLE_HI = "कॉमेडी नाइट";
const MIXED = "Comedy night హైదరాబాద్";
const VENUE_TE = "ది అటిక్";
const HOST_TE = "ది అటిక్ కలెక్టివ్";
const LONG_TE =
  "హైదరాబాద్ స్టాండ్-అప్ కామెడీ నైట్: కొత్త కమెడియన్లు, పాత జోకులు, మరియు చాలా నవ్వులు — ప్రతి శనివారం రాత్రి ది అటిక్ లో, అందరికీ స్వాగతం";

test("which script a line is", () => {
  assert.equal(scriptOf(TITLE_TE), "telu");
  assert.equal(scriptOf(TITLE_HI), "deva");
  assert.equal(scriptOf(MIXED), "telu");
  assert.equal(scriptOf("नमस्ते హైదరాబాద్ కామెడీ"), "telu"); // the one with more letters
  assert.equal(scriptOf("Improv night"), null);
  assert.equal(scriptOf("Пицца"), null);
  assert.equal(scriptOf("2026 ₹299"), null);
});

test("what a Hindi or Telugu line keeps", () => {
  assert.equal(drawable(TITLE_TE), null); // next/og can't
  assert.equal(drawn(TITLE_TE), TITLE_TE);
  assert.equal(drawn("Improv night 🎭"), "Improv night"); // Latin stays next/og's
  assert.equal(indic("Improv night"), null);
  assert.equal(drawn(`${MIXED} 🎭🎉`), MIXED);
  assert.equal(drawn("హైదరాబాద్ \u2764\uFE0F కామెడీ"), "హైదరాబాద్ కామెడీ");
  assert.equal(drawn("क्\u200Dष"), "क्\u200Dष"); // a joiner inside a word stays
  assert.equal(drawn("\u{1F468}\u200D\u{1F469} కామెడీ"), "కామెడీ"); // one between emoji doesn't
  assert.equal(drawn("हँसी घर, Hyderabad"), "हँसी घर, Hyderabad");
  assert.equal(drawn("சென்னை"), null); // Tamil
  assert.equal(drawn("కామెడీ Пицца"), null);
  assert.equal(drawn("కామెడీ €5"), null);
  assert.equal(drawn("🎭"), null);
});

test("runs by font: each script in its Noto, Latin in DM Sans, the rest in the run around it", () => {
  assert.deepEqual(runs(TITLE_TE), [["telu", TITLE_TE]]);
  assert.deepEqual(runs("Comedy night: హైదరాబాద్ 2026"), [["dm", "Comedy night: "], ["telu", "హైదరాబాద్ 2026"]]);
  assert.deepEqual(runs("2026 कॉमेडी"), [["deva", "2026 कॉमेडी"]]);
  assert.deepEqual(runs("हँसी घर, Hyderabad"), [["deva", "हँसी घर, "], ["dm", "Hyderabad"]]);
  assert.deepEqual(runs("नमस्ते హైదరాబాద్"), [["deva", "नमस्ते "], ["telu", "హైదరాబాద్"]]);
  assert.deepEqual(runs("Night", "deva"), [["dm", "Night"]]);
  assert.deepEqual(runs("- Night", "deva"), [["deva", "- "], ["dm", "Night"]]);
  assert.deepEqual([MIXED, TITLE_TE, "Łódź హైదరాబాద్"].map(latinFace), ["inv", "inv", "dm"]);
});

test("the script lists match the Noto fonts", () => {
  const [deva, telu, dm] = [cmap("NotoSansDevanagari-Bold.ttf"), cmap("NotoSansTelugu-Bold.ttf"), cmap("DMSans-Medium.ttf")];
  for (let c = 0; c <= 0xffff; c++) {
    const ch = String.fromCharCode(c);
    if (DEVANAGARI.test(ch)) assert.ok(deva.has(c), `U+${c.toString(16)} is not in Noto Sans Devanagari`);
    assert.equal(TELUGU.test(ch), c >= 0xc00 && c <= 0xc7f && telu.has(c), `U+${c.toString(16)}`);
    assert.equal(COMMON.test(ch), DRAWABLE.test(ch) && dm.has(c) && deva.has(c) && telu.has(c), `U+${c.toString(16)}`);
  }
});

const tier = (rupees: number) => ({ pricePaise: rupees * 100 });
const ev = (o: Partial<Record<keyof PublicEvent, unknown>>) =>
  ({ slug: "x", title: TITLE_TE, startsAt: "2026-12-12T14:30:00Z", about: "", place: { venue: "The Attic", city: "Hyderabad" }, tiers: [tier(299)], wide: null, poster: null, ...o }) as PublicEvent;
const host = (o: Partial<PublicHost> = {}) =>
  ({ slug: "x", name: HOST_TE, kind: "comedy-group", city: "Hyderabad", verified: true, logo: null, banner: null, about: null, links: [], ...o }) as PublicHost;
const person = (o: Partial<PublicPerson> = {}) =>
  ({ id: "0f8fad5b-d9cb-469f-a165-70867728950e", name: "సాయి కిరణ్ రెడ్డి", headline: "స్టాండ్-అప్ కమెడియన్, హైదరాబాద్", bio: null, links: [], appearances: [], ...o }) as PublicPerson;

test("the shares keep them", () => {
  assert.deepEqual(eventShare(ev({ place: { venue: VENUE_TE, city: "Hyderabad" } })).words, { title: TITLE_TE, when: "Sat 12 Dec, 8 pm", where: "ది అటిక్, Hyderabad", price: "From ₹299" });
  assert.equal(eventShare(ev({ title: LONG_TE })).words.title, LONG_TE); // cut as it's drawn, not by characters
  assert.equal(hostShare(host()).words.name, HOST_TE);
  // size is next/og's rule; Pango picks its own by measuring.
  assert.deepEqual(personShare(person())!.words, { name: "సాయి కిరణ్ రెడ్డి", size: 72, headline: "స్టాండ్-అప్ కమెడియన్, హైదరాబాద్" });
  assert.notEqual(eventShare(ev({})).path, eventShare(ev({ title: TITLE_HI })).path);
});

/** The rows of a line's picture with ink in them, and the width. */
async function ink(src: string) {
  const { data, info } = await sharp(Buffer.from(src.split(",")[1]!, "base64")).raw().toBuffer({ resolveWithObject: true });
  const rows = new Set<number>();
  for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) rows.add(Math.floor(i / 4 / info.width));
  return { rows, width: info.width, height: info.height };
}

test("the 17 Dec lines draw, inside their boxes", async () => {
  for (const [text, size] of [[TITLE_TE, 56], [TITLE_HI, 56], [MIXED, 44], [VENUE_TE, 24], [HOST_TE, 52], ["श्री कृष्ण द्वारका", 56], ["క్ష్మ్య్ర ఝై", 56]] as const) {
    const b = await block(text, { sizes: [size], width: 1000, max: 1, color: "#DFDAD7" });
    assert.equal(b.lines.length, 1, text);
    const { rows, width, height } = await ink(b.lines[0]!.src);
    assert.ok(width > size && rows.size > size / 2, `${text}: ${width} wide, ink on ${rows.size} rows`);
    // Nothing reaches the edges of the line's box, so no sign above or letter below is cut off.
    assert.ok(!rows.has(0) && !rows.has(height - 1), `${text}: ink on rows ${Math.min(...rows)}–${Math.max(...rows)} of ${height}`);
  }
});

test("a long Telugu title stays within 3 lines, and a name keeps room for its tick", async () => {
  const width = column("4:3");
  const b = await block(LONG_TE, { sizes: [56, 44, 36], width, max: 3, color: "#DFDAD7" });
  assert.equal(b.size, 36);
  assert.equal(b.lines.length, 3);
  for (const l of b.lines) assert.ok(l.width <= width, `${l.width} > ${width}`);
  const short = await block(TITLE_TE, { sizes: [56, 44, 36], width, max: 3, color: "#DFDAD7" });
  assert.deepEqual([short.size, short.lines.length], [56, 2]);
  const tick = (s: number) => 34 + Math.round(s * 0.2);
  const name = await block("హైదరాబాద్ స్వతంత్ర సంగీతకారులు, కవులు మరియు వీధి కళాకారుల సమాఖ్య", { sizes: [52, 44, 36], width: hostColumn(true), max: 3, color: "#DFDAD7", reserve: tick });
  assert.equal(name.lines.length, 3);
  assert.ok(name.lines.at(-1)!.width + tick(name.size) <= hostColumn(true));
});

test("draws them as JPEGs, without calling out", async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("data:")) return realFetch(input, init);
    calls.push(String(input));
    throw new Error("no fetch while drawing");
  };
  try {
    const wide = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#493F6F" } }).webp().toBuffer();
    const samples: [string, Promise<Buffer>][] = [
      ["indic-event-te", drawEvent(eventShare(ev({ place: { venue: VENUE_TE, city: "Hyderabad" }, wide: "w.webp" })), wide)],
      ["indic-event-hi", drawEvent(eventShare(ev({ title: TITLE_HI, place: { venue: "हँसी घर", city: "Hyderabad" } })), null)],
      ["indic-event-mixed", drawEvent(eventShare(ev({ title: MIXED, wide: "w.webp" })), wide)],
      ["indic-event-long", drawEvent(eventShare(ev({ title: LONG_TE, wide: "w.webp" })), wide)],
      ["indic-host", drawHost(hostShare(host({ banner: "b.webp" })), [null, wide])],
      ["indic-host-no-banner", drawHost(hostShare(host({ verified: false })), [null, null])],
      ["indic-person-te", drawPerson(personShare(person())!)],
      ["indic-person-hi", drawPerson(personShare(person({ name: "राहुल शर्मा", headline: "स्टैंड-अप कॉमेडियन, हैदराबाद" }))!)],
    ];
    const out = process.env.SHARE_OUT;
    if (out) mkdirSync(out, { recursive: true });
    for (const [name, drawing] of samples) {
      const jpg = await drawing;
      const m = await sharp(jpg).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 630], name);
      assert.ok(jpg.length < 300 * 1024, `${name}: ${jpg.length} bytes`);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), jpg);
    }
    assert.deepEqual(calls, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});
