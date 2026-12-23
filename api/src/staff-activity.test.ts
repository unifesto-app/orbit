import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { READ_ACTIONS } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { auditLog, hosts, staffGrants, staffRoles, users } from "./db/schema.ts";
import { ACTIVITY_PAGE } from "./staff-activity.ts";

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const DAY = 86_400_000;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async (name: string) => {
  const p = `8${String(6_100_000 + ++n * 13).padStart(9, "0")}`;
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: p });
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
const get = (who: { access: string }, q = "") => t.call("GET", `/galaxy/activity${q}`, undefined, who.access);
const opened = async (id: string) => (await t.db.select().from(auditLog).where(and(eq(auditLog.actorId, id), eq(auditLog.action, "activity.view")))).length;

test("Activity: the owner's alone, changes or reads, newest first, paged by cursor, opening logged once", async () => {
  const owner = await join("Meera Rao");
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, owner.me.id));
  // Staff with every page a role can hold still don't open it.
  const staff = await join("Vikram Shah");
  for (const roleId of Object.values(t.roles))
    await t.db.insert(staffGrants).values({ userId: staff.me.id, roleId, addedBy: owner.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.equal((await get(staff)).status, 404);
  assert.equal(await opened(staff.me.id), 0);
  // ...and no role can be made with it, at the API or in the table.
  const made = await t.call("POST", "/galaxy/staff/roles", { name: "Auditors", permissions: ["activity"], reason: "Testing it" }, owner.access);
  assert.equal(made.status, 400);
  await assert.rejects(t.db.insert(staffRoles).values({ name: "Sneaky", permissions: ["activity" as never] }));

  const ravi = await join("Ravi Kumar");
  const [host] = await t.db.insert(hosts).values({ name: "Build Club", slug: `build-club-${n}`, kind: "college-club", city: "Hyderabad", ownerId: ravi.me.id, createdBy: ravi.me.id }).returning();
  await t.db.delete(auditLog);
  const base = t.now();
  const rows = Array.from({ length: ACTIVITY_PAGE + 5 }, (_, i) => ({ actorId: staff.me.id, action: "people.suspend", targetUser: ravi.me.id, reason: `r${i}`, at: new Date(base - i * 1000) }));
  await t.db.insert(auditLog).values([
    ...rows,
    { actorId: staff.me.id, action: "people.search", data: { by: "name" }, at: new Date(base + 1000) },
    { actorId: staff.me.id, action: "money.payout.create", targetHost: host!.id, data: { amountPaise: 4_820_000 }, reason: "Event done", at: new Date(base + 2000) },
  ]);

  const first = await get(owner);
  assert.equal(first.status, 200);
  assert.equal(first.body.rows.length, ACTIVITY_PAGE);
  const top = first.body.rows[0];
  assert.deepEqual(
    { action: top.action, actor: top.actor, host: top.host, amountPaise: top.amountPaise, reason: top.reason },
    { action: "money.payout.create", actor: { id: staff.me.id, name: "Vikram Shah" }, host: "Build Club", amountPaise: 4_820_000, reason: "Event done" },
  );
  assert.equal(first.body.rows[1].user, "Ravi Kumar");
  assert.ok(first.body.rows.every((r: { action: string }) => !(READ_ACTIONS as readonly string[]).includes(r.action))); // changes only
  assert.equal(await opened(owner.me.id), 1);

  // Show more: the rest, older, none repeated; not logged again.
  const more = await get(owner, `?before=${first.body.next}`);
  assert.equal(more.status, 200);
  assert.deepEqual(more.body.rows.map((r: { reason: string }) => r.reason), ["r49", "r50", "r51", "r52", "r53", "r54"]);
  assert.equal(more.body.next, null);
  assert.equal(await opened(owner.me.id), 1);

  // Reads: the search, and the opening just logged is there next time.
  const reads = await get(owner, "?view=reads");
  assert.deepEqual(reads.body.rows.map((r: { action: string }) => r.action), ["people.search", "activity.view"]);
  assert.equal(await opened(owner.me.id), 2);

  for (const q of ["?view=all", "?before=nope"]) assert.equal((await get(owner, q)).status, 400, q);
});

test("Activity's cursor: equal times page cleanly, and an unknown or other view's row gives an empty page", async () => {
  const [owner] = await t.db.select().from(users).where(eq(users.platformOwner, true));
  const who = await join("Asha Nair");
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, owner!.id));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, who.me.id));
  await t.db.delete(auditLog);
  const same = new Date(t.now() - DAY);
  await t.db.insert(auditLog).values(Array.from({ length: ACTIVITY_PAGE + 10 }, (_, i) => ({ actorId: who.me.id, action: "hosts.verify", reason: `s${i}`, at: same })));
  const [read] = await t.db.insert(auditLog).values({ actorId: who.me.id, action: "people.view", at: same }).returning();
  const first = await get(who);
  const rest = await get(who, `?before=${first.body.next}`);
  const ids = [...first.body.rows, ...rest.body.rows].map((r: { id: string }) => r.id);
  assert.equal(ids.length, ACTIVITY_PAGE + 10);
  assert.equal(new Set(ids).size, ids.length); // none skipped, none twice
  assert.equal(rest.body.next, null);
  for (const q of [`?before=${read!.id}`, "?view=reads&before=" + first.body.next, "?before=00000000-0000-4000-8000-000000000000"]) {
    const r = await get(who, q);
    assert.deepEqual([r.status, r.body.rows, r.body.next], [200, [], null], q);
  }
});

// Every action the API writes reads as a sentence, not its fallback: any "a.b" string in a file that writes the log.
test("every audit action the API writes has its phrase", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { ACTIVITY_PHRASES } = await import("@orbit/contract");
  const root = new URL("./", import.meta.url);
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "db/schema.ts");
  const missing = new Set<string>();
  const keys = Object.keys(ACTIVITY_PHRASES);
  for (const f of files) {
    const src = readFileSync(new URL(f, root), "utf8");
    if (!/auditLog|audit\(/.test(src)) continue;
    for (const [, a] of src.matchAll(/"([a-z][a-zA-Z]*(?:\.[a-zA-Z]+)+)"/g)) if (!ACTIVITY_PHRASES[a!]) missing.add(`${f}: ${a}`);
    // A built one, `money.refundAsk.${verdict}`: some phrase under its prefix.
    for (const [, p] of src.matchAll(/`([a-z][a-zA-Z]*(?:\.[a-zA-Z]+)*\.)\$\{/g)) if (!keys.some((k) => k.startsWith(p!))) missing.add(`${f}: ${p}*`);
  }
  assert.deepEqual([...missing], []);
});
