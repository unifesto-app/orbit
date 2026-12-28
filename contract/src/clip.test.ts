import { test } from "node:test";
import assert from "node:assert/strict";
import { ACT_KINDS, Clip, CLIP_WHY, hasClip, readClip, typedClip } from "./clip.ts";
import { EditHost, HostPage, PublicHost } from "./hosts.ts";
import { EditPerson, NewPerson } from "./people.ts";
import { HOST_KINDS } from "./roles.ts";

const T = "4uLU6hMCjMI75M1A2tKUQC", V = "dQw4w9WgXcQ", I = "C1a2B3c4D5e";
const track = `https://open.spotify.com/track/${T}`, video = `https://www.youtube.com/watch?v=${V}`;

test("readClip: each service's links become one plain link and its player", () => {
  for (const s of [track, `${track}?si=abc&utm_source=x`, `${track}/`, `https://open.spotify.com/intl-de/track/${T}?si=1#t`, ` ${track}\n`])
    assert.deepEqual(readClip(s), { kind: "spotify", id: T, url: track, embed: `https://open.spotify.com/embed/track/${T}` }, s);
  for (const s of [video, `https://youtube.com/watch?app=desktop&v=${V}&list=PL1&t=9`, `https://m.youtube.com/watch?v=${V}`, `https://music.youtube.com/watch?v=${V}&si=x`, `https://www.youtube.com/shorts/${V}?feature=share`, `https://youtu.be/${V}?si=x`])
    assert.deepEqual(readClip(s), { kind: "youtube", id: V, url: video, embed: `https://www.youtube-nocookie.com/embed/${V}` }, s);
  for (const [s, at] of [[`https://www.instagram.com/p/${I}/?igsh=x`, "p"], [`https://instagram.com/reel/${I}`, "reel"], [`https://www.instagram.com/reels/${I}/`, "reel"], [`https://www.instagram.com/asha.sings_1/reel/${I}/`, "reel"], [`https://www.instagram.com/asha/p/${I}/`, "p"]])
    assert.deepEqual(readClip(s), { kind: "instagram", id: I, url: `https://www.instagram.com/${at}/${I}/`, embed: `https://www.instagram.com/${at}/${I}/embed/` }, s);
});

test("readClip refuses everything else", () => {
  for (const s of [
    "", "   ", null, undefined, "hello", "javascript:alert(1)", "data:text/html,x", `open.spotify.com/track/${T}`,
    track.replace("https", "http"), `https://evil.com/open.spotify.com/track/${T}`, `https://open.spotify.com.evil.com/track/${T}`, `https://xopen.spotify.com/track/${T}`,
    `https://open.spotify.com@evil.com/track/${T}`, `https://me@open.spotify.com/track/${T}`, `https://me:pw@open.spotify.com/track/${T}`, `https://open.spotify.com:8443/track/${T}`,
    `https://open.spotify.com./track/${T}`, `https://open.spotify.com/playlist/${T}`, `https://open.spotify.com/embed/track/${T}`, `${track}x`, `${track}/evil`, `https://open.spotify.com/track/${T.slice(1)}`,
    `https://open.spotify.com/track/${T.slice(1)}%22`, "https://www.youtube.com/playlist?list=PL1", "https://www.youtube.com/@asha", "https://www.youtube.com/watch", `https://www.youtube.com/watch?v=${V}x`,
    `https://www.youtube.com/watch?v=%22onload=1`, `https://youtu.be/${V}/x`, `https://youtube.com.evil.com/watch?v=${V}`, `https://www.youtube.com/embed/${V}`,
    "https://www.instagram.com/asha/", `https://www.instagram.com/stories/asha/${I}/`, `https://www.instagram.com/a/b/p/${I}/`, `https://www.instagram.com/p/${I}"x/`,
  ])
    assert.equal(readClip(s), null, String(s));
});

test("Clip keeps the plain link and says what to paste; people and hosts take it, or null", () => {
  assert.equal(Clip.parse(`${track}?si=abc`), track);
  assert.equal(Clip.safeParse("https://x.in").error!.issues[0]!.message, CLIP_WHY);
  assert.equal(Clip.safeParse(`${track}?si=${"a".repeat(500)}`).success, false);
  assert.equal(NewPerson.parse({ name: "A", headline: "P" }).clip, null);
  assert.deepEqual(EditPerson.parse({ clip: `https://youtu.be/${V}` }), { clip: video });
  assert.deepEqual(EditHost.parse({ clip: `https://youtu.be/${V}` }), { clip: video });
  assert.deepEqual(EditHost.parse({ clip: null }), { clip: null });
  assert.equal(EditHost.safeParse({ clip: "" }).success, false);
  assert.deepEqual([typedClip("  "), typedClip(`${track}?si=1`), typedClip("x")], [null, track, undefined]);
});

test("hasClip: the kinds that perform; an older API's host has no clip and still reads", () => {
  for (const k of ACT_KINDS) assert.ok(k in HOST_KINDS && hasClip(k));
  assert.equal(hasClip("venue"), false);
  const old = { id: "h", slug: "abc", name: "A", kind: "performer", city: "Pune", verified: false, about: null, website: null, logo: null, banner: null, parent: null, clubs: [] };
  assert.ok(PublicHost.safeParse({ ...old, followers: null, following: null }).success);
  assert.ok(HostPage.safeParse({ ...old, status: "live", visibility: "public", suspendReason: null, followers: 0, owner: true, feePlan: "5+0" }).success);
});
