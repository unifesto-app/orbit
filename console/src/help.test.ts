import type { Team } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { helpApp, helpHref, metaOf, supportBody } from "./help.ts";

const team = (o: Partial<Team>): Team => ({
  hostId: "h1", kind: "comedy-club", name: "Punchline", owner: false, admin: false, desk: false, events: {}, eventRoles: {}, status: "live", ...o,
});
const admin = team({ admin: true });
const venueAdmin = team({ hostId: "v1", kind: "venue", admin: true });
const desk = team({ hostId: "v1", kind: "venue", desk: true });
const crew = team({ eventRoles: { e1: "crew" } });
const lead = team({ eventRoles: { e1: "lead" } });

test("helpApp: Play Partner when every seat is at a venue, else Event Partner; Crew only has none", () => {
  assert.equal(helpApp(undefined, []), "launch");
  assert.equal(helpApp(undefined, [admin]), "launch");
  assert.equal(helpApp(undefined, [lead]), "launch");
  assert.equal(helpApp(undefined, [venueAdmin]), "station");
  assert.equal(helpApp(undefined, [desk]), "station");
  assert.equal(helpApp(undefined, [admin, desk]), "launch");
  assert.equal(helpApp(undefined, [crew, desk]), "station");
  assert.equal(helpApp(undefined, [crew]), null);
  // A lead at a venue's event has no Play Partner.
  assert.equal(helpApp(undefined, [team({ kind: "venue", eventRoles: { e1: "lead" } })]), "launch");
});

test("helpApp: ?app= only when it's one of theirs", () => {
  assert.equal(helpApp("launch", [venueAdmin]), "launch");
  assert.equal(helpApp("station", [admin, desk]), "station");
  assert.equal(helpApp("station", [admin]), "launch");
  for (const x of ["crew", "orbit", ["launch"], 7]) assert.equal(helpApp(x, [admin, crew]), "launch");
  assert.equal(helpApp("launch", [crew]), null);
  assert.equal(helpApp("launch", [crew, desk]), "station"); // a Crew seat opens no Event Partner thread
});

// 11 Dec 2026, 6:15 PM in India.
const NOW = Date.parse("2026-12-11T12:45:00Z");
test("metaOf: who, then when in India", () => {
  const at = "2026-12-08T13:42:00Z";
  assert.equal(metaOf({ from: "person", name: null, at }, NOW), "You · Tue 8 Dec, 7:12 PM");
  assert.equal(metaOf({ from: "staff", name: "Priya", at: "2026-12-11T10:50:00Z" }, NOW), "Priya from Orbit · Today, 4:20 PM");
  assert.equal(metaOf({ from: "staff", name: "Orbit", at }, NOW), "Orbit · Tue 8 Dec, 7:12 PM");
  assert.equal(metaOf({ from: "staff", name: null, at }, NOW), "Orbit · Tue 8 Dec, 7:12 PM");
});

test("helpHref: a reply's row, to the thread in the app it's in", () => {
  assert.equal(helpHref({ to: "help" }, "station", [desk]), "/help?app=station");
  // Written as a lead, answered once they're only Crew (or Crew and Desk): no Event Partner thread to open.
  for (const teams of [[crew], [crew, desk]]) assert.equal(helpHref({ to: "help" }, "launch", teams), null);
  for (const x of [null, undefined, "help", { to: "event", event: "e1" }]) assert.equal(helpHref(x, "launch", [admin]), null);
});

test("supportBody: an app of theirs, and the contract's words", () => {
  assert.deepEqual(supportBody([admin], "launch", "  Hi \n"), { app: "launch", body: "Hi" });
  for (const app of ["station", "crew", "orbit", null]) assert.equal(supportBody([admin], app, "Hi"), null);
  assert.equal(supportBody([crew], "launch", "Hi"), null);
  for (const body of ["", "   ", "x".repeat(2001), "a\u0000b", 7, undefined]) assert.equal(supportBody([admin], "launch", body), null);
});
