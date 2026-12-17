import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OPEN_GRAPH } from "./app/site.ts";

// The site's link preview (plan NB25 WZ1): take W-Z's site board, exported once and committed twice, as Next serves
// og:image and twitter:image from their own files.
test("the site's share image is one 1200 × 630 PNG, at most 300 KB, in both files", () => {
  const og = readFileSync(new URL("./app/opengraph-image.png", import.meta.url));
  const tw = readFileSync(new URL("./app/twitter-image.png", import.meta.url));
  assert.ok(og.equals(tw), "opengraph-image.png and twitter-image.png differ");
  assert.equal(og.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([og.readUInt32BE(16), og.readUInt32BE(20)], [1200, 630]); // the IHDR's width and height
  assert.ok(og.length <= 300 * 1024, `${og.length} bytes`);
});

// WhatsApp and X keep a picture per address, so every page's metadata (each spreads OPEN_GRAPH) needs the new one.
test("every page's share image address names the W-Z picture", () => {
  assert.equal(OPEN_GRAPH.images[0]!.url, "/opengraph-image.png?v=wz");
});
