import assert from "node:assert/strict";
import { test } from "node:test";

import { FEST_TYPES } from "./events.ts";
import { AskOwner, HostPage, OfferOwner, OWNER_WHYS, VerifyLink } from "./hosts.ts";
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
  const ok = {
    "myclub.com": "https://myclub.com/", " https://www.instagram.com/my.club/ ": "https://www.instagram.com/my.club/", "myclub.co.in/about?x=1": "https://myclub.co.in/about?x=1", "HTTPS://MyClub.com": "https://myclub.com/",
    "xn--80ak6aa92e.com": "https://xn--80ak6aa92e.com/", "https://myclub.com/caf\u00e9": "https://myclub.com/caf%C3%A9", "https://myclub.com/a/../b": "https://myclub.com/b", "https://myclub.com?x=@y:1": "https://myclub.com/?x=@y:1",
    "notheyorbit.in": "https://notheyorbit.in/", "heyorbit.in.myclub.com": "https://heyorbit.in.myclub.com/",
  };
  for (const [typed, link] of Object.entries(ok)) assert.equal(VerifyLink.parse(typed), link);
  const bad = [
    "", "myclub", "localhost", "http://myclub.com", "ftp://myclub.com", "javascript:alert(1)", "mailto:a@myclub.com", "//myclub.com", "https://", "https://10.0.0.1/x", "https://2130706433",
    "https://[::1]/", "https://myclub.com.", "https://my_club.com", "https://me@myclub.com", "https://me:pw@myclub.com", "myclub.com@evil.com", "https://my club.com", "https://my\nclub.com",
    // Reads as one site, opens another: a Cyrillic "y", full-width letters, a slash that isn't one, a %-code, an ideographic stop, a soft hyphen, a Mongolian separator.
    "https://m\u0443club.com", "https://\uff4dyclub.com", "https://myclub.com\u2215.evil.com", "https://%65vil.com", "https://myclub\u3002com", "https://my\u00adclub.com", "https://my\u180eclub.com",
    "https://myclub.com:8443", "https://myclub.com:443/x", "myclub.com:8443", // a port
    "https://heyorbit.in/h/my-club", "HeyOrbit.in", "https://www.heyorbit.in/h/my-club", "https://hq.heyorbit.in", // the host's own Orbit page
    "https://myclub.com\\@evil.com", "https://myclub.com/\u202egnp", "https://myclub.com/\u0000", `https://myclub.com/${"a".repeat(200)}`, `myclub.com/${"a".repeat(185)}`, `https://myclub.com/${"\u00e9".repeat(60)}`,
  ];
  for (const b of bad) assert.equal(VerifyLink.safeParse(b).success, false, JSON.stringify(b));
  assert.match(VerifyLink.safeParse("https://m\u0443club.com").error!.issues[0]!.message, /plain letters/);
  assert.match(VerifyLink.safeParse("heyorbit.in/h/x").error!.issues[0]!.message, /not your Orbit page/);
});

test("a host's page reads with or without `verification`", () => {
  const page = { id: "h", slug: "abc", name: "A", kind: "performer", city: "Pune", verified: false, about: null, website: null, logo: null, banner: null, parent: null, clubs: [], status: "live", visibility: "public", suspendReason: null, followers: 0, owner: true, feePlan: "5+0" };
  assert.ok(HostPage.safeParse(page).success);
  assert.ok(HostPage.safeParse({ ...page, verification: { state: "none", at: null, link: null, reason: null, missing: ["logo"] } }).success);
});

test("a host's owner: an offer names one account, an ask gives one of three reasons, and a page reads with or without `ownership`", () => {
  const id = "3f2b8f5e-9a51-4d5c-8b57-0d3c1f1f6a10";
  assert.deepEqual(OfferOwner.parse({ to: id }), { to: id });
  for (const b of [{}, { to: "riya@example.com" }]) assert.equal(OfferOwner.safeParse(b).success, false);
  assert.deepEqual(OWNER_WHYS.map((why) => AskOwner.parse({ why }).why), ["left", "unreachable", "lostAccount"]);
  for (const b of [{}, { why: "I want it" }]) assert.equal(AskOwner.safeParse(b).success, false);
  assert.deepEqual(AskOwner.parse({ why: "left", note: "typed" }), { why: "left" }); // nothing typed is kept
  const none = { state: "none", from: null, to: null, why: null, at: null, until: null, decideFrom: null, mine: false, forMe: false, canStop: false, canAsk: false, askBlock: "tooNew", askFrom: "2027-01-20T10:00:00.000Z", admins: [], lockedUntil: null, handOverFrom: null };
  assert.ok(HostPage.shape.ownership.safeParse(none).success);
  assert.ok(HostPage.shape.ownership.safeParse(undefined).success);
});
