import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANNELS, EMAIL_SWITCHES, inboxApp, KINDS, PUSH_SWITCHES } from "./notifications.ts";

const kinds = Object.entries(KINDS);

test("106 kinds: the plan's 94, the five host kinds (D1), slotConfirmed (X8), staffInvite and the five staff queue kinds (HQ PR 17)", () =>
  assert.equal(kinds.length, 106));

test("a kind has an inbox exactly when it names whose", () => {
  for (const [name, d] of kinds) assert.equal(d.inbox, d.app !== null, name);
});

test("the twelve staff kinds email, land in HQ's inbox and push to HQ, opening nothing", () => {
  const staff = kinds.filter(([, d]) => d.group === "staff");
  assert.equal(staff.length, 12);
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

test("the role's app: crew, desk, else Event Partner", () => {
  assert.equal(inboxApp("teamRoleStarted", { role: "crew" }), "crew");
  assert.equal(inboxApp("teamRoleStarted", { role: "desk" }), "station");
  assert.equal(inboxApp("teamRoleStarted", { role: "admin" }), "launch");
  assert.equal(inboxApp("teamRemoved", {}), "launch");
  assert.equal(inboxApp("staffRiskyAction"), "hq");
});

test("a Venue's team gets its host notices in Play Partner", () => {
  assert.equal(inboxApp("payoutPaid", { hostKind: "venue" }), "station");
  assert.equal(inboxApp("payoutPaid", {}), "launch");
  assert.equal(inboxApp("teamRoleStarted", { role: "admin", hostKind: "venue" }), "station");
  assert.equal(inboxApp("teamRoleStarted", { role: "crew", hostKind: "comedy-group" }), "crew");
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
  assert.equal(inboxApp("supportReply", { app: "crew" }), "crew");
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

test("the waitlist's alert (plan NB26 WL2): push and inbox, email only when the push can't land, opening Book", () => {
  const d = KINDS.waitlistSeatsFree;
  assert.deepEqual([d.group, d.level, d.push, d.inbox, d.email, d.app, d.opens, d.switch], ["booking", "normal", true, true, "fallback", "orbit", "book", "tickets"]);
  assert.equal(inboxApp("waitlistSeatsFree"), "orbit");
});
