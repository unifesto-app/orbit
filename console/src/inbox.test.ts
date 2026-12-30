import type { InboxRow, Team } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alwaysSent, appOf, appsOf, badge, dayOf, emailNote, groupsOf, hereLine, inviteLine, kindLabel, metaOf, ownerHref, pictureOf, pushNote, readBody, switchBody, timeLabel,
} from "./inbox.ts";

const ID = "6f1c2a3e-1b2c-4d5e-8f90-1a2b3c4d5e6f";

const team = (o: Partial<Team>): Team => ({
  hostId: "h1", kind: "comedy-club", name: "Punchline", owner: false, admin: false, desk: false, events: {}, eventRoles: {}, status: "live", ...o,
});
const admin = team({ admin: true });
const venueAdmin = team({ hostId: "v1", kind: "venue", name: "Kickoff Arena", admin: true });
const desk = team({ hostId: "v1", kind: "venue", name: "Kickoff Arena", desk: true });
const crew = team({ hostId: "j1", name: "Jam Circle", eventRoles: { e1: "crew" } });
const lead = team({ hostId: "j1", name: "Jam Circle", eventRoles: { e1: "lead" } });

test("appsOf: the apps by seat", () => {
  assert.deepEqual(appsOf([admin]), ["launch"]);
  assert.deepEqual(appsOf([venueAdmin]), ["launch", "station"]);
  assert.deepEqual(appsOf([desk]), ["station"]);
  assert.deepEqual(appsOf([crew]), ["launch"]);
  assert.deepEqual(appsOf([lead]), ["launch"]);
  assert.deepEqual(appsOf([]), ["launch"]);
  assert.deepEqual(appsOf([crew, desk]), ["launch", "station"]);
  assert.deepEqual(appsOf([crew, desk, admin]), ["launch", "station"]);
  assert.equal(appOf("station", ["launch", "station"]), "station");
  assert.equal(appOf("crew", ["launch", "station"]), "launch"); // Crew is a role, not an app
  assert.equal(appOf(undefined, ["station"]), "station");
});

test("badge: nothing at 0, the number to 9, then 9+", () => {
  assert.equal(badge(0), null);
  assert.equal(badge(-1), null);
  assert.equal(badge(3), "3");
  assert.equal(badge(10), "9+");
});

// 11 Dec 2026, 6:15 PM in India.
const NOW = Date.parse("2026-12-11T12:45:00Z");

test("day groups and times across the India midnight", () => {
  // 12:10 AM on 11 Dec in India, still 10 Dec in UTC.
  assert.equal(dayOf("2026-12-10T18:40:00Z", NOW), "Today");
  assert.equal(timeLabel("2026-12-10T18:40:00Z", NOW), "12:10 AM");
  // 11:50 PM on 10 Dec in India.
  assert.equal(dayOf("2026-12-10T18:20:00Z", NOW), "Yesterday");
  assert.equal(timeLabel("2026-12-10T15:30:00Z", NOW), "Thu 10 Dec, 9:00 PM");
  assert.equal(dayOf("2026-12-09T18:20:00Z", NOW), "Earlier");
  assert.equal(timeLabel("2026-12-05T06:00:00Z", NOW), "Sat 5 Dec");
  assert.equal(timeLabel("2026-12-11T10:38:00Z", NOW), "4:08 PM");
  assert.equal(timeLabel("garbage", NOW), "");
  const rows = ["2026-12-11T10:00:00Z", "2026-12-10T18:40:00Z", "2026-12-10T15:30:00Z", "2026-12-01T00:00:00Z", "2026-11-26T00:00:00Z"].map((at) => ({ at }));
  assert.deepEqual(
    groupsOf(rows, NOW).map((g) => [g.day, g.rows.length]),
    [["Today", 2], ["Yesterday", 1], ["Earlier", 2]],
  );
});

test("kind words and the meta", () => {
  assert.equal(kindLabel("teamInvite"), "Team invite");
  assert.equal(kindLabel("slotBooked"), "New booking");
  assert.equal(kindLabel("slotCancelled"), "Booking cancelled");
  assert.equal(kindLabel("hostVerifyDeclined"), "Not verified");
  assert.equal(kindLabel("hostOwnerOffered"), "Hand over");
  for (const k of ["hostOwnerAsked", "hostOwnerClosed", "ownerChange"]) assert.equal(kindLabel(k), "Owner change");
  assert.equal(kindLabel("showUpdate"), "Show");
  assert.equal(kindLabel("actLeft"), "Left");
  assert.equal(metaOf({ at: "2026-12-11T10:38:00Z", kind: "payoutPaid", from: "Orbit" }, NOW), "4:08 PM · Payout paid");
  assert.equal(metaOf({ at: "2026-12-11T10:38:00Z", kind: "slotBooked", from: "Kickoff Arena" }, NOW), "4:08 PM · New booking · Kickoff Arena");
});

