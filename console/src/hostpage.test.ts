import type { HostPage } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUSY, canSave, editable, SEEN, viewable, changesOf, confirmOf, confirmRename, draftOf, followersLine, movesOf, nameLine, NOT_OWNER, pictureProblem, RENAME, slugLine, verifyNeedsLine, verifyWord, websiteOk,
} from "./hostpage.ts";

const page = (o: Partial<HostPage> = {}): HostPage => ({
  id: "h1", slug: "punchline", name: "Punchline", kind: "comedy-group", city: "Hyderabad", verified: true, about: "Stand-up nights.",
  website: "https://punchline.in", logo: null, banner: null, parent: null, clubs: [], status: "live", visibility: "public", suspendReason: null,
  followers: 1204, owner: true, feePlan: "5+0", ...o,
});

test("changesOf: only what changed, name trimmed, empty about and website as null", () => {
  const h = page();
  const d = draftOf(h);
  assert.deepEqual(changesOf(h, d), {});
  assert.equal(canSave(changesOf(h, d)), false);
  assert.deepEqual(changesOf(h, { ...d, name: "  Punchline  " }), {});
  assert.deepEqual(changesOf(h, { ...d, name: " Punchline Live " }), { name: "Punchline Live" });
  assert.deepEqual(changesOf(h, { ...d, about: "", website: "" }), { about: null, website: null });
  assert.deepEqual(changesOf(page({ about: null, website: null }), { ...draftOf(page({ about: null, website: null })), about: "  " }), {});
  assert.deepEqual(changesOf(h, { ...d, slug: "punch", visibility: "private", city: "Pune", kind: "performer" }), {
    slug: "punch", visibility: "private", city: "Pune", kind: "performer",
  });
  // A stored blank About reads as none: nothing to save at load.
  assert.deepEqual(changesOf(page({ about: "  " }), draftOf(page({ about: "  " }))), {});
  assert.equal(canSave({ slug: "punch" }), true);
  assert.equal(canSave({ feePlan: "3+2" } as never), false); // Money's, not this page's
  assert.equal(canSave({ slug: "pu" }), false);
  assert.equal(canSave({ city: "Atlantis" }), false);
  assert.equal(canSave({ name: "" }), false);
  assert.equal(canSave({ website: "http://punchline.in" }), false);
});

test("clip: its plain link, on a performing kind alone; anything else keeps Save off", () => {
  const clip = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const h = page({ clip });
  const d = draftOf(h);
  assert.deepEqual(changesOf(h, { ...d, clip: "https://youtu.be/dQw4w9WgXcQ?si=x" }), {}); // the same clip
  assert.deepEqual(changesOf(page(), { ...d, clip: "https://youtu.be/dQw4w9WgXcQ?si=x" }), { clip });
  assert.deepEqual(changesOf(h, { ...d, clip: " " }), { clip: null });
  assert.equal(canSave({ clip }) && canSave({ clip: null }), true);
  assert.equal(canSave(changesOf(h, { ...d, clip: "https://example.com" })), false);
  assert.deepEqual(changesOf(h, { ...d, kind: "company", clip: "x" }), { kind: "company" });
});

test("name: the warning for a verified host only; the confirm only when its name changed", () => {
  assert.equal(nameLine(page()), RENAME);
  assert.equal(nameLine(page({ verified: false })), null);
  assert.equal(confirmRename(page(), { name: "Punchline Live" }), true);
  assert.equal(confirmRename(page(), { slug: "punch" }), false);
  assert.equal(confirmRename(page({ verified: false }), { name: "Punchline Live" }), false);
});

test("slugLine: invalid, changed, unchanged", () => {
  const h = page();
  assert.deepEqual(slugLine(h, "pu"), { warn: true, text: "Lowercase letters, numbers and single hyphens, at least 3." });
  assert.equal(slugLine(h, "punch--line").warn, true);
  assert.equal(slugLine(h, "-punch").warn, true);
  assert.deepEqual(slugLine(h, "punch-line"), { warn: false, text: "The old link heyorbit.in/h/punchline still leads here." });
  assert.deepEqual(slugLine(h, "punchline"), { warn: false, text: "Old links still lead here if you change it." });
});

test("websiteOk: empty or https only", () => {
  assert.equal(websiteOk(""), true);
  assert.equal(websiteOk("https://punchline.in"), true);
  assert.equal(websiteOk("http://punchline.in"), false);
  assert.equal(websiteOk("punchline.in"), false);
});

