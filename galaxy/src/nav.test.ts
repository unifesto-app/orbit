import type { Staff, StaffFeature } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { canOpen, crumbFor, home, navFor, opens } from "./app/nav.ts";

const as = (features: StaffFeature[], owner = false): Staff => ({ owner, features, confirmed: true });
const hrefs = (staff: Staff | null) => [
  ...(opens(staff, home) ? [home.href] : []),
  ...navFor(staff).flatMap((s) => s.items.map((i) => i.href)),
];

// Each feature opens the pages its API routes answer (requireFeature in api/src), and a section with none goes.
test("navFor shows only the pages a staff member's features open", () => {
  const cases: [StaffFeature[], string[]][] = [
    [["people"], ["/", "/analytics", "/website", "/prelaunch", "/users", "/notifications", "/careers", "/tickets", "/papers"]],
    [["staff"], ["/", "/users", "/staff", "/documents", "/tickets", "/papers"]],
    [["queues"], ["/", "/support", "/reports", "/rooms", "/tickets", "/papers"]],
    [["hosts"], ["/", "/requests", "/hosts", "/teams", "/events", "/check-in", "/venues", "/slot-holds", "/documents", "/tickets", "/papers"]],
    [
      ["money"],
      ["/", "/money/payments", "/money/bookings", "/money/refunds", "/money/payouts", "/money/payout-accounts", "/money/fees", "/money/failed-webhooks", "/tickets", "/papers"],
    ],
    [["platform"], ["/", "/app-content", "/notifications", "/tickets", "/papers"]],
    [["queues", "staff"], ["/", "/users", "/support", "/reports", "/rooms", "/staff", "/documents", "/tickets", "/papers"]],
  ];
  for (const [features, want] of cases) assert.deepEqual(hrefs(as(features)), want, features.join(", "));
  assert.deepEqual(navFor(as(["queues"])).map((s) => s.title), ["Community", "Company"]);
});

test("the platform owner sees every page", () => {
  const owner = hrefs(as([], true));
  assert.equal(owner.length, 29);
  assert.deepEqual(hrefs(as(["people", "hosts", "queues", "money", "platform", "staff"])), owner);
});

// My papers needs no feature: an account with none still reads and signs its own papers.
test("no staff access sees only My papers", () => {
  assert.deepEqual(hrefs(null), ["/papers"]);
  assert.deepEqual(hrefs(as([])), ["/papers"]);
});

// The page gate: a page under a nav item goes with the item; a path outside the nav shows its own Page not found.
test("canOpen gates a path by its nav item", () => {
  assert.equal(crumbFor("/money/payments/abc")?.href, "/money/payments");
  assert.equal(crumbFor("/nope"), undefined);
  assert.equal(canOpen(as(["queues"]), "/users/x"), false);
  assert.equal(canOpen(as(["queues"]), "/support/x"), true);
  assert.equal(canOpen(as(["queues"]), "/nope"), true);
  for (const path of ["/", "/users/x", "/money/payments/abc", "/staff", "/tickets", "/tokens", "/nope"])
    assert.equal(canOpen(as([], true), path), true, path);
  for (const f of ["people", "hosts", "queues", "money", "platform", "staff"] as const) assert.equal(canOpen(as([f]), "/"), true, f);
  for (const f of ["people", "hosts", "queues", "money", "platform", "staff"] as const) assert.equal(canOpen(as([f]), "/tickets/activity"), true, f);
  assert.equal(canOpen(null, "/"), false);
  assert.equal(canOpen(as([]), "/nope"), false);
  for (const staff of [null, as([]), as(["queues"])])
    for (const path of ["/papers", "/papers/x", "/papers/x/pdf", "/onboarding"]) assert.equal(canOpen(staff, path), true, path);
  assert.equal(canOpen(as(["queues"]), "/documents"), false);
  assert.equal(canOpen(as(["hosts"]), "/documents/host-agreement"), true);
  assert.equal(canOpen(null, "/documents"), false);
});
