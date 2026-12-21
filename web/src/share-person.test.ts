import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { PublicPerson } from "@orbit/contract";
import sharp from "sharp";
import { drawPerson } from "./app/share/draw.ts";
import { personShare, personSize } from "./app/share/rules.ts";

// A performer's link-preview image (plan NB25 WZ5; boards WZPerson, WZPersonLong). SHARE_OUT=<dir> writes the samples.

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const person = (o: Partial<PublicPerson> = {}): PublicPerson =>
  ({ id: ID, name: "Kabir Sen", headline: "Improviser and stand-up comic", bio: null, links: [], appearances: [], ...o });
// The contract's longest: an 80-character name and a 120-character headline.
const NAME80 = "Venkata Lakshmi Narasimha Subrahmanya Sastry Bhamidipati Ramachandra Murthy Raju";
const HEAD120 = "Carnatic violinist, composer and teacher, playing temple festivals, sabhas and the odd rock gig across South India, live";

test("the name's size steps at 20 and 40 characters", () => {
  assert.deepEqual([20, 21, 40, 41].map((n) => personSize("x".repeat(n))), [72, 56, 56, 44]);
  assert.deepEqual([NAME80.length, HEAD120.length], [80, 120]);
  assert.equal(personShare(person({ name: NAME80 }))!.words.size, 44);
});

test("the words, the monogram, the path and alt; no headline leaves the line out", () => {
  const s = personShare(person())!;
  assert.deepEqual(s.words, { name: "Kabir Sen", size: 72, headline: "Improviser and stand-up comic" });
  assert.equal(s.monogram, "KS");
  assert.equal(s.path.replace(/[0-9a-f]{10}\.jpg$/, "v.jpg"), `/share/person/${ID}/v.jpg`);
  assert.equal(s.alt, "Kabir Sen");
  assert.equal(personShare(person({ headline: "" }))!.words.headline, null);
  assert.equal(personShare(person({ headline: "హైదరాబాద్ కళాకారుడు" }))!.words.headline, "హైదరాబాద్ కళాకారుడు");
  assert.equal(personShare(person({ name: "కబీర్ సేన్" }))!.words.name, "కబీర్ సేన్");
  // A name the fonts can't draw (Tamil): none, so the page keeps the site's image.
  assert.equal(personShare(person({ name: "கபீர் சென்" })), null);
});

test("the version changes with the name and headline, not the bio", () => {
  const v = (o: Partial<PublicPerson>) => personShare(person(o))!.path;
  assert.notEqual(v({ name: "Kabir S" }), v({}));
  assert.notEqual(v({ headline: "Comic" }), v({}));
  assert.equal(v({ bio: "Something." }), v({}));
});

test("draws both boards as JPEGs, without calling out", async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("data:")) return realFetch(input, init);
    calls.push(String(input));
    throw new Error("no fetch while drawing");
  };
  try {
    const out = process.env.SHARE_OUT;
    if (out) mkdirSync(out, { recursive: true });
    for (const [name, p] of [["person", person()], ["person-long", person({ name: NAME80, headline: HEAD120 })], ["person-no-headline", person({ headline: "" })]] as const) {
      const jpg = await drawPerson(personShare(p)!);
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
