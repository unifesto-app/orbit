import type { StaffPage, StaffRequest } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { requestsIn, verifyActs } from "./requests.ts";

test("an older API's answer, people asking to host, is no verify asks", () => {
  const page = (...kinds: (StaffRequest["kind"])[]) => ({ requests: kinds.map((kind) => ({ kind }) as StaffRequest), total: kinds.length, page: 1, pageSize: 50 });
  assert.equal(requestsIn("verify", page("verify", "verify")).total, 2);
  for (const old of [page(undefined), page("host"), page("verify", "host")]) assert.deepEqual(requestsIn("verify", old), { requests: [], total: 0, page: 1, pageSize: 50 });
  assert.equal(requestsIn("host", page(undefined)).total, 1);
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
