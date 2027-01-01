import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { hereOf } from "./app/(new)/_shell/here.ts";

test("hereOf: an event, a host and a performer are under Explore; Home and the rest have no link of their own", () => {
  for (const p of ["/explore", "/event/late-laughs", "/event/book", "/h/explore", "/p/0f8fad5b"]) assert.equal(hereOf(p), "/explore", p);
  assert.equal(hereOf("/for-hosts"), "/for-hosts");
  for (const p of ["/", "/careers", "/explorer", "/account", "/h", "/privacy", "/hosts/x"]) assert.equal(hereOf(p), null, p);
});

// iOS 16 has no popovers, and matches() throws on a selector it doesn't know: unguarded, leaving Home crashed the page.
test("nothing asks for :popover-open in script without checking the browser has popovers", () => {
  const dir = new URL("./app/(new)/", import.meta.url);
  for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"))) {
    for (const line of readFileSync(new URL(f.replaceAll("\\", "/"), dir), "utf8").split("\n")) if (line.includes('matches(":popover-open")')) assert.match(line, /"hidePopover" in/, f);
  }
});
