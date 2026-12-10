import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Every glass rule blurs: Next's CSS build (Lightning CSS) keeps only -webkit-backdrop-filter when backdrop-filter comes
// first, and Chrome then draws the glass with no blur (10 Dec 2026). So -webkit- first, then backdrop-filter.
test("every glass rule has both backdrop-filters, -webkit- first", () => {
  const app = fileURLToPath(new URL("./app", import.meta.url));
  const files = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css"));
  assert.ok(files.length > 0);
  for (const file of files) {
    const css = readFileSync(join(app, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, body] of css.matchAll(/\{([^{}]*)\}/g)) {
      const webkit = body.indexOf("-webkit-backdrop-filter:");
      const plain = body.search(/(?<!-webkit-)backdrop-filter:/);
      if (webkit < 0 && plain < 0 && !body.includes("var(--orbit-glass-background)")) continue;
      assert.ok(webkit >= 0 && plain > webkit, `${file}: glass rule needs -webkit-backdrop-filter, then backdrop-filter:\n{${body}}`);
    }
  }
});
