import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGES } from "@orbit/contract";
import { FOOTER_LINKS } from "./app/site.ts";
import config from "../next.config.ts";

// next.config.ts sends every path not on its keep list to /. Each page's PR adds its path there; this holds the list to
// exactly what it means to let through.
test("the keep list lets the site's pages through and sends the rest to /", async () => {
  const [rule] = (await config.redirects!()) as { source: string }[];
  const inner = rule!.source.slice("/:path(".length, -1);
  const sent = (path: string) => new RegExp(`^${inner}$`).test(path.slice(1));
  for (const path of ["/explore", "/for-hosts", "/privacy", "/event/x", "/h/x", "/p/0f8fad5b-d9cb-469f-a165-70867728950e", "/app", "/careers/x"])
    assert.equal(sent(path), false, `${path} should be kept`);
  for (const path of ["/p", "/pricing", "/people/x", "/xp/y", "/coming-soon", "/waitlist", "/application", "/hx"]) assert.equal(sent(path), true, `${path} should go to /`);
});

// The web reports a view of every page it shows (app/visit.tsx), and the API keeps only paths in the contract's PAGES:
// a page the footer links to but PAGES leaves out is never counted (as /delete-account wasn't, until 7 Dec 2026).
test("the pages visit.tsx counts by pattern are ones the API counts", () => {
  for (const path of ["/careers/[slug]", "/event/[slug]", "/h/[slug]", "/p/[id]"]) assert.ok((PAGES as readonly string[]).includes(path), `${path} is not in PAGES`);
});

test("every page in the footer is one the API counts", () => {
  for (const [, path] of FOOTER_LINKS) assert.ok((PAGES as readonly string[]).includes(path), `${path} is not in PAGES`);
});
