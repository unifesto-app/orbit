import assert from "node:assert/strict";
import { test } from "node:test";
import type { StaffGrant, StaffRole } from "./roles.ts";
import { chooseRole, roleChangeLine, roleChanges, rolePages, saveRoles, staffPeople, tickedRoles } from "./staffRoles.ts";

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
  // Half saved: Events is ended, so only Hiring is left. And a role someone else gave meanwhile stays.
  assert.deepEqual(ids({ hiring: true, events: false }, [grant("Finance", waits)]), [["hiring"], []]);
  assert.deepEqual(ids({ events: false }, [...theirs, grant("Hiring")]), [[], ["g-events"]]);
});

test("the line says what starts, ends or won't start, and who is told", () => {
  const line = (add: string[], end: StaffGrant[], owner = true, name: string | null = "Meera Pillai") => roleChangeLine({ who: { userId: "u1", name }, grants: end, add: add.map(role), end, owner });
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

test("a tick put back is dropped, so that role follows what someone else does to it", () => {
  const theirs = [grant("Events")];
  const off = chooseRole(theirs, {}, "events", false);
  assert.deepEqual(off, { events: false });
  assert.deepEqual(chooseRole(theirs, off, "events", true), {});
  assert.deepEqual(chooseRole(theirs, chooseRole(theirs, {}, "hiring", true), "hiring", false), {});
  assert.deepEqual(tickedRoles([], chooseRole(theirs, off, "events", true)), []); // ended by someone else: not added back
});

test("ending their last role with Staff says what they added is cancelled, unless another started one keeps it", () => {
  const lead = grant("Lead", { role: { id: "lead", name: "Lead", permissions: ["staff"] } });
  const other = grant("Office", { role: { id: "office", name: "Office", permissions: ["events", "staff"] } });
  const added = (id: string, over: Partial<StaffGrant> = {}) => grant("Finance", { id, userId: "u2", name: "Vikram", addedBy: "u1", ...waits, ...over });
  const line = (grants: StaffGrant[], end = [lead], add: string[] = [], name: string | null = "Meera Pillai") =>
    roleChangeLine({ who: { userId: "u1", name }, grants, add: add.map(role), end, owner: true });
  const her = "Meera and everyone with Staff get the reason by email.";
  const one = "The role Meera added that’s still waiting is cancelled.";
  assert.equal(line([lead, added("a")]), `Lead ends at once. ${one} ${her}`);
  assert.equal(line([lead, added("a"), added("b", { status: "startsLater" })]), `Lead ends at once. The 2 roles Meera added that are still waiting are cancelled. ${her}`);
  assert.equal(line([lead, added("a")], [lead], [], null), "Lead ends at once. The role they added that’s still waiting is cancelled. They and everyone with Staff get the reason by email.");
  assert.equal(line([lead, added("a", { status: "active" })]), `Lead ends at once. ${her}`); // started: it stays
  assert.equal(line([lead, other, added("a")]), `Lead ends at once. ${her}`);
  assert.equal(line([lead, { ...other, ...waits }, added("a")]), `Lead ends at once. ${one} ${her}`); // waiting keeps nothing
  assert.equal(line([lead, other, added("a")], [lead, other]), `Lead and Office end at once. ${one} ${her}`);
  // Swapped for another role with Staff: the ends go first, so the adds still go.
  const swap = roleChangeLine({ who: { userId: "u1", name: "Meera" }, grants: [lead, added("a")], add: [{ ...role("Office"), permissions: ["staff"] }], end: [lead], owner: true });
  assert.equal(swap, `Office starts and Lead ends at once. ${one} ${her}`);
});

test("a save ends first, then adds; one already ended is done but stale, any other refusal stops it", async () => {
  const run = async (refuse: Record<string, string>, add = ["r2"]) => {
    const sent: unknown[] = [];
    const send = async (method: string, path: string, body: unknown) => {
      sent.push([method, path, body]);
      const error = refuse[path];
      return error ? { ok: false as const, error: { error, message: error } } : { ok: true as const, data: [{ id: "n1", roleId: "r2", status: "active" }] as never };
    };
    const r = await saveRoles(send, "u1", add, ["g1", "g2"], "Moved");
    return { sent, got: [r.ended, r.given.map((g) => g.id), r.stale, r.error?.error ?? null] };
  };
  const all = await run({});
  assert.deepEqual(all.sent, [
    ["DELETE", "/galaxy/staff/grants/g1", { reason: "Moved" }],
    ["DELETE", "/galaxy/staff/grants/g2", { reason: "Moved" }],
    ["POST", "/galaxy/staff/grants", { userId: "u1", roleIds: ["r2"], reason: "Moved" }],
  ]);
  assert.deepEqual(all.got, [["g1", "g2"], ["n1"], false, null]);
  const gone = { "/galaxy/staff/grants/g1": "notOpen", "/galaxy/staff/grants/g2": "notOpen" };
  assert.deepEqual((await run(gone)).got, [["g1", "g2"], ["n1"], true, null]);
  assert.deepEqual((await run(gone, [])).got, [["g1", "g2"], [], true, null]);
  const stopped = await run({ "/galaxy/staff/grants/g2": "forbidden" });
  assert.equal(stopped.sent.length, 2);
  assert.deepEqual(stopped.got, [["g1"], [], false, "forbidden"]);
  for (const [code, stale] of [["hasRole", true], ["noRole", true], ["offline", false]] as const)
    assert.deepEqual((await run({ "/galaxy/staff/grants": code })).got, [["g1", "g2"], [], stale, code]);
});
