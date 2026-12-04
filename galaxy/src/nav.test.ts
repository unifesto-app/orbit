import type { Staff, StaffFeature } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { home, navFor, opens } from "./app/nav.ts";

const as = (features: StaffFeature[], owner = false): Staff => ({ owner, features, confirmed: true });
const hrefs = (staff: Staff | null) => [
  ...(opens(staff, home) ? [home.href] : []),
  ...navFor(staff).flatMap((s) => s.items.map((i) => i.href)),
];

// Each feature opens the pages its API routes answer (requireFeature in api/src), and a section with none goes.
test("navFor shows only the pages a staff member's features open", () => {
  const cases: [StaffFeature[], string[]][] = [
    [["people"], ["/", "/analytics", "/website", "/prelaunch", "/users", "/notifications", "/careers"]],
    [["staff"], ["/", "/users", "/staff"]],
    [["queues"], ["/", "/support", "/reports", "/rooms"]],
    [["hosts"], ["/", "/requests", "/hosts", "/teams", "/events", "/check-in", "/venues", "/slot-holds"]],
    [
      ["money"],
      ["/", "/money/payments", "/money/bookings", "/money/refunds", "/money/payouts", "/money/payout-accounts", "/money/fees", "/money/failed-webhooks"],
    ],
    [["platform"], ["/", "/app-content", "/notifications", "/pm-board"]],
    [["queues", "staff"], ["/", "/users", "/support", "/reports", "/rooms", "/staff"]],
  ];
  for (const [features, want] of cases) assert.deepEqual(hrefs(as(features)), want, features.join(", "));
  assert.deepEqual(navFor(as(["queues"])).map((s) => s.title), ["Community"]);
});

test("the platform owner sees every page", () => {
  const owner = hrefs(as([], true));
  assert.equal(owner.length, 27);
  assert.deepEqual(hrefs(as(["people", "hosts", "queues", "money", "platform", "staff"])), owner);
});

test("no staff access sees nothing", () => {
  assert.deepEqual(hrefs(null), []);
  assert.deepEqual(hrefs(as([])), []);
});
