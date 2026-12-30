import type { OwnerEvidence, StaffOwnerRequest, StaffPage, StaffRequest } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { bankOpens, opensFrom, ownerActs, ownerWhy, requestsIn, toldOwner, undoWords, verifyActs } from "./requests.ts";

test("an older API's answer, people asking to host, is no verify or owner asks", () => {
  const page = (...kinds: (StaffRequest["kind"])[]) => ({ requests: kinds.map((kind) => ({ kind }) as StaffRequest), total: kinds.length, page: 1, pageSize: 50 });
  assert.equal(requestsIn("verify", page("verify", "verify")).total, 2);
  for (const old of [page(undefined), page("host"), page("verify", "host")]) assert.deepEqual(requestsIn("verify", old), { requests: [], total: 0, page: 1, pageSize: 50 });
  assert.equal(requestsIn("host", page(undefined)).total, 1);
  assert.equal(requestsIn("owner", page("owner")).total, 1);
  for (const old of [page(undefined), page("verify")]) assert.equal(requestsIn("owner", old).total, 0);
});

test("Verify for holders of Hosts, Decline for Requests; none on your own ask or once answered, the platform owner aside", () => {
  const as = (pages: StaffPage[], owner = false) => ({ id: "me", staff: { owner, pages, features: [], confirmed: true } });
  const ask = (by = "u1", status: "open" | "approved" | "declined" | "withdrawn" = "open") => ({ status, user: { id: by, name: null, phone: null, email: null } });
  assert.deepEqual(verifyActs(as(["requests", "hosts"]), ask()), ["verify", "decline"]);
  assert.deepEqual(verifyActs(as(["requests"]), ask()), ["decline"]);
  assert.deepEqual(verifyActs(as(["requests", "hosts"]), ask("me")), []);
  assert.deepEqual(verifyActs(as([], true), ask("me")), ["verify", "decline"]);
  for (const status of ["approved", "declined", "withdrawn"] as const) assert.deepEqual(verifyActs(as([], true), ask("u1", status)), []);
  assert.deepEqual(verifyActs(null, ask()), []);
});

test("a change of owner: Approve and Undo need Hosts and never give the viewer the host; nothing without the evidence", () => {
  const as = (pages: StaffPage[], owner = false, id = "me") => ({ id, staff: { owner, pages, features: [], confirmed: true } });
  const who = (id: string) => ({ id, name: null, phone: null, email: null });
  const ask = { status: "open" as "open" | "approved" | "declined" | "withdrawn", canUndo: false, to: who("isha"), from: who("kabir"), evidence: {} as OwnerEvidence, host: { status: "live" } as StaffOwnerRequest["host"] };
  const both = as(["requests", "hosts"]);
  assert.deepEqual(ownerActs(both, ask), ["approve", "decline"]);
  assert.deepEqual(ownerActs(as(["requests"]), ask), ["decline"]);
  assert.deepEqual(ownerActs(as([], true, "isha"), ask), ["decline"]);
  assert.deepEqual(ownerActs(both, { ...ask, evidence: undefined }), []);
  assert.deepEqual(ownerActs(both, { ...ask, host: { ...ask.host, status: "suspended" } }), ["decline"]);
  assert.deepEqual(ownerActs(null, ask), []);
  const landed = { ...ask, status: "approved" as const, canUndo: true };
  assert.deepEqual(ownerActs(both, landed), ["undo"]);
  assert.deepEqual(ownerActs(as(["requests"]), landed), []);
  assert.deepEqual(ownerActs(as([], true, "kabir"), landed), []);
  assert.deepEqual(ownerActs(both, { ...landed, canUndo: false }), []);
  for (const status of ["declined", "withdrawn"] as const) assert.deepEqual(ownerActs(both, { ...ask, status }), []);
});

test("when an ask may be approved: the day, the time on that day in India, nothing once it's passed or on a hand over", () => {
  const q = { decideFrom: "2027-01-06T10:50:00.000Z" };
  assert.equal(opensFrom(q, Date.parse("2026-12-30T12:00:00Z")), "6 Jan");
  assert.equal(opensFrom(q, Date.parse("2027-01-05T19:00:00Z")), "4:20 pm"); // the 6th in India
  assert.equal(opensFrom(q, Date.parse(q.decideFrom)), null);
  assert.equal(opensFrom({ decideFrom: null }), null);
});

test("the bank account opens 7 days after a change that stands", () => {
  const q = { status: "approved" as const, undoneAt: null, decidedAt: "2027-01-06T10:50:00.000Z" };
  assert.equal(bankOpens(q, Date.parse("2027-01-07T00:00:00Z")), "2027-01-13T10:50:00.000Z");
  assert.equal(bankOpens(q, Date.parse("2027-01-13T10:50:00Z")), null);
  assert.equal(bankOpens({ ...q, undoneAt: q.decidedAt }, Date.parse("2027-01-07T00:00:00Z")), null);
  assert.equal(bankOpens({ ...q, status: "declined" }, Date.parse("2027-01-07T00:00:00Z")), null);
});

test("how our message to the owner went, and a hand over's why", () => {
  assert.deepEqual(toldOwner([{ channel: "push", status: "skipped" }, { channel: "email", status: "delivered" }]), { words: "Email delivered, push not sent", went: true });
  assert.deepEqual(toldOwner([{ channel: "push", status: "failed" }, { channel: "push", status: "sent" }]), { words: "Push sent", went: true });
  assert.deepEqual(toldOwner([{ channel: "email", status: "dropped" }]), { words: "Email failed", went: false });
  assert.deepEqual(toldOwner([]), { words: "No record", went: false });
  assert.deepEqual([ownerWhy({ why: "unreachable" }), ownerWhy({ why: null })], ["Can’t reach them", "Handed over"]);
});

test("an undo says who gets the host back, who reads why, and that later changes go too", () => {
  const who = (id: string) => ({ id, name: id, phone: null, email: null });
  const q = { from: who("Kabir"), to: who("Isha"), owner: who("Isha"), undoesLater: false };
  const say = (x: Partial<typeof q> = {}) => undoWords({ ...q, ...x }, (u) => u.name!);
  assert.deepEqual(say(), { confirm: "Give it back to Kabir", who: "Kabir and Isha read this", line: null });
  assert.equal(say({ owner: who("Dev"), undoesLater: true }).line, "Dev has it now. Every change of owner since this one is undone too.");
  assert.equal(say({ undoesLater: true }).line, "Every change of owner since this one is undone too."); // it came back to them
});
