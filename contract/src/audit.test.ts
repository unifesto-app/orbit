import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITY_BY, ACTIVITY_PHRASES, isReadAction, READ_ACTIONS, sayAction } from "./audit.ts";
import { OWNER_PAGES, ROLE_PAGES, SaveRole, STAFF_PAGES } from "./roles.ts";

const row = (action: string, o: object = {}) => ({ action, actor: { id: "a", name: "Meera" }, user: null, host: null, amountPaise: null, ...o });
const say = (action: string, o: object = {}) => {
  const s = sayAction(row(action, o));
  return [s.actor, s.by && `· ${s.by}`, s.did].filter(Boolean).join(" ");
};

test("the reads/changes split: every read has a phrase; reads end in a look-only verb", () => {
  for (const a of READ_ACTIONS) assert.ok(ACTIVITY_PHRASES[a], a);
  for (const a of READ_ACTIONS) assert.match(a, /\.(view|search|list|read|stats|pdf)$/, a);
  // ...and every phrase that ends like a read is one.
  for (const a of Object.keys(ACTIVITY_PHRASES)) if (/\.(view|search|list|read|stats|pdf)$/.test(a)) assert.ok(isReadAction(a), a);
  for (const a of Object.keys(ACTIVITY_BY)) assert.ok(ACTIVITY_PHRASES[a], a);
  for (const a of ["people.view", "people.search", "people.list", "careers.resume.read"]) assert.equal(isReadAction(a), true, a);
  for (const a of ["people.suspend", "money.payout.create", "staff.grant", "money.refund", "documents.publish", "nope.view2"]) assert.equal(isReadAction(a), false, a);
});

test("sentences: names only, money from paise, fallbacks for the missing and the unknown", () => {
  assert.equal(say("people.suspend", { user: "Ravi Kumar" }), "Meera suspended Ravi Kumar");
  assert.equal(say("money.payout.create", { host: "Build Club", amountPaise: 4_820_000 }), "Meera approved a payout of ₹48,200 to Build Club");
  assert.equal(say("money.payout.paid"), "Meera marked a payout paid");
  assert.equal(say("people.search"), "Meera searched people");
  assert.equal(say("refunds.approve", { user: "Asha", amountPaise: 50_000 }), "Meera · host admin approved a refund of ₹500 to Asha");
  assert.equal(say("money.refundAsk.approve", { user: "Asha", amountPaise: 50_000 }), "Meera approved a refund of ₹500 to Asha");
  assert.equal(say("people.view"), "Meera opened someone's page");
  assert.equal(say("hosts.archiveAll", { actor: { id: "a", name: null } }), "Someone hosts archive all");
});

test("Activity is the owner's alone: in STAFF_PAGES, never a role's", () => {
  for (const p of OWNER_PAGES) assert.ok((STAFF_PAGES as readonly string[]).includes(p) && !(ROLE_PAGES as readonly string[]).includes(p), p);
  assert.equal(SaveRole.safeParse({ name: "Ops", permissions: ["activity"], reason: "Testing it" }).success, false);
  assert.deepEqual(SaveRole.parse({ name: "Ops", permissions: ["staff", "users"], reason: "Testing it" }).permissions, ["users", "staff"]);
});