test("movesOf: by status for the owner; busy turns Pause and Archive to Not yet; anyone else none", () => {
  const acts = (r: ReturnType<typeof movesOf>) => r.moves.map((m) => `${m.label}${m.notYet ? " (Not yet)" : ""}`);
  assert.deepEqual(acts(movesOf("live", true, false)), ["Pause host", "Archive host"]);
  assert.equal(movesOf("live", true, false).line, null);
  assert.deepEqual(acts(movesOf("paused", true, false)), ["Resume host", "Archive host"]);
  assert.deepEqual(acts(movesOf("archived", true, false)), ["Restore host"]);
  assert.deepEqual(acts(movesOf("suspended", true, false)), []);
  assert.deepEqual(acts(movesOf("live", true, true)), ["Pause host (Not yet)", "Archive host (Not yet)"]);
  assert.equal(movesOf("live", true, true).line, BUSY);
  assert.deepEqual(acts(movesOf("paused", true, true)), ["Resume host", "Archive host (Not yet)"]);
  assert.deepEqual(movesOf("live", false, false), { moves: [], line: NOT_OWNER });
});

test("confirmOf: Pause and Archive ask, Resume and Restore don't", () => {
  assert.deepEqual(confirmOf("pause", "Punchline"), { title: "Pause Punchline?", line: "Its page and events stop showing till you resume it.", go: "Pause" });
  assert.deepEqual(confirmOf("archive", "Punchline"), { title: "Archive Punchline?", line: "It closes till you restore it.", go: "Archive" });
  assert.equal(confirmOf("resume", "Punchline"), null);
  assert.equal(confirmOf("restore", "Punchline"), null);
});

test("pictureProblem and followersLine", () => {
  assert.equal(pictureProblem(1000, "image/png"), null);
  assert.equal(pictureProblem(6 * 1024 * 1024, "image/png"), "That image is over 5 MB.");
  assert.match(pictureProblem(1000, "image/gif")!, /JPG, PNG or WebP/);
  assert.equal(followersLine({ newFollowers: 36 }), "Followers · 36 new this week");
  assert.equal(followersLine({ newFollowers: 0 }), "Followers");
});

test("editable, viewable and the Link only line", () => {
  assert.equal(editable("live"), true);
  assert.equal(editable("paused"), true);
  assert.equal(editable("archived"), false);
  assert.equal(editable("suspended"), false);
  assert.equal(viewable(page()), true);
  assert.equal(viewable(page({ visibility: "private" })), false);
  assert.equal(viewable(page({ status: "paused" })), false);
  assert.equal(SEEN.private.line, "The page is hidden, and its events open only by link. Search and Discover leave them out.");
  assert.equal(BUSY, "Pausing or archiving waits till every booking has ended and no refund or payout is open. Only you, the owner, can do it.");
});

test("verifyWord and verifyNeedsLine: where the host stands, and what to finish", () => {
  const v = (state: "none" | "asked" | "verified" | "declined", at: string | null = null) => ({ state, at, link: null, reason: null, missing: [] });
  assert.equal(verifyWord(v("asked", "2026-12-30T10:50:00Z")), "Asked 30 Dec");
  assert.equal(verifyWord(v("asked", "2026-12-31T19:00:00Z")), "Asked 1 Jan"); // India's day
  assert.deepEqual([verifyWord(v("none")), verifyWord(v("declined")), verifyWord(v("verified"))], ["Not verified", "Declined", "Verified"]);
  assert.equal(verifyNeedsLine([], "live", true), null);
  assert.equal(verifyNeedsLine(["logo"], "live", false), "Finish your page first: add a logo.");
  assert.equal(verifyNeedsLine(["logo", "about", "public"], "live", true), "Finish your page first: add a logo, say what you do and make it public.");
});

test("verifyNeedsLine, not live: the owner's button, or who can", () => {
  assert.equal(verifyNeedsLine(["live"], "paused", true), "Press Resume host first.");
  assert.equal(verifyNeedsLine(["logo", "live"], "paused", true), "Finish your page first: add a logo and press Resume host.");
  assert.equal(verifyNeedsLine(["logo", "live"], "archived", true), "Press Restore host first."); // nothing else can be edited till then
  assert.equal(verifyNeedsLine(["logo", "live"], "paused", false), "Only the owner can resume this host.");
  assert.equal(verifyNeedsLine(["live"], "archived", false), "Only the owner can restore this host.");
  for (const owner of [true, false]) assert.equal(verifyNeedsLine(["logo", "live"], "suspended", owner), "Orbit suspended this host.");
});