const row = (o: Partial<InboxRow>) => ({ picture: null, from: "Orbit", ...o }) as Pick<InboxRow, "picture" | "from">;
test("pictureOf: host, event, the letter of from, the orb for Orbit", () => {
  assert.deepEqual(pictureOf(row({ picture: { event: { id: ID, title: "Late Night Laughs", poster: "https://x/p.webp" } } })), { kind: "poster", src: "https://x/p.webp" });
  assert.deepEqual(pictureOf(row({ picture: { host: { id: ID, name: "Punchline", logo: "https://x/l.webp" } } })), { kind: "logo", src: "https://x/l.webp" });
  assert.deepEqual(pictureOf(row({ picture: { host: { id: ID, name: "punchline", logo: null } } })), { kind: "letter", letter: "P" });
  assert.deepEqual(pictureOf(row({ from: "Kickoff Arena" })), { kind: "letter", letter: "K" });
  assert.deepEqual(pictureOf(row({})), { kind: "orb" });
});

test("readBody takes an app of theirs only", () => {
  assert.deepEqual(readBody(["launch"], "launch"), { app: "launch" });
  assert.deepEqual(readBody(["station"], "station", [ID]), { app: "station", ids: [ID] });
  assert.equal(readBody(["launch"], "station"), null);
  assert.equal(readBody(["launch"], "hq"), null);
  assert.equal(readBody(["launch"], "launch", ["nope"]), null);
  assert.equal(readBody(["launch"], "launch", Array(101).fill(ID)), null);
});

test("switchBody: the three switches, one at a time", () => {
  assert.deepEqual(switchBody("quiet", false), { quiet: false });
  assert.deepEqual(switchBody("push.yourHosts", true), { switches: { "push.yourHosts": true } });
  assert.deepEqual(switchBody("email.yourHosts", false), { switches: { "email.yourHosts": false } });
  assert.equal(switchBody("push.near", true), null);
  assert.equal(switchBody("quiet", "yes"), null);
});

test("the aside's words", () => {
  assert.equal(pushNote(["launch"], true), "To Orbit Event Partner");
  assert.equal(pushNote(["launch", "station"], true), "To Orbit Event Partner and Orbit Play Partner");
  assert.equal(pushNote(["launch"], false), "Push is off for this account. Turn it on in the Orbit app.");
  assert.equal(emailNote(null), "No email on this account");
  assert.equal(emailNote("sana@punchline.in"), "To sana@punchline.in");
  for (const teams of [[crew], [crew, desk]]) assert.equal(hereLine("launch", teams), "Messages about your role always reach this Inbox.");
  for (const teams of [[], [admin], [lead], [crew, admin]])
    assert.equal(hereLine("launch", teams), "Messages about your hosts, their events and their team always reach this Inbox.");
  assert.equal(hereLine("station", [desk]), "Bookings and cancellations at Kickoff Arena always reach this Inbox.");
  assert.equal(hereLine("station", [desk, team({ hostId: "v2", kind: "venue", name: "Turf 9", admin: true })]), "Bookings and cancellations at your venues always reach this Inbox.");
  assert.equal(alwaysSent([admin]).length, 6);
  assert.deepEqual(alwaysSent([desk]), ["Sign-in codes and account changes", "Invites to a team", "Replies from support"]);
});

test("inviteLine: the role alone", () => {
  const i = { id: ID, hostId: ID, hostName: "Laugh Riot", accepted: false, eventId: null, eventTitle: null };
  assert.equal(inviteLine({ ...i, role: "admin" }), "Admin");
  assert.equal(inviteLine({ ...i, role: "crew" }), "Desk");
  assert.equal(inviteLine({ ...i, role: "lead", eventId: ID, eventTitle: "Sunday Jam" }), "Event lead on Sunday Jam");
  assert.equal(inviteLine({ ...i, role: "crew", eventId: ID, eventTitle: "Sunday Jam" }), "Crew on Sunday Jam");
});

test("ownerHref: a change of owner opens its host's Team, for its Admins alone", () => {
  // As GET /me/inbox sends them, a venue's from Play Partner's inbox too (api/src/hosts/owner.test.ts asserts the same row).
  const row = (kind: string, host: string): Pick<InboxRow, "kind" | "opens"> => JSON.parse(JSON.stringify({ kind, opens: { to: "host", host } }));
  for (const k of ["hostOwnerOffered", "hostOwnerAsked", "hostOwnerClosed", "ownerChange"]) assert.equal(ownerHref(row(k, "v1"), [admin, venueAdmin]), "/v1/team");
  assert.equal(ownerHref(row("hostOwnerAsked", "v1"), [admin, desk]), null);
  assert.equal(ownerHref(row("hostOwnerAsked", "gone"), [admin]), null);
  assert.equal(ownerHref(row("hostVerified", "h1"), [admin]), null);
  assert.equal(ownerHref({ kind: "hostOwnerAsked", opens: null }, [admin]), null); // a row from before it named its host
});
