import assert from "node:assert/strict";
import { test } from "node:test";

import type { HostVerification } from "./hosts.ts";
import { checkLink, linkDraft, shownLink, sinceDay } from "./verify.ts";

const v = (o: Partial<HostVerification> = {}): HostVerification => ({ state: "none", at: null, link: null, reason: null, missing: [], ...o });

test("a link reads without https:// or a lone slash, and is sent as the same one", () => {
  assert.equal(shownLink("https://footlights.example/"), "footlights.example");
  assert.equal(shownLink("https://www.instagram.com/my.club/"), "www.instagram.com/my.club/"); // its own slash stays
  for (const link of ["https://footlights.example/", "https://www.instagram.com/my.club/", "https://myclub.com/?x=1"]) assert.equal(checkLink(shownLink(link)).link, link);
});

test("the field starts with a declined ask's link, else the website, else nothing", () => {
  assert.equal(linkDraft(v({ state: "declined", link: "https://a.example/x" }), "https://b.example"), "a.example/x");
  assert.equal(linkDraft(v(), "https://b.example"), "b.example");
  assert.equal(linkDraft(v(), null), "");
});

test("a link that can't go says why in words, never zod's own", () => {
  assert.equal(checkLink("http://myclub.com").why, "Give a link that starts with https://");
  assert.equal(checkLink("heyorbit.in/h/x").why, "Give your own website or profile, not your Orbit page");
  assert.equal(checkLink("  ").why, "Add your link first");
  assert.equal(checkLink(`myclub.com/${"a".repeat(300)}`).why, "That link is too long. Use a shorter one");
});

test("since when, by the India day", () => {
  assert.equal(sinceDay("2026-12-30T10:50:00Z"), "Wed 30 Dec 2026");
  assert.equal(sinceDay("2026-12-31T19:00:00Z"), "Fri 1 Jan 2027"); // past midnight in India
});
