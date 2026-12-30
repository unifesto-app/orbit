import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANNELS, EMAIL_SWITCHES, inboxApp, KINDS, PUSH_SWITCHES } from "./notifications.ts";

const kinds = Object.entries(KINDS);

test("116 kinds: the plan's 94 less three link kinds and plus two on shows (EVENT25), the five host kinds (D1), slotConfirmed (X8), staffInvite, the five staff queue kinds (HQ PR 17), the three venue-ask kinds (B51), the two verify-ask kinds (EVENT23), the four about a host's owner (EVENT27), staffDispute (HQ23) and takenOff (EVENT26)", () =>
  assert.equal(kinds.length, 116));

test("a kind has an inbox exactly when it names whose", () => {
  for (const [name, d] of kinds) assert.equal(d.inbox, d.app !== null, name);
});

test("the fifteen staff kinds email, land in HQ's inbox and push to HQ, opening nothing", () => {
  const staff = kinds.filter(([, d]) => d.group === "staff");
  assert.equal(staff.length, 15);
  for (const [name, d] of staff) {
    assert.deepEqual([d.push, d.inbox, d.email, d.level, d.app, d.opens], [true, true, "always", "must", "hq", null], name);
  }
});

test("no kind uses a channel outside email, push and inbox", () => {
  for (const [name, d] of kinds) {
    const used = [d.email ? "email" : null, d.push ? "push" : null, d.inbox ? "inbox" : null].filter((c) => c !== null);
    assert.ok(used.length > 0, name);
    for (const c of used) assert.ok((CHANNELS as readonly string[]).includes(c), name);
    assert.deepEqual(Object.keys(d).sort(), ["app", "email", "group", "inbox", "level", "opens", "push", "switch", "type", "vars"], name);
  }
});

test("the role's app: Desk's Play Partner, else (Crew too) Event Partner", () => {
  assert.equal(inboxApp("teamRoleStarted", { role: "crew" }), "launch");
  assert.equal(inboxApp("teamRoleStarted", { role: "desk" }), "station");
  assert.equal(inboxApp("teamRoleStarted", { role: "admin" }), "launch");
  assert.equal(inboxApp("teamRemoved", {}), "launch");
  assert.equal(inboxApp("staffRiskyAction"), "hq");
});

test("a Venue's team gets its host notices in Play Partner", () => {
  assert.equal(inboxApp("payoutPaid", { hostKind: "venue" }), "station");
  assert.equal(inboxApp("payoutPaid", {}), "launch");
  assert.equal(inboxApp("teamRoleStarted", { role: "admin", hostKind: "venue" }), "station");
  assert.equal(inboxApp("teamRoleStarted", { role: "crew", hostKind: "comedy-group" }), "launch");
  assert.equal(inboxApp("teamRemoved", { hostKind: "venue" }), "station");
  assert.equal(inboxApp("staffRiskyAction", { hostKind: "venue" }), "hq");
  assert.equal(inboxApp("teamInvite", { hostKind: "venue" }), "orbit");
  // A Venue's own event is run in Event Partner, so its notices stay there.
  assert.equal(inboxApp("eventTakenDown", { hostKind: "venue", eventId: "e1" }), "launch");
});

test("a support reply lands in the app it was asked from, opening Help", () => {
  assert.equal(inboxApp("supportReply", { app: "station" }), "station");
  assert.equal(inboxApp("supportReply", { app: "launch" }), "launch");
  assert.equal(inboxApp("supportReply", { app: "orbit" }), "orbit");
  assert.equal(inboxApp("supportReply", { app: "crew" }), "orbit"); // Crew is a role, not an app
  assert.equal(inboxApp("supportReply", { app: "nope" }), "orbit");
  assert.equal(inboxApp("supportReply"), "orbit");
  assert.equal(KINDS.supportReply.opens, "help");
});

test("every optional kind has a switch, every Must kind none; email switches are push switches", () => {
  for (const [name, d] of kinds) {
    if (d.level === "must") assert.equal(d.switch, null, name);
    else assert.ok((PUSH_SWITCHES as readonly string[]).includes(d.switch!), name);
  }
  for (const s of EMAIL_SWITCHES) assert.ok((PUSH_SWITCHES as readonly string[]).includes(s));
});
