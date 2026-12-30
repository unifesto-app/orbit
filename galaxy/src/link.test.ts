import assert from "node:assert/strict";
import { test } from "node:test";
import { linkOf } from "./link.ts";

test("a host's link: its site in full, and the whole address only when there's more", () => {
  assert.deepEqual(linkOf("https://footlights.example/"), { href: "https://footlights.example/", site: "footlights.example", more: null });
  assert.equal(linkOf("https://instagram.com/footlights")?.more, "https://instagram.com/footlights");
  assert.equal(linkOf("https://footlights.example/?a=1")?.more, "https://footlights.example/?a=1");
});

test("a lookalike reads as the site it is", () => {
  assert.equal(linkOf("https://instagram.com-profile.evil.co/footlights")?.site, "instagram.com-profile.evil.co");
  assert.ok(linkOf("https://\u0456nstagram.com/")!.site.startsWith("xn--"));
});

test("only a plain https link opens", () => {
  for (const x of [null, "", "footlights.example", "http://footlights.example/", "javascript:alert(1)", "data:text/html,x", "https://instagram.com@evil.example/", "https://a.example:8443/"]) assert.equal(linkOf(x), null, String(x));
});
