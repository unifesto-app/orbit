import { FEATURE_PAGES, featuresOf, pageGroups, ROLE_PAGES, sections, STAFF_FEATURES, STAFF_PAGES, type Staff, type StaffPage } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { canOpen, crumbFor, hasBack, home, navFor, opens, trailFor } from "./app/nav.ts";

const as = (pages: StaffPage[], owner = false): Staff => ({ owner, pages, features: featuresOf(pages), confirmed: true });
const hrefs = (staff: Staff | null) => [
  ...(opens(staff, home) ? [home.href] : []),
  ...navFor(staff).flatMap((s) => s.items.map((i) => i.href)),
];

// Each page is one nav item, so a role's ticks and the side nav can't drift apart.
test("every staff page is exactly one nav item, and the role editor lists them all", () => {
  const items = sections.flatMap((s) => s.items).flatMap((i) => (i.page ? [i.page] : []));
  assert.deepEqual([...items].sort(), [...STAFF_PAGES].sort());
  // The owner's own pages (OWNER_PAGES: Activity) are in no role, so never ticked.
  assert.deepEqual(pageGroups.flatMap((g) => g.pages.map((p) => p.page)).sort(), [...ROLE_PAGES].sort());
  // Every page opened by some old feature, once, so the migration left nobody out.
  assert.deepEqual(STAFF_FEATURES.flatMap((f) => FEATURE_PAGES[f]).sort(), [...ROLE_PAGES].sort());
});

// A page opens its own item; Users opens the Notifications log, Staff and Hosts open Documents.
test("navFor shows only the pages a staff member holds", () => {
  const cases: [StaffPage[], string[]][] = [
    [["refunds"], ["/", "/money/refunds", "/tickets", "/papers"]],
    [["users"], ["/", "/users", "/notifications", "/tickets", "/papers"]],
    [["staff"], ["/", "/staff", "/documents", "/tickets", "/papers"]],
    [["hosts"], ["/", "/hosts", "/documents", "/tickets", "/papers"]],
    [["support", "reports"], ["/", "/support", "/reports", "/tickets", "/papers"]],
    [[...FEATURE_PAGES.platform], ["/", "/app-content", "/notifications", "/tickets", "/papers"]],
  ];
  for (const [pages, want] of cases) assert.deepEqual(hrefs(as(pages)), want, pages.join(", "));
  assert.deepEqual(navFor(as(["support"])).map((s) => s.title), ["Community", "Company"]);
});

test("the platform owner sees every page", () => {
  const owner = hrefs(as([], true));
  assert.equal(owner.length, 29);
  assert.ok(owner.includes("/activity"));
  // Coming soon: Staff can tick Disputes, but no nav shows it and nobody opens it till its page is built.
  assert.ok(!owner.includes("/money/disputes"));
  assert.equal(canOpen(as([], true), "/money/disputes"), false);
  assert.ok(pageGroups.some((g) => g.pages.some((p) => p.page === "disputes")));
  assert.deepEqual(hrefs(as([...STAFF_PAGES])), owner);
});

// My papers needs no page: an account with none still reads and signs its own papers.
test("no staff access sees only My papers", () => {
  assert.deepEqual(hrefs(null), ["/papers"]);
  assert.deepEqual(hrefs(as([])), ["/papers"]);
});

// The page gate: a page under a nav item goes with the item; a path outside the nav shows its own Page not found.
test("canOpen gates a path by its nav item", () => {
  assert.equal(crumbFor("/money/payments/abc")?.href, "/money/payments");
  assert.equal(crumbFor("/nope"), undefined);
  assert.equal(canOpen(as(["support"]), "/users/x"), false);
  assert.equal(canOpen(as(["support"]), "/support/x"), true);
  assert.equal(canOpen(as(["support"]), "/reports/x"), false);
  assert.equal(canOpen(as(["support"]), "/nope"), true);
  assert.equal(canOpen(as(["refunds"]), "/money/payments/abc"), false);
  for (const path of ["/", "/users/x", "/money/payments/abc", "/staff", "/tickets", "/tokens", "/nope"])
    assert.equal(canOpen(as([], true), path), true, path);
  for (const p of STAFF_PAGES) assert.equal(canOpen(as([p]), "/"), true, p);
  for (const p of STAFF_PAGES) assert.equal(canOpen(as([p]), "/tickets/activity"), true, p);
  assert.equal(canOpen(null, "/"), false);
  assert.equal(canOpen(as([]), "/nope"), false);
  for (const staff of [null, as([]), as(["support"])])
    for (const path of ["/papers", "/papers/x", "/papers/x/pdf", "/onboarding"]) assert.equal(canOpen(staff, path), true, path);
  assert.equal(canOpen(as(["support"]), "/documents"), false);
  assert.equal(canOpen(as(["hosts"]), "/documents/host-agreement"), true);
  assert.equal(canOpen(null, "/documents"), false);
});

// As the boards draw it: the section first for Insights, Money, Content and Company alone.
test("trailFor is the breadcrumb up to the nav item", () => {
  const cases: [string, (string | undefined)[], boolean][] = [
    ["/events", [undefined, "Events"], true],
    ["/events/abc", [undefined, "Events"], false],
    ["/requests/abc", [undefined, "Requests"], false],
    ["/support", [undefined, "Support"], true],
    ["/website", ["Insights", "Website"], true],
    ["/money/payments/abc", ["Money", "Payments"], false],
    ["/app-content", ["Content", "App content"], true],
    ["/notifications/broadcasts/abc", ["Content", "Notifications"], false],
    ["/staff", ["Company", "Staff"], true],
    ["/tokens", [undefined, "Design tokens"], true],
    ["/onboarding", [undefined, "Onboarding"], true],
  ];
  for (const [path, want, here] of cases) {
    const t = trailFor(path);
    assert.deepEqual([t?.section, t?.item.label], want, path);
    assert.equal(t?.here, here, path);
  }
  assert.equal(trailFor("/"), null);
  assert.equal(trailFor("/nope"), null);
});

test("hasBack is true where the page draws Back", () => {
  for (const path of ["/activity", "/events/abc", "/money/payments/abc", "/careers/new", "/notifications/broadcasts/new", "/notifications/wording/abc"]) assert.equal(hasBack(path), true, path);
  for (const path of ["/", "/events", "/money/payments", "/notifications/log", "/notifications/broadcasts", "/tickets/connect", "/nope"]) assert.equal(hasBack(path), false, path);
});

// Older HQ builds draw sections from features: one is listed while any of its pages is held.
test("features for older HQ builds", () => {
  assert.deepEqual(featuresOf(["refunds", "staff"]), ["money", "staff"]);
  assert.deepEqual(featuresOf([]), []);
});
