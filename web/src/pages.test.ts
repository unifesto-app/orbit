import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGES } from "@orbit/contract";
import { FOOTER_LINKS } from "./app/site.ts";

// The web reports a view of every page it shows (app/visit.tsx), and the API keeps only paths in the contract's PAGES:
// a page the footer links to but PAGES leaves out is never counted (as /delete-account wasn't, until 7 Dec 2026).
test("the pages visit.tsx counts by pattern are ones the API counts", () => {
  for (const path of ["/careers/[slug]", "/event/[slug]", "/h/[slug]"]) assert.ok((PAGES as readonly string[]).includes(path), `${path} is not in PAGES`);
});

test("every page in the footer is one the API counts", () => {
  for (const [, path] of FOOTER_LINKS) assert.ok((PAGES as readonly string[]).includes(path), `${path} is not in PAGES`);
});
