import assert from "node:assert/strict";
import { test } from "node:test";
import type { StaffGrant, StaffRole } from "./roles.ts";
import { roleChangeLine, roleChanges, rolePages, staffPeople, tickedRoles } from "./staffRoles.ts";

const role = (name: string): StaffRole => ({ id: name.toLowerCase(), name, permissions: ["events"], holders: 0 });
const grant = (name: string, over: Partial<StaffGrant> = {}): StaffGrant => ({
  id: `g-${name.toLowerCase()}`,
  userId: "u1",
  name: "Meera Pillai",
  role: { id: name.toLowerCase(), name, permissions: ["events"] },
  addedBy: "x",
  status: "active",
  startsAt: "2026-12-09T10:00:00.000Z",
  ...over,
});
const waits = { status: "waitingConfirm", startsAt: null } as const;

test("a role's pages by name, in nav order whatever the role's", () => {
  assert.equal(rolePages(["slot-holds", "events", "check-in"]), "Events, Check-in, Slot holds");
  assert.equal(rolePages([]), "");
});

test("each person once, by name with no name last; someone only waiting isn't listed", () => {
  const people = staffPeople([
    grant("Events", { userId: "u0", name: null }),
    grant("Refunds", { userId: "u2", name: "Vikram Joshi" }),
    grant("Finance", { userId: "u2", name: "Vikram Joshi", ...waits }),
    grant("Insights"),
    grant("Content", { startsAt: "2026-12-06T10:00:00.000Z" }),
    grant("Hiring", { userId: "u3", name: "Asha Nair", ...waits }),
  ]);
  assert.deepEqual(
    people.map((p) => [p.name, p.active.map((g) => g.role.name), p.waiting.map((g) => g.role.name), p.since?.slice(0, 10)]),
    [
      ["Meera Pillai", ["Content", "Insights"], [], "2026-12-06"],
      ["Vikram Joshi", ["Refunds"], ["Finance"], "2026-12-09"],
      [null, ["Events"], [], "2026-12-09"],
    ],
  );
});

test("a save is only what was ticked or unticked: a waiting role counts as ticked, a retired one is never added", () => {
  const offered = [role("Events"), role("Finance"), role("Hiring")];
  const theirs = [grant("Events"), grant("Finance", waits)];
  const ids = (chosen: Record<string, boolean>, now = theirs) => {
    const c = roleChanges(now, tickedRoles(now, chosen), offered);
    return [c.add.map((r) => r.id), c.end.map((g) => g.id)];
  };
  assert.deepEqual(ids({}), [[], []]);
  assert.deepEqual(ids({ hiring: true, events: false }), [["hiring"], ["g-events"]]);
  assert.deepEqual(ids({ finance: false }), [[], ["g-finance"]]); // cancelled
  assert.deepEqual(ids({ retired: true }), [[], []]);
  assert.deepEqual(ids({ events: true }), [[], []]); // unticked, then ticked again
  // Half saved: Events is ended, so only Hiring is left. And a role someone else gave meanwhile stays.
  assert.deepEqual(ids({ hiring: true, events: false }, [grant("Finance", waits)]), [["hiring"], []]);
  assert.deepEqual(ids({ events: false }, [...theirs, grant("Hiring")]), [[], ["g-events"]]);
});

test("the line says what starts, ends or won't start, and who is told", () => {
  const line = (add: string[], end: StaffGrant[], owner = true, name: string | null = "Meera Pillai") => roleChangeLine({ name, add: add.map(role), end, owner });
  const all = "Everyone with Staff gets the reason by email.";
  const her = "Meera and everyone with Staff get the reason by email.";
  assert.equal(line([], []), "");
  assert.equal(line(["Hiring"], []), `Hiring starts at once. ${all}`);
  assert.equal(line(["Hiring", "Content"], []), `Hiring and Content start at once. ${all}`);
  assert.equal(line(["Hiring"], [], false), `Hiring starts once someone else with Staff confirms it. ${all}`);
  assert.equal(line(["Hiring", "Content"], [], false), `Hiring and Content start once someone else with Staff confirms them. ${all}`);
  assert.equal(line([], [grant("Insights")]), `Insights ends at once. ${her}`);
  assert.equal(line([], [grant("A"), grant("B"), grant("C")], false), `A, B and C end at once. ${her}`);
  assert.equal(line([], [grant("Finance", waits)]), `Finance won’t start. ${her}`);
  assert.equal(line(["Hiring"], [grant("Insights")]), `Hiring starts and Insights ends at once. ${her}`);
  assert.equal(line(["Hiring"], [grant("Insights")], false), `Hiring starts once someone else with Staff confirms it. Insights ends at once. ${her}`);
  assert.equal(line(["Hiring"], [grant("Finance", waits)]), `Hiring starts at once. Finance won’t start. ${her}`);
  assert.equal(line([], [grant("Insights")], true, null), "Insights ends at once. They and everyone with Staff get the reason by email.");
});
