import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// The states page (WEB62) is for development: production answers 404. notFound() is its first statement, before anything
// async, so the build prerenders it as a 404 rather than streaming a 200; noindex too, and no sitemap names it.
test("/demo/parts is a 404 in production and never indexed", () => {
  const src = readFileSync(new URL("./app/(home)/demo/parts/page.tsx", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export default function Parts() {"));
  assert.match(body, /^export default function Parts\(\) \{\s*if \(process\.env\.NODE_ENV === "production"\) notFound\(\);/);
  assert.match(src, /robots: \{ index: false, follow: false \}/);
  assert.doesNotMatch(readFileSync(new URL("./app/sitemap.ts", import.meta.url), "utf8"), /demo/);
});
