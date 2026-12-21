import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { PublicHost } from "@orbit/contract";
import sharp from "sharp";
import { drawHost } from "./app/share/draw.ts";
import { cutName, hostColumn, hostShare, monogram, nameSize } from "./app/share/rules.ts";

// A host's link-preview image (plan NB25 WZ4; boards WZHost, WZHostLong, WZHostNoBanner). SHARE_OUT=<dir> writes each
// drawn sample there.

const LOGO = "https://api.heyorbit.in/media/hosts/0b6f8c1e-2f4a-4b7e-9c1d-3a5e7f9b1c2d/AbCdEfGhIjKlMnOpQrStUv.webp";
const BANNER = "https://api.heyorbit.in/media/hosts/0b6f8c1e-2f4a-4b7e-9c1d-3a5e7f9b1c2d/ZyXwVuTsRqPoNmLkJiHgFe.webp";
const LONG = "The Hyderabad Collective of Independent Musicians, Poets, Storytellers and Street Performers of Pune";
const host = (o: Partial<Record<keyof PublicHost, unknown>> = {}) =>
  ({ id: "h1", slug: "the-attic-collective", name: "The Attic Collective", kind: "comedy-group", city: "Hyderabad", verified: true, about: null, website: null, logo: null, banner: BANNER, parent: null, clubs: [], ...o }) as PublicHost;

test("the name's size steps at 30 and 60 characters", () => {
  assert.deepEqual([30, 31, 60, 61].map((n) => nameSize("x".repeat(n))), [52, 44, 44, 36]);
  assert.equal(hostShare(host({ name: LONG })).words.size, 36, "a cut name keeps the long name's size");
});

test("a 100-character name is cut at a word, ends with …, and keeps the tick", () => {
  assert.equal(LONG.length, 100);
  assert.equal(cutName(LONG), "The Hyderabad Collective of Independent Musicians, Poets…"); // as the long-name board
  assert.equal(cutName("x".repeat(70)), `${"x".repeat(56)}…`); // no space: cut inside the word
  assert.equal(cutName("A".repeat(60)), "A".repeat(60));
  const s = hostShare(host({ name: LONG }));
  assert.equal(s.words.name, "The Hyderabad Collective of Independent Musicians, Poets…");
  assert.equal(s.words.tick, true);
  assert.equal(hostShare(host({ verified: false })).words.tick, false);
});

test("the words, the monogram, the path and alt", () => {
  const s = hostShare(host());
  assert.deepEqual(s.words, { name: "The Attic Collective", size: 52, tick: true, line: "Comedy group · Hyderabad" });
  assert.equal(s.monogram, "TA");
  assert.match(s.path, /^\/share\/host\/the-attic-collective\/[0-9a-f]{10}\.jpg$/);
  assert.equal(s.alt, "The Attic Collective");
  assert.equal(monogram("ది అటిక్"), null);
  assert.equal(monogram("🎭 Club"), "C");
  assert.equal(hostShare(host({ name: "ది అటిక్" })).words.name, "ది అటిక్"); // drawn by Pango, sized and cut there
  assert.equal(hostShare(host({ name: "Пицца" })).words.name, null);
  assert.deepEqual([hostColumn(true), hostColumn(false)], [349, 522]);
});

test("the version changes with the tick, banner, logo and name, not with about", () => {
  const v = (o: Parameters<typeof host>[0]) => hostShare(host(o)).path;
  const base = v({});
  for (const o of [{ verified: false }, { banner: null }, { logo: LOGO }, { name: "The Attic" }, { kind: "jam-circle" }, { city: "Pune" }])
    assert.notEqual(v(o), base, JSON.stringify(o));
  assert.equal(v({ about: "New about." }), base);
});

// The colour at (x, y) of a drawn image.
const at = async (jpg: Buffer, x: number, y: number) => {
  const { data } = await sharp(jpg).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  return [...data];
};
const near = (a: number[], hex: string) => a.every((v, i) => Math.abs(v - parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)) < 12);

test("draws every board state as a JPEG, without calling out", async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("data:")) return realFetch(input, init);
    calls.push(String(input));
    throw new Error("no fetch while drawing");
  };
  try {
    const pic = (w: number, h: number, bg: string) => sharp({ create: { width: w, height: h, channels: 3, background: bg } }).webp().toBuffer();
    const [logo, banner] = [await pic(800, 800, "#8E7ECF"), await pic(1200, 900, "#493F6F")];
    const samples: [string, PublicHost, (Buffer | null)[]][] = [
      ["host", host({ logo: LOGO }), [logo, banner]],
      ["host-monogram", host(), [null, banner]],
      ["host-long", host({ name: LONG, kind: "other" }), [null, banner]],
      ["host-no-banner", host({ banner: null }), [null, null]],
      ["host-no-banner-logo", host({ banner: null, logo: LOGO, verified: false }), [logo, null]],
      ["host-telugu", host({ name: "ది అటిక్ కలెక్టివ్", banner: null }), [null, null]],
    ];
    const out = process.env.SHARE_OUT;
    if (out) mkdirSync(out, { recursive: true });
    for (const [name, h, pictures] of samples) {
      const jpg = await drawHost(hostShare(h), pictures);
      const m = await sharp(jpg).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 630], name);
      assert.ok(jpg.length < 300 * 1024, `${name}: ${jpg.length} bytes`);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), jpg);
      // No banner: the 518 square on the right, Pearl (the monogram) or the logo; with one, the banner there.
      const right = await at(jpg, 1100, 100);
      if (name === "host-no-banner") assert.ok(near(right, "#F5EEE0"), `${name}: ${right}`);
      if (name === "host-no-banner-logo") assert.ok(near(right, "#8E7ECF"), `${name}: ${right}`);
      if (name === "host") assert.ok(near(right, "#493F6F"), `${name}: ${right}`);
    }
    assert.deepEqual(calls, []);
    await assert.rejects(drawHost(hostShare(host()), [null, Buffer.from("not a picture")]));
  } finally {
    globalThis.fetch = realFetch;
  }
});
