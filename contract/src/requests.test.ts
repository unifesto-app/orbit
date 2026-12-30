import assert from "node:assert/strict";
import { test } from "node:test";

import { FEST_TYPES } from "./events.ts";
import { HostPage, VerifyLink } from "./hosts.ts";
import { NewEventRequest } from "./requests.ts";
import { HOST_KINDS } from "./roles.ts";

// The 1.0 store builds send these and the API checks them with strict enums: the lists may only grow (F37).
test("host kinds and fest types only grow", () => {
  const kinds = ["college-club", "comedy-group", "jam-circle", "cafe-meetup", "startup-community", "company", "housing-society", "venue", "performer", "other"];
  for (const k of kinds) assert.ok(k in HOST_KINDS, k);
  const fests = ["College cultural fest", "College tech fest", "Music festival", "Food festival", "Sports fest", "Community fest"];
  for (const f of fests) assert.ok((FEST_TYPES as readonly string[]).includes(f), f);
});

test("only Venues and Performers may ask without an event; a College still needs one", () => {
  const host = (kind: string) => ({ host: { name: "Test", kind, city: "Hyderabad" }, event: null });
  assert.equal(NewEventRequest.safeParse(host("college")).success, false);
  assert.equal(NewEventRequest.safeParse(host("workshop-studio")).success, false);
  assert.equal(NewEventRequest.safeParse(host("venue")).success, true);
});

test("a verify link: https, one real site, nothing hidden in it", () => {
  const ok = { "myclub.com": "https://myclub.com", " https://www.instagram.com/my.club/ ": "https://www.instagram.com/my.club/", "myclub.co.in/about?x=1": "https://myclub.co.in/about?x=1", "HTTPS://MyClub.com": "HTTPS://MyClub.com" };
  for (const [typed, link] of Object.entries(ok)) assert.equal(VerifyLink.parse(typed), link);
  const bad = [
    "", "myclub", "localhost", "http://myclub.com", "ftp://myclub.com", "javascript:alert(1)", "mailto:a@myclub.com", "//myclub.com", "https://", "https://10.0.0.1/x", "https://2130706433",
    "https://[::1]/", "https://myclub.com.", "https://my_club.com", "https://me@myclub.com", "https://me:pw@myclub.com", "myclub.com@evil.com", "https://my club.com", "https://my\nclub.com",
    "https://myclub.com\\@evil.com", "https://myclub.com/\u202egnp", "https://myclub.com/\u0000", `https://myclub.com/${"a".repeat(200)}`, `myclub.com/${"a".repeat(185)}`,
  ];
  for (const b of bad) assert.equal(VerifyLink.safeParse(b).success, false, JSON.stringify(b));
});

test("a host's page reads with or without `verification`", () => {
  const page = { id: "h", slug: "abc", name: "A", kind: "performer", city: "Pune", verified: false, about: null, website: null, logo: null, banner: null, parent: null, clubs: [], status: "live", visibility: "public", suspendReason: null, followers: 0, owner: true, feePlan: "5+0" };
  assert.ok(HostPage.safeParse(page).success);
  assert.ok(HostPage.safeParse({ ...page, verification: { state: "none", at: null, link: null, reason: null, missing: ["logo"] } }).success);
});
