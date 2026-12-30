import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import sharp from "sharp";
import { feeTerms, Me } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { auditLog, bookings, events, hosts, inboxItems, payments, refunds, staffGrants, staffRoles, teamRoles, ticketTypes, users, venueAsks, venues } from "../db/schema.ts";
import { eventTeamOf, onHost } from "./access.ts";

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(2_000_000 + ++n * 11).padStart(9, "0")}`;
const e164 = (p: string) => `+91${p}`;
const HOUR = 3600_000, DAY = 24 * HOUR;

const verify = async (to: string, extra: object = {}) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to })).status, 200);
  return t.call("POST", "/auth/code/verify", { to, code: t.lastCode(e164(to)), device, ...extra });
};
const join = async (p = phone()) => {
  const v = await verify(p);
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const me = async (u: P) => (await as(u)("GET", "/me", undefined)).body;
const startHost = async (u: P) => (await as(u)("POST", "/hosts", { name: "Punchline Collective", kind: "comedy-group", city: "Hyderabad" })).body;
// Only one platform owner may exist, so hand it over.
const makeOwner = async (u: P) => {
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, u.me.id));
};
const give = async (u: P, ...features: string[]) => {
  for (const feature of features as (keyof typeof t.roles)[])
    await t.db.insert(staffGrants).values({ userId: u.me.id, roleId: t.roles[feature], addedBy: u.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
};
const audits = async (action: string) => (await t.db.select().from(auditLog)).filter((a) => a.action === action);
// Adds a confirmed Admin to a host: invite, accept, confirm.
const addAdmin = async (owner: P, hostId: string, who: P) => {
  const inv = await as(owner)("POST", `/hosts/${hostId}/team`, { to: who.p });
  assert.equal((await as(who)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  assert.equal((await as(owner)("POST", `/hosts/${hostId}/team/${inv.body.id}/confirm`)).status, 200);
  return inv.body.id as string;
};

test("start a host", async () => {
  const a = await join();
  const bad = [{ kind: "nope", city: "Hyderabad" }, { kind: "comedy-group", city: "Atlantis" }];
  for (const b of bad) assert.equal((await as(a)("POST", "/hosts", { name: "X", ...b })).status, 400);
  const h = await startHost(a);
  assert.match(h.slug, /^punchline-collective-[0-9a-f]{6}$/);
  assert.deepEqual((await me(a)).teams, [{ hostId: h.id, kind: "comedy-group", name: "Punchline Collective", owner: true, admin: true, desk: false, events: {}, eventRoles: {}, status: "live" }]);
  for (let i = 0; i < 4; i++) assert.equal((await as(a)("POST", "/hosts", { name: "More", kind: "other", city: "Hyderabad" })).status, 201);
  const r = await as(a)("POST", "/hosts", { name: "Sixth", kind: "other", city: "Hyderabad" });
  assert.equal(r.status, 429);
  assert.equal(r.body.error, "tooMany");
});

test("admin invite by phone: accept, then confirm", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  assert.equal(inv.status, 201);
  assert.equal(inv.body.status, "waiting");
  assert.ok(t.notices.some((x) => x.kind === "teamInvite" && (x.to as any).contact === e164(b.p)));
  assert.equal((await as(b)("GET", "/me/invites")).body.length, 1);
  assert.equal((await as(b)("POST", `/invites/${inv.body.id}/accept`)).body.status, "accepted");
  assert.deepEqual((await me(b)).teams, []);
  assert.ok(t.notices.some((x) => x.kind === "teamAccepted" && (x.to as any).userId === a.me.id));
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`)).status, 200);
  assert.deepEqual((await me(b)).teams, [{ hostId: h.id, kind: "comedy-group", name: "Punchline Collective", owner: false, admin: true, desk: false, events: {}, eventRoles: {}, status: "live" }]);
});

test("desk invite accepted: the adder hears it started, as Desk, in Play Partner", async () => {
  const a = await join(), b = await join();
  const h = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p, role: "desk" });
  assert.equal(inv.status, 201);
  assert.equal((await as(b)("POST", `/invites/${inv.body.id}/accept`)).body.status, "started");
  const told = t.notices.filter((x) => x.kind === "teamAccepted" && (x.to as any).userId === a.me.id);
  assert.equal(told.length, 1);
  assert.equal((told[0]!.data as any).role, "desk");
  const items = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, a.me.id), eq(inboxItems.kind, "teamAccepted")));
  assert.deepEqual(items.map((i) => [i.app, i.text]), [["station", "Riya Kapoor is on the counter now, as Desk."]]);
  // The accepter hears their Desk role started, in Play Partner.
  const mine = t.notices.filter((x) => x.kind === "teamRoleStarted" && (x.to as any).userId === b.me.id);
  assert.equal(mine.length, 1);
  assert.deepEqual([mine[0]!.key, mine[0]!.data], [inv.body.id, { hostId: h.id, hostName: "Pixel Lounge", role: "desk" }]);
  const started = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, b.me.id), eq(inboxItems.kind, "teamRoleStarted")));
  assert.deepEqual(started.map((i) => [i.app, i.text]), [["station", "You’re on the team as Desk."]]);
});

test("an Admin's accept starts nothing yet: one teamRoleStarted, as admin, on confirm", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  const started = () => t.notices.filter((x) => x.kind === "teamRoleStarted" && (x.to as any).userId === b.me.id);
  assert.equal((await as(b)("POST", `/invites/${inv.body.id}/accept`)).body.status, "accepted");
  assert.equal(started().length, 0);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`)).status, 200);
  assert.equal(started().length, 1);
  assert.equal((started()[0]!.data as any).role, "admin");
});

test("invite responses don't reveal accounts", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const on = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  const off = await as(a)("POST", `/hosts/${h.id}/team`, { to: phone() });
  const strip = ({ id, contact, ...rest }: any) => rest;
  assert.equal(on.status, off.status);
  assert.deepEqual(strip(on.body), strip(off.body));
});

test("who can do what on a team", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const h = await startHost(a);
  await addAdmin(a, h.id, b);
  assert.equal((await as(c)("POST", `/hosts/${h.id}/team`, { to: phone() })).status, 404); // not on the team
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: c.p });
  const wrong = await as(d)("POST", `/invites/${inv.body.id}/accept`);
  assert.equal(wrong.status, 404);
  assert.equal(wrong.body.error, "notFound");
  assert.equal((await as(c)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  assert.equal((await as(b)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`)).status, 404); // another Admin, not the adder
  assert.deepEqual((await me(c)).teams, []);
});

test("an invite expires after 14 days; re-inviting works", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const old = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  t.tick(14 * DAY + 1);
  const acc = await as(b)("POST", `/invites/${old.body.id}/accept`);
  assert.equal(acc.status, 409);
  const again = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  assert.equal(again.status, 201);
  const [row] = await t.db.select().from(teamRoles).where(eq(teamRoles.id, old.body.id));
  assert.equal(row!.endReason, "expired");
});

test("removal and leaving", async () => {
  const a = await join(), b = await join(), c = await join();
  const h = await startHost(a);
  const sb = await addAdmin(a, h.id, b);
  await addAdmin(a, h.id, c);
  const seatA = (await t.db.select().from(teamRoles).where(eq(teamRoles.userId, a.me.id)))[0]!.id;
  const own = await as(b)("DELETE", `/hosts/${h.id}/team/${seatA}`);
  assert.equal(own.status, 403);
  assert.equal(own.body.error, "owner");
  const left = await as(a)("POST", `/hosts/${h.id}/leave`);
  assert.equal(left.status, 403);
  assert.equal(left.body.error, "owner");
  assert.equal((await as(c)("DELETE", `/hosts/${h.id}/team/${sb}`)).status, 204);
  assert.ok(t.notices.some((x) => x.kind === "teamRemoved" && (x.to as any).userId === b.me.id));
  assert.deepEqual((await me(b)).teams, []);
  assert.equal((await as(c)("POST", `/hosts/${h.id}/leave`)).status, 204);
  assert.deepEqual((await me(c)).teams, []);
});

test("staff: owner's grants start at once, Staff told; others' need a third holder", async () => {
  const owner = await join(), x = await join(), y = await join(), z = await join();
  await makeOwner(owner);
  const g = await as(owner)("POST", "/galaxy/staff/grants", { userId: x.me.id, roleIds: [t.roles.staff, t.roles.people], reason: "for the team" });
  assert.equal(g.status, 201);
  assert.deepEqual(g.body.map((r: { status: string }) => r.status), ["active", "active"]);
  assert.deepEqual((await me(x)).staff.features.sort(), ["people", "staff"]);
  assert.ok(t.notices.some((n) => n.kind === "staffGrantAdded" && (n.to as { userId: string }).userId === owner.me.id));
  // Another holder of Staff is told too.
  const w = await join(), v = await join();
  await give(w, "staff");
  assert.equal((await as(owner)("POST", "/galaxy/staff/grants", { userId: v.me.id, roleIds: [t.roles.platform], reason: "for the team" })).status, 201);
  assert.ok(t.notices.some((n) => n.kind === "staffGrantAdded" && (n.to as { userId: string }).userId === w.me.id && (n.data as { userId: string }).userId === v.me.id));

  // x (Staff) gives z a role: waits for a confirm
  const gz = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
  assert.equal(gz.body[0].status, "waitingConfirm");
  const id = gz.body[0].id;
  assert.equal((await as(x)("POST", `/galaxy/staff/grants/${id}/confirm`, { reason: "checked it" })).body.error, "self");
  await give(z, "staff"); // z holds Staff, but is the person
  const zs = await as(z)("POST", `/galaxy/staff/grants/${id}/confirm`, { reason: "checked it" });
  assert.equal(zs.status, 403);
  assert.equal(zs.body.error, "self");
  await give(y, "staff");
  assert.equal((await as(y)("POST", `/galaxy/staff/grants/${id}/confirm`, { reason: "checked it" })).status, 200);
  assert.ok((await me(z)).staff.features.includes("hosts"));

  assert.equal((await as(y)("DELETE", `/galaxy/staff/grants/${id}`, { reason: "left the team" })).status, 204);
  assert.ok(!(await me(z)).staff.features.includes("hosts"));

  const nobody = await join();
  assert.equal((await as(nobody)("GET", "/galaxy/staff")).status, 404);
  for (const a of ["staff.grant", "staff.confirm", "staff.end"]) assert.ok((await audits(a)).length >= 1, a);
});

test("people: suspend and lift", async () => {
  const owner = await join(), staff = await join(), a = await join(), b = await join(), peopleOnly = await join();
  await makeOwner(owner);
  await give(staff, "people", "staff");
  await give(peopleOnly, "people");
  const sole = await startHost(a);
  const shared = await startHost(a);
  await addAdmin(a, shared.id, b);
  const s = as(staff);
  assert.equal((await s("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "", until: null })).status, 400);
  const r = await s("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "fraud report", until: null });
  assert.equal(r.status, 200);
  const dead = await as(a)("GET", "/me");
  assert.equal(dead.status, 403);
  assert.equal(dead.body.error, "suspended");
  const status = async (id: string) => (await t.db.select().from(hosts).where(eq(hosts.id, id)))[0]!.status;
  assert.equal(await status(sole.id), "suspended");
  assert.equal(await status(shared.id), "live");
  const sus = (await audits("people.suspend")).find((x) => x.targetUser === a.me.id);
  assert.equal(sus?.reason, "fraud report");

  assert.equal((await s("POST", `/galaxy/people/${a.me.id}/lift`, { reason: "cleared" })).status, 200);
  assert.equal(await status(sole.id), "live");
  assert.equal((await audits("people.lift")).find((x) => x.targetUser === a.me.id)?.reason, "cleared");

  const self = await s("POST", `/galaxy/people/${staff.me.id}/suspend`, { reason: "oops", until: null });
  assert.equal(self.body.error, "self");
  const own = await s("POST", `/galaxy/people/${owner.me.id}/suspend`, { reason: "coup", until: null });
  assert.equal(own.body.error, "owner");
  const ns = await as(peopleOnly)("POST", `/galaxy/people/${staff.me.id}/suspend`, { reason: "nope", until: null });
  assert.equal(ns.status, 403);
  assert.equal(ns.body.error, "needsStaff");
  // The audit log records actions taken; a refused attempt changes nothing and writes nothing.
  assert.equal((await audits("people.suspend")).length, 1);
});

test("people: search", async () => {
  const staff = await join(), other = await join(), nobody = await join();
  await give(staff, "people");
  const r = await as(staff)("GET", `/galaxy/people?q=${encodeURIComponent(e164(other.p))}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 1);
  assert.equal(r.body[0].id, other.me.id);
  assert.equal(r.body[0].phone, e164(other.p));
  assert.equal((await audits("people.search")).length, 1);
  const lite = await join();
  await give(lite, "staff");
  const m = await as(lite)("GET", `/galaxy/people?q=${encodeURIComponent(e164(other.p))}`);
  assert.equal(m.body[0].phone, `+91 ••••••${other.p.slice(-4)}`);
  assert.equal((await as(staff)("GET", "/galaxy/people?q=ab")).status, 400);
  assert.equal((await as(nobody)("GET", "/galaxy/people?q=abcdef")).status, 404);
});

test("people: list and detail", async () => {
  const staff = await join(), lite = await join(), nobody = await join(), a = await join(), gone = await join();
  await give(staff, "people");
  await give(lite, "staff");
  await t.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, gone.me.id));
  await t.db.update(users).set({ city: "Hyderabad" }).where(eq(users.id, a.me.id)); // seen by nobody else, staff included
  const l = await as(staff)("GET", "/galaxy/people");
  assert.equal(l.status, 200);
  assert.equal(l.body.page, 1);
  assert.ok(l.body.people.some((x: any) => x.id === a.me.id && x.phone === e164(a.p)));
  assert.ok(!l.body.people.some((x: any) => x.id === gone.me.id));
  assert.ok(l.body.people.every((x: any) => !("city" in x)));
  assert.equal((await audits("people.list")).length, 1);
  for (const u of [lite, nobody]) {
    assert.equal((await as(u)("GET", "/galaxy/people")).status, 404);
    assert.equal((await as(u)("GET", `/galaxy/people/${a.me.id}`)).status, 404);
  }
  const d = await as(staff)("GET", `/galaxy/people/${a.me.id}`);
  assert.equal(d.status, 200);
  assert.equal(d.body.phone, e164(a.p));
  assert.equal(d.body.waitlistedAt, null);
  await t.db.update(users).set({ waitlistedAt: new Date("2026-11-18T06:30:00Z") }).where(eq(users.id, a.me.id)); // merged from the old waitlist
  assert.equal((await as(staff)("GET", `/galaxy/people/${a.me.id}`)).body.waitlistedAt, "2026-11-18T06:30:00.000Z");
  assert.ok(!("city" in d.body));
  assert.equal((await audits("people.view")).filter((x) => x.targetUser === a.me.id).length, 2);
  assert.equal((await audits("people.view")).length, 2);
  for (const id of [gone.me.id, "nope"]) {
    const r = await as(staff)("GET", `/galaxy/people/${id}`);
    assert.equal(r.status, 404);
    assert.equal(r.body.error, "notFound");
  }
});

test("people: detail hides views, and staff access unless the viewer holds Staff", async () => {
  const owner = await join(), po = await join(), both = await join(), target = await join(), gone = await join();
  await makeOwner(owner);
  await give(po, "people");
  await give(both, "people", "staff");
  const first = await as(po)("GET", `/galaxy/people/${target.me.id}`);
  const second = await as(po)("GET", `/galaxy/people/${target.me.id}`);
  assert.equal(first.status, 200);
  assert.ok(!second.body.history.some((h: any) => h.action === "people.view"));
  assert.equal(second.body.staff, null);
  assert.equal(second.body.owner, null);

  const g = await as(owner)("POST", "/galaxy/staff/grants", { userId: target.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
  assert.equal(g.status, 201);
  const full = await as(both)("GET", `/galaxy/people/${target.me.id}`);
  assert.ok(Array.isArray(full.body.staff));
  assert.ok(full.body.staff.includes("hosts"));
  assert.equal(full.body.owner, false);
  assert.ok(full.body.history.some((h: any) => h.action === "staff.grant"));
  assert.ok(!full.body.history.some((h: any) => h.action === "people.view"));
  const lite = await as(po)("GET", `/galaxy/people/${target.me.id}`);
  assert.ok(!lite.body.history.some((h: any) => h.action.startsWith("staff.")));
  assert.equal(lite.body.staff, null);

  await t.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, gone.me.id));
  const found = await as(po)("GET", `/galaxy/people?q=${encodeURIComponent("Riya")}`);
  assert.equal(found.status, 200);
  assert.ok(!found.body.some((x: any) => x.id === gone.me.id));
  const byPhone = await as(both)("GET", `/galaxy/people?q=${encodeURIComponent(e164(gone.p))}`);
  assert.equal(byPhone.body.length, 0);
});

test("people: every 20th list read in a day tells each People holder, counted per reader", async () => {
  const a = await join(), b = await join();
  await give(a, "people");
  await give(b, "people");
  const heavy = () => t.notices.filter((n) => n.kind === "staffHeavyPaging" && (n.data as any).by === a.me.id);
  for (let i = 0; i < 19; i++) assert.equal((await as(a)("GET", "/galaxy/people")).status, 200);
  for (let i = 0; i < 5; i++) await as(b)("GET", "/galaxy/people"); // b's reads are b's own count
  assert.equal(heavy().length, 0);
  await as(a)("GET", "/galaxy/people");
  const sent = heavy();
  // Every People holder hears, the reader included; other tests' holders may be here too.
  assert.ok([a, b].every((p) => sent.some((n) => (n.to as any).userId === p.me.id)));
  assert.ok(sent.every((n) => (n.data as any).pages === 20));
  await as(a)("GET", "/galaxy/people");
  assert.equal(heavy().length, sent.length); // the 21st is quiet
});

// ---------- after review ----------

const setStatus = (id: string, status: string) => t.db.update(hosts).set({ status: status as any }).where(eq(hosts.id, id));
const statusOf = async (id: string) => (await t.db.select().from(hosts).where(eq(hosts.id, id)))[0]!.status;
const grantIdOf = async (userId: string, feature: string) =>
  (await t.db.select().from(staffGrants).where(eq(staffGrants.userId, userId))).find((g) => g.roleId === t.roles[feature as "staff"] && !g.endedAt)!.id;

test("admins see who accepted", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  const waiting = (await as(a)("GET", `/hosts/${h.id}/team`)).body.invites[0];
  assert.equal(waiting.acceptedBy, null);
  // Its role and when it went, so the Admin sees what it's for and the days it has left.
  assert.equal(waiting.role, "admin");
  assert.equal(waiting.sentAt, new Date(t.now()).toISOString());
  await as(b)("POST", `/invites/${inv.body.id}/accept`);
  assert.equal((await as(a)("GET", `/hosts/${h.id}/team`)).body.invites[0].acceptedBy, "Riya Kapoor");
});

test("one open place per person on a host", async () => {
  const a = await join(), x = await join();
  const mail = `x${++n}@example.com`;
  await t.db.update(users).set({ email: mail, emailVerifiedAt: new Date() }).where(eq(users.id, x.me.id));
  const h = await startHost(a);
  const byPhone = await as(a)("POST", `/hosts/${h.id}/team`, { to: x.p });
  const byMail = await as(a)("POST", `/hosts/${h.id}/team`, { to: mail });
  assert.equal((await as(x)("POST", `/invites/${byPhone.body.id}/accept`)).status, 200);
  const second = await as(x)("POST", `/invites/${byMail.body.id}/accept`);
  assert.equal(second.status, 409);
  assert.equal(second.body.error, "onTeam");
  await as(a)("POST", `/hosts/${h.id}/team/${byPhone.body.id}/confirm`);
  assert.equal((await me(x)).teams.length, 1);
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${byPhone.body.id}`)).status, 204);
  assert.equal((await as(x)("GET", `/hosts/${h.id}/team`)).status, 404);
});

test("suspension and hosts: two Admins, paused, timed", async () => {
  const staff = await join(), a = await join(), b = await join();
  await give(staff, "people");
  const s = as(staff);
  const h = await startHost(a);
  await addAdmin(a, h.id, b);
  await s("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "first", until: null });
  assert.equal(await statusOf(h.id), "live");
  await s("POST", `/galaxy/people/${b.me.id}/suspend`, { reason: "second", until: null });
  assert.equal(await statusOf(h.id), "suspended");

  const c = await join();
  const paused = await startHost(c);
  await setStatus(paused.id, "paused");
  await s("POST", `/galaxy/people/${c.me.id}/suspend`, { reason: "paused one", until: null });
  assert.equal(await statusOf(paused.id), "paused");
  await s("POST", `/galaxy/people/${c.me.id}/lift`, { reason: "back" });
  assert.equal(await statusOf(paused.id), "paused");

  const d = await join();
  const mine = await startHost(d);
  const until = new Date(t.now() + HOUR).toISOString();
  assert.equal((await s("POST", `/galaxy/people/${d.me.id}/suspend`, { reason: "cool off", until })).status, 200);
  assert.equal(await statusOf(mine.id), "suspended");
  t.tick(HOUR + 1);
  const back = await verify(d.p, { device: { ...device, id: (d as any).device } });
  assert.equal(back.body.step, "signedIn");
  assert.equal(await statusOf(mine.id), "live");
  assert.equal((await t.db.select().from(users).where(eq(users.id, d.me.id)))[0]!.suspendedAt, null);
});

test("hosts started at once meet the limit", async () => {
  const a = await join();
  const rs = await Promise.all(Array.from({ length: 8 }, () => as(a)("POST", "/hosts", { name: "Race", kind: "other", city: "Hyderabad" })));
  assert.equal(rs.filter((r) => r.status === 201).length, 5);
  assert.equal(rs.filter((r) => r.status === 429).length, 3);
});

test("three invites to one contact at once", async () => {
  const a = await join();
  const h = await startHost(a);
  const to = phone();
  const rs = await Promise.all([1, 2, 3].map(() => as(a)("POST", `/hosts/${h.id}/team`, { to })));
  // The losers meet the waiting invite, or the one-a-day cap on the address.
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
  assert.ok(rs.filter((r) => r.status !== 201).every((r) => (r.status === 409 && r.body.error === "invited") || (r.status === 429 && r.body.error === "tooMany")));
});

test("bad ids are 404 JSON", async () => {
  const a = await join();
  const h = await startHost(a);
  for (const m of ["POST", "DELETE"]) {
    const r = await as(a)(m, `/hosts/${h.id}/team/not-a-uuid${m === "POST" ? "/confirm" : ""}`);
    assert.equal(r.status, 404);
    assert.equal(r.body.error, "notFound");
  }
  const dashes = await as(a)("GET", `/hosts/${"-".repeat(36)}/team`);
  assert.equal(dashes.status, 404);
  assert.equal(dashes.body.error, "notFound");
  const nope = await as(a)("GET", "/nope");
  assert.equal(nope.status, 404);
  assert.equal(nope.body.error, "notFound");
});

test("ending Staff ends the waiting grants that person added", async () => {
  const x = await join(), y = await join(), w = await join(), z = await join();
  await give(x, "staff");
  await give(y, "staff");
  await give(w, "staff");
  const gz = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
  assert.equal(gz.body[0].status, "waitingConfirm");
  assert.equal((await as(y)("DELETE", `/galaxy/staff/grants/${await grantIdOf(x.me.id, "staff")}`, { reason: "removed for cause" })).status, 204);
  const r = await as(w)("POST", `/galaxy/staff/grants/${gz.body[0].id}/confirm`, { reason: "checked it" });
  assert.equal(r.status, 409);
});

test("two DELETEs at once on one grant", async () => {
  const x = await join(), y = await join(), z = await join();
  await give(x, "staff");
  await give(y, "staff");
  const gz = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
  const before = (await audits("staff.end")).length;
  const rs = await Promise.all([as(y), as(y)].map((f) => f("DELETE", `/galaxy/staff/grants/${gz.body[0].id}`, { reason: "no longer needed" })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409]);
  assert.equal(rs.find((r) => r.status === 409)!.body.error, "notOpen");
  assert.equal((await audits("staff.end")).length - before, 1);
});

test("a confirm and a cancel of one waiting grant at once both answer, never a deadlock", async () => {
  const x = await join(), y = await join(), w = await join();
  await give(x, "staff");
  await give(y, "staff");
  await give(w, "staff");
  for (let i = 0; i < 4; i++) {
    const z = await join();
    const g = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
    const rs = await Promise.all([
      as(y)("POST", `/galaxy/staff/grants/${g.body[0].id}/confirm`, { reason: "checked it" }),
      as(w)("DELETE", `/galaxy/staff/grants/${g.body[0].id}`, { reason: "not needed" }),
    ]);
    assert.ok(rs.every((r) => r.status < 500), JSON.stringify(rs.map((r) => r.status)));
  }
});

test("a confirm after the invite lapsed", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  await as(b)("POST", `/invites/${inv.body.id}/accept`);
  t.tick(14 * DAY + 1);
  const r = await as(a)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "lapsed");
});

test("withdrawing someone else's invite tells the adder", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  await addAdmin(a, h.id, b);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: phone() });
  assert.equal((await as(b)("DELETE", `/hosts/${h.id}/team/${inv.body.id}`)).status, 204);
  assert.ok(t.notices.some((x) => x.kind === "teamInviteWithdrawn" && (x.to as any).userId === a.me.id));
});

test("two suspended Admins; lifting one lifts the host", async () => {
  const staff = await join(), a = await join(), b = await join();
  await give(staff, "people");
  const s = as(staff);
  const h = await startHost(a);
  await addAdmin(a, h.id, b);
  await s("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "first", until: null });
  await s("POST", `/galaxy/people/${b.me.id}/suspend`, { reason: "second", until: null });
  assert.equal(await statusOf(h.id), "suspended");
  assert.equal((await s("POST", `/galaxy/people/${a.me.id}/lift`, { reason: "cleared" })).status, 200);
  assert.equal(await statusOf(h.id), "live");
});

test("the last answering Admin leaves: the host goes on hold", async () => {
  const staff = await join(), a = await join(), b = await join();
  await give(staff, "people");
  const h = await startHost(a);
  await addAdmin(a, h.id, b);
  await as(staff)("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "owner away", until: null });
  assert.equal(await statusOf(h.id), "live"); // b still answers
  assert.equal((await as(b)("POST", `/hosts/${h.id}/leave`)).status, 204);
  assert.equal(await statusOf(h.id), "suspended");
});

test("a lapsed accept doesn't block a new invite", async () => {
  const a = await join(), x = await join();
  const mail = `lapse${++n}@example.com`;
  await t.db.update(users).set({ email: mail, emailVerifiedAt: new Date() }).where(eq(users.id, x.me.id));
  const h = await startHost(a);
  const byPhone = await as(a)("POST", `/hosts/${h.id}/team`, { to: x.p });
  assert.equal((await as(x)("POST", `/invites/${byPhone.body.id}/accept`)).status, 200);
  t.tick(14 * DAY + 1);
  const byMail = await as(a)("POST", `/hosts/${h.id}/team`, { to: mail });
  assert.equal(byMail.status, 201);
  assert.equal((await as(x)("POST", `/invites/${byMail.body.id}/accept`)).status, 200);
  const [old] = await t.db.select().from(teamRoles).where(eq(teamRoles.id, byPhone.body.id));
  assert.equal(old!.endReason, "expired");
});

test("a lapsed suspension is cleared once, with an audit row", async () => {
  const staff = await join(), a = await join();
  await give(staff, "people");
  const until = new Date(t.now() + HOUR).toISOString();
  await as(staff)("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "cool off", until });
  t.tick(HOUR + 1);
  const back = await verify(a.p, { device: { ...device, id: (a as any).device } });
  assert.equal(back.body.step, "signedIn");
  assert.equal((await audits("people.lapse")).filter((x) => x.targetUser === a.me.id).length, 1);
  await verify(a.p, { device: { ...device, id: (a as any).device } });
  assert.equal((await audits("people.lapse")).filter((x) => x.targetUser === a.me.id).length, 1);
});

test("Staff-only search: exact only; People may search by name", async () => {
  const s = await join(), p = await join(), other = await join();
  await give(s, "staff");
  await give(p, "people");
  const name = (await t.db.select().from(users).where(eq(users.id, other.me.id)))[0]!.name!;
  assert.equal((await as(s)("GET", `/galaxy/people?q=${encodeURIComponent(name)}`)).status, 400);
  assert.equal((await as(s)("GET", `/galaxy/people?q=${encodeURIComponent(e164(other.p))}`)).status, 200);
  assert.equal((await as(p)("GET", `/galaxy/people?q=${encodeURIComponent(name)}`)).status, 200);
});

test("staff routes need a written reason, and write it to the audit", async () => {
  const x = await join(), y = await join(), z = await join();
  await give(x, "staff");
  await give(y, "staff");
  const open = async () => (await t.db.select().from(staffGrants).where(eq(staffGrants.userId, z.me.id))).filter((g) => !g.endedAt);
  for (const reason of [undefined, "ab"]) {
    const body = { userId: z.me.id, roleIds: [t.roles.hosts], ...(reason === undefined ? {} : { reason }) };
    assert.equal((await as(x)("POST", "/galaxy/staff/grants", body)).status, 400);
  }
  assert.equal((await open()).length, 0);
  const g = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "new hire" });
  const id = g.body[0].id;
  for (const body of [undefined, {}, { reason: "ab" }]) {
    assert.equal((await as(y)("POST", `/galaxy/staff/grants/${id}/confirm`, body)).status, 400);
    assert.equal((await as(y)("DELETE", `/galaxy/staff/grants/${id}`, body)).status, 400);
  }
  assert.equal((await open())[0]!.startsAt, null); // still waiting, still open
  assert.equal((await as(y)("POST", `/galaxy/staff/grants/${id}/confirm`, { reason: "met them" })).status, 200);
  assert.equal((await as(y)("DELETE", `/galaxy/staff/grants/${id}`, { reason: "role changed" })).status, 204);
  const last = async (a: string) => (await audits(a)).filter((r) => r.targetUser === z.me.id).at(-1)?.reason;
  assert.equal(await last("staff.grant"), "new hire");
  assert.equal(await last("staff.confirm"), "met them");
  assert.equal(await last("staff.end"), "role changed");
});

test("a people search stores how, and the ids, never the query", async () => {
  const s = await join(), other = await join();
  await give(s, "people");
  await as(s)("GET", `/galaxy/people?q=${encodeURIComponent(e164(other.p))}`);
  // Rows come back in no set order, so take the one this searcher wrote, not the last.
  const row = (await audits("people.search")).find((a) => a.actorId === s.me.id)!;
  assert.deepEqual(row.data, { by: "phone", results: [other.me.id] });
  assert.ok(!JSON.stringify(row.data).includes(other.p));
});

test("changing phone frees the old number on the owner's seat", async () => {
  const a = await join();
  const h = await startHost(a);
  const np = phone();
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: np });
  const ch = await as(a)("PUT", "/me/phone", { to: np, code: t.lastCode(e164(np)) });
  assert.equal(ch.status, 200);
  const [seat] = await t.db.select().from(teamRoles).where(eq(teamRoles.userId, a.me.id));
  assert.equal(seat!.contact, `user:${a.me.id}`);
  assert.equal((await as(a)("GET", `/hosts/${h.id}/team`)).status, 200);
  assert.equal((await me(a)).teams.length, 1);
  await join(a.p); // a new account signs up with the old number
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: a.p });
  assert.equal(inv.status, 201);
});

test("people search with Staff only", async () => {
  const s = await join(), nobody = await join(), other = await join();
  await give(s, "staff");
  const q = `/galaxy/people?q=${encodeURIComponent(e164(other.p))}`;
  assert.equal((await as(s)("GET", q)).status, 200);
  assert.equal((await as(nobody)("GET", q)).status, 404);
});

// ---------- roles the platform owner makes (Galaxy staff overhaul, PR 5) ----------

const role = async (owner: P, name: string, permissions: string[]) => {
  const r = await as(owner)("POST", "/galaxy/staff/roles", { name, permissions, reason: "new team" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as { id: string; name: string; permissions: string[]; holders: number };
};
const hold = (u: P, roleId: string) =>
  t.db.insert(staffGrants).values({ userId: u.me.id, roleId, addedBy: u.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
const openGrant = async (userId: string, roleId: string) =>
  (await t.db.select().from(staffGrants).where(eq(staffGrants.userId, userId))).find((g) => g.roleId === roleId && !g.endedAt)!.id;
const roleIdOf = (a: { data: unknown }) => (a.data as { roleId: string }).roleId;

test("roles: only the platform owner makes, edits and retires them; holders of Staff read them", async () => {
  const owner = await join(), s = await join(), nobody = await join();
  await makeOwner(owner);
  await give(s, "staff");
  const body = { name: "Support", permissions: ["support"], reason: "new team" };
  const logged = async () => (await t.db.select().from(auditLog)).length;
  const before = await logged();
  const no = await as(s)("POST", "/galaxy/staff/roles", body);
  assert.equal(no.status, 403);
  assert.equal(no.body.error, "notOwner");
  const made = await as(owner)("POST", "/galaxy/staff/roles", { ...body, permissions: ["support", "users", "support"] });
  assert.equal(made.status, 201);
  assert.deepEqual(made.body.permissions, ["users", "support"]); // once each, in STAFF_PAGES order
  const id = made.body.id;
  for (const b of [{ name: "Support desk", permissions: ["support"], reason: "rename it" }, { retire: true, reason: "not needed" }]) {
    const r = await as(s)("PATCH", `/galaxy/staff/roles/${id}`, b);
    assert.equal(r.status, 403);
    assert.equal(r.body.error, "notOwner");
  }
  const list = await as(s)("GET", "/galaxy/staff/roles");
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.find((r: { id: string }) => r.id === id), { id, name: "Support", permissions: ["users", "support"], holders: 0 });
  assert.ok(list.body.some((r: { name: string }) => r.name === "Hosts and events")); // a starter role
  for (const [m, path] of [["GET", "/galaxy/staff/roles"], ["POST", "/galaxy/staff/roles"], ["PATCH", `/galaxy/staff/roles/${id}`]])
    assert.equal((await as(nobody)(m!, path!, m === "GET" ? undefined : body)).status, 404);
  // A feature name from before pages isn't a page.
  for (const bad of [{ ...body, permissions: [] }, { ...body, permissions: ["root"] }, { ...body, permissions: ["people"] }, { ...body, name: " " }, { name: "X", permissions: ["users"] }])
    assert.equal((await as(owner)("POST", "/galaxy/staff/roles", bad)).status, 400);
  const dup = await as(owner)("POST", "/galaxy/staff/roles", { ...body, name: " SUPPORT " });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, "nameTaken");
  // Only the create was logged, with its before and after, and everyone with Staff was told.
  assert.equal((await logged()) - before, 1);
  const [row] = (await audits("staff.role.create")).filter((a) => roleIdOf(a) === id);
  assert.deepEqual(row!.data, { roleId: id, before: null, after: { name: "Support", permissions: ["users", "support"] } });
  assert.equal(row!.reason, "new team");
  assert.ok(t.notices.some((n) => n.kind === "staffRiskyAction" && (n.data as any).action === "staff.role.create" && (n.to as any).userId === s.me.id));
});

test("roles: an edit reaches every holder on their next request; a retired role gives nothing and isn't given", async () => {
  const owner = await join(), a = await join(), b = await join(), c = await join();
  await makeOwner(owner);
  const r = await role(owner, "Ops", ["hosts"]);
  assert.equal((await as(owner)("POST", "/galaxy/staff/grants", { userId: a.me.id, roleIds: [r.id], reason: "joins ops" })).status, 201);
  assert.equal((await as(owner)("POST", "/galaxy/staff/grants", { userId: b.me.id, roleIds: [r.id], reason: "joins ops" })).status, 201);
  // /me keeps its shape: the pages (and the features older HQ builds read), never the roles.
  for (const u of [a, b]) assert.deepEqual((await me(u)).staff, { owner: false, pages: ["hosts"], features: ["hosts"], confirmed: true });
  assert.equal((await as(a)("GET", "/galaxy/people")).status, 404);
  const grants = (await as(owner)("GET", "/galaxy/staff")).body.filter((g: { userId: string }) => g.userId === a.me.id);
  assert.deepEqual(grants.map((g: { role: unknown; status: string }) => [g.role, g.status]), [[{ id: r.id, name: "Ops", permissions: ["hosts"] }, "active"]]);

  const e = await as(owner)("PATCH", `/galaxy/staff/roles/${r.id}`, { name: "Operations", permissions: ["users", "hosts"], reason: "ops answers people" });
  assert.equal(e.status, 200);
  assert.deepEqual(e.body, { id: r.id, name: "Operations", permissions: ["users", "hosts"], holders: 2 });
  for (const u of [a, b]) assert.deepEqual((await me(u)).staff.pages, ["users", "hosts"]);
  for (const u of [a, b]) assert.deepEqual((await me(u)).staff.features, ["people", "hosts"]);
  assert.equal((await as(a)("GET", "/galaxy/people")).status, 200);
  const [edit] = (await audits("staff.role.edit")).filter((x) => roleIdOf(x) === r.id);
  assert.deepEqual(edit!.data, { roleId: r.id, before: { name: "Ops", permissions: ["hosts"] }, after: { name: "Operations", permissions: ["users", "hosts"] }, alsoEnded: [] });

  // Retired with holders (only by hand: the API refuses it), it gives them nothing at once.
  await t.db.update(staffRoles).set({ endedAt: new Date(t.now()) }).where(eq(staffRoles.id, r.id));
  for (const u of [a, b]) assert.equal((await me(u)).staff, null);
  assert.equal((await as(a)("GET", "/galaxy/people")).status, 404);
  const g = await as(owner)("POST", "/galaxy/staff/grants", { userId: c.me.id, roleIds: [r.id], reason: "joins ops" });
  assert.equal(g.status, 404);
  assert.equal(g.body.error, "noRole");
  const ed = await as(owner)("PATCH", `/galaxy/staff/roles/${r.id}`, { name: "Ops again", permissions: ["hosts"], reason: "bring it back" });
  assert.equal(ed.status, 409);
  assert.equal(ed.body.error, "notOpen");
  assert.ok(!(await as(owner)("GET", "/galaxy/staff/roles")).body.some((x: { id: string }) => x.id === r.id));
});

test("roles: retiring waits until nobody holds it, waiting or started; the name is free again", async () => {
  const owner = await join(), s = await join(), x = await join(), y = await join();
  await makeOwner(owner);
  await give(s, "staff");
  const r = await role(owner, "Finance", ["payments"]);
  const w = await as(s)("POST", "/galaxy/staff/grants", { userId: x.me.id, roleIds: [r.id], reason: "joins finance" });
  assert.equal(w.body[0].status, "waitingConfirm");
  const retire = () => as(owner)("PATCH", `/galaxy/staff/roles/${r.id}`, { retire: true, reason: "folded into ops" });
  const no = await retire();
  assert.equal(no.status, 409);
  assert.equal(no.body.error, "inUse");
  assert.equal((await as(s)("GET", "/galaxy/staff/roles")).body.find((z: { id: string }) => z.id === r.id).holders, 1);
  const a = await as(owner)("POST", "/galaxy/staff/grants", { userId: y.me.id, roleIds: [r.id], reason: "joins finance" });
  assert.equal(a.body[0].status, "active");
  assert.equal((await as(owner)("DELETE", `/galaxy/staff/grants/${w.body[0].id}`, { reason: "never started" })).status, 204);
  assert.equal((await retire()).body.error, "inUse"); // y still holds it
  assert.equal((await as(owner)("DELETE", `/galaxy/staff/grants/${a.body[0].id}`, { reason: "left finance" })).status, 204);
  const ok = await retire();
  assert.equal(ok.status, 200);
  const [row] = (await audits("staff.role.retire")).filter((z) => roleIdOf(z) === r.id);
  assert.deepEqual(row!.data, { roleId: r.id, before: { name: "Finance", permissions: ["payments"] }, after: null, alsoEnded: [] });
  assert.equal((await retire()).body.error, "notOpen");
  const g = await as(owner)("POST", "/galaxy/staff/grants", { userId: y.me.id, roleIds: [r.id], reason: "joins finance" });
  assert.equal(g.body.error, "noRole");
  await role(owner, "finance", ["payments", "users"]); // a retired role's name can be used again
});

test("roles: two roles sharing a permission; ending one keeps it", async () => {
  const owner = await join(), p = await join();
  await makeOwner(owner);
  const desk = await role(owner, "Support desk", ["users", "support"]);
  const safety = await role(owner, "Safety", ["support"]);
  const g = await as(owner)("POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [desk.id, safety.id, desk.id], reason: "support lead" });
  assert.equal(g.status, 201);
  assert.equal(g.body.length, 2); // one grant per role
  assert.deepEqual((await me(p)).staff.features, ["people", "queues"]); // each once
  const added = t.notices.find((n) => n.kind === "staffGrantAdded" && (n.data as { userId: string }).userId === p.me.id)!;
  assert.deepEqual([...(added.data as { roles: string[] }).roles].sort(), ["Safety", "Support desk"]);
  assert.equal((await as(owner)("DELETE", `/galaxy/staff/grants/${await openGrant(p.me.id, desk.id)}`, { reason: "moved to safety" })).status, 204);
  assert.deepEqual((await me(p)).staff.features, ["queues"]);
  assert.equal((await as(p)("GET", "/galaxy/support")).status, 200);
  assert.equal((await as(p)("GET", "/galaxy/people")).status, 404);
  const ended = t.notices.find((n) => n.kind === "staffGrantEnded" && (n.data as { userId: string }).userId === p.me.id)!;
  assert.equal((ended.data as { role: string }).role, "Support desk");
  const [end] = (await audits("staff.end")).filter((a) => a.targetUser === p.me.id);
  assert.deepEqual((end!.data as { role: unknown }).role, { id: desk.id, name: "Support desk", permissions: ["users", "support"] });
  // The same role again while one is open: refused.
  const again = await as(owner)("POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [safety.id], reason: "again" });
  assert.equal(again.status, 409);
  assert.equal(again.body.error, "hasRole");
});

test("roles: losing Staff takes waiting adds only once no role gives Staff", async () => {
  const owner = await join(), x = await join(), y = await join(), w = await join(), z = await join(), v = await join();
  await makeOwner(owner);
  await give(y, "staff");
  await give(w, "staff");
  const leads = await role(owner, "Leads", ["users", "staff"]);
  await give(x, "staff");
  await hold(x, leads.id);
  const first = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
  assert.equal(first.body[0].status, "waitingConfirm");
  // Staff ends on one role, but Leads still gives it: the add stands.
  assert.equal((await as(y)("DELETE", `/galaxy/staff/grants/${await openGrant(x.me.id, t.roles.staff)}`, { reason: "role changed" })).status, 204);
  assert.equal((await as(w)("POST", `/galaxy/staff/grants/${first.body[0].id}/confirm`, { reason: "checked it" })).status, 200);
  // Ending Leads takes their last Staff, and the add still waiting with it.
  const second = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.platform], reason: "for the team" });
  assert.equal((await as(y)("DELETE", `/galaxy/staff/grants/${await openGrant(x.me.id, leads.id)}`, { reason: "left" })).status, 204);
  assert.equal((await as(w)("POST", `/galaxy/staff/grants/${second.body[0].id}/confirm`, { reason: "checked it" })).status, 409);

  // An edit that takes Staff from a role takes its holders' waiting adds too.
  const gate = await role(owner, "Gatekeepers", ["staff"]);
  await hold(v, gate.id);
  const third = await as(v)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.money], reason: "for the team" });
  assert.equal(third.body[0].status, "waitingConfirm");
  assert.equal((await as(owner)("PATCH", `/galaxy/staff/roles/${gate.id}`, { name: "Gatekeepers", permissions: ["users"], reason: "no more adds" })).status, 200);
  assert.equal((await as(w)("POST", `/galaxy/staff/grants/${third.body[0].id}/confirm`, { reason: "checked it" })).status, 409);
  const [edit] = (await audits("staff.role.edit")).filter((a) => roleIdOf(a) === gate.id);
  assert.deepEqual((edit!.data as { alsoEnded: string[] }).alsoEnded, [third.body[0].id]);
  // v no longer holds Staff, but is told of the edit that took it and their add.
  assert.ok(t.notices.some((n) => n.kind === "staffRiskyAction" && (n.data as any).action === "staff.role.edit" && (n.to as any).userId === v.me.id));
});

test("roles: refusals change nothing and write no audit row", async () => {
  const owner = await join(), p = await join();
  await makeOwner(owner);
  const r = await role(owner, "Moderators", ["support"]);
  assert.equal((await as(owner)("POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [r.id], reason: "joins mods" })).status, 201);
  const gone = await role(owner, "Old desk", ["support"]);
  assert.equal((await as(owner)("PATCH", `/galaxy/staff/roles/${gone.id}`, { retire: true, reason: "not needed" })).status, 200);
  const logged = async () => (await t.db.select().from(auditLog)).length;
  const before = await logged();
  const tries: [string, string, object, string][] = [
    ["PATCH", `/galaxy/staff/roles/${r.id}`, { retire: true, reason: "not needed" }, "inUse"],
    ["PATCH", `/galaxy/staff/roles/${gone.id}`, { name: "Old desk", permissions: ["support"], reason: "bring it back" }, "notOpen"],
    ["POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [gone.id], reason: "joins desk" }, "noRole"],
    ["POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [t.roles.people, r.id], reason: "again" }, "hasRole"],
  ];
  for (const [m, path, body, error] of tries) assert.equal((await as(owner)(m, path, body)).body.error, error);
  assert.equal(await logged(), before);
  assert.deepEqual((await me(p)).staff.features, ["queues"]); // the hasRole try gave People with nothing
});

test("roles: a non-owner's add of a role with Staff and Money waits for a second holder", async () => {
  const owner = await join(), s = await join(), s2 = await join(), p = await join();
  await makeOwner(owner);
  await give(s, "staff");
  await give(s2, "staff");
  const fin = await role(owner, "Finance leads", ["payments", "staff"]);
  const g = await as(s)("POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [fin.id], reason: "runs finance" });
  assert.equal(g.body[0].status, "waitingConfirm");
  assert.equal((await me(p)).staff, null);
  assert.equal((await as(s2)("POST", `/galaxy/staff/grants/${g.body[0].id}/confirm`, { reason: "met them" })).status, 200);
  assert.deepEqual((await me(p)).staff.features, ["money", "staff"]);
  const [row] = (await audits("staff.confirm")).filter((a) => a.targetUser === p.me.id);
  assert.deepEqual((row!.data as { role: unknown }).role, { id: fin.id, name: "Finance leads", permissions: ["payments", "staff"] });
});

test("roles: two changes at once that take someone's last Staff still take their waiting adds", async () => {
  const owner = await join(), y1 = await join(), y2 = await join();
  await makeOwner(owner);
  await give(y1, "staff");
  await give(y2, "staff");
  for (let i = 0; i < 6; i++) {
    const x = await join(), z = await join();
    const leads = await role(owner, `Race leads ${i}`, ["staff"]);
    await give(x, "staff");
    await hold(x, leads.id);
    const add = await as(x)("POST", "/galaxy/staff/grants", { userId: z.me.id, roleIds: [t.roles.hosts], reason: "for the team" });
    assert.equal(add.body[0].status, "waitingConfirm");
    // Two ends, or an end and an edit taking Staff from the other role, sent together.
    const [g1, g2] = [await openGrant(x.me.id, t.roles.staff), await openGrant(x.me.id, leads.id)];
    const rs = await Promise.all([
      as(y1)("DELETE", `/galaxy/staff/grants/${g1}`, { reason: "removed for cause" }),
      i % 2
        ? as(y2)("DELETE", `/galaxy/staff/grants/${g2}`, { reason: "removed for cause" })
        : as(owner)("PATCH", `/galaxy/staff/roles/${leads.id}`, { name: leads.name, permissions: ["users"], reason: "no more adds" }),
    ]);
    assert.deepEqual(rs.map((r) => r.status < 300), [true, true]);
    assert.ok(!(await me(x)).staff?.features.includes("staff"));
    const [w] = await t.db.select().from(staffGrants).where(eq(staffGrants.id, add.body[0].id));
    assert.ok(w!.endedAt, `run ${i}: the waiting add was left`);
  }
});

// Last in the file: it ends every open grant, so the platform owner starts as the only holder of Staff.
test("deletion: another holder of Staff through any role lets the platform owner go; a waiting or retired one doesn't", async () => {
  await t.db.update(staffGrants).set({ endedAt: new Date(t.now()) }).where(isNull(staffGrants.endedAt));
  const owner = await join(), waits = await join(), retired = await join(), holds = await join();
  await makeOwner(owner);
  const blocked = async () => (await as(owner)("GET", "/me/deletion", undefined)).body.blockers.some((b: { kind: string }) => b.kind === "onlyStaffHolder");
  assert.equal(await blocked(), true);
  const both = await role(owner, "People and staff", ["users", "staff"]);
  await t.db.insert(staffGrants).values({ userId: waits.me.id, roleId: both.id, addedBy: owner.me.id, addedAt: new Date(t.now()) }); // not confirmed
  const old = await role(owner, "Old staff", ["staff", "hosts"]);
  await hold(retired, old.id);
  await t.db.update(staffRoles).set({ endedAt: new Date(t.now()) }).where(eq(staffRoles.id, old.id));
  assert.equal(await blocked(), true);
  await hold(holds, both.id);
  assert.equal(await blocked(), false);
});

// Each page is its own permission (owner, 8 Dec 2026: "need each section/page access"): a role with one page of a
// section reads that page's routes and none of its neighbours'.
test("pages: a role opens only the pages it names, not the rest of their section", async () => {
  const owner = await join(), a = await join();
  await makeOwner(owner);
  await hold(a, (await role(owner, "Refund desk", ["refunds", "teams", "venues"])).id);
  assert.deepEqual((await me(a)).staff, { owner: false, pages: ["teams", "venues", "refunds"], features: ["hosts", "money"], confirmed: true });
  const opens = ["/galaxy/money/refunds", "/galaxy/teams", "/galaxy/venues", "/galaxy/dashboard", "/galaxy/pm/board"];
  const shut = ["/galaxy/money/payments", "/galaxy/money/payouts", "/galaxy/money/fees", "/galaxy/money/payout-accounts", "/galaxy/money/failed-webhooks",
    "/galaxy/bookings", "/galaxy/hosts", "/galaxy/events", "/galaxy/slot-holds", "/galaxy/check-in", "/galaxy/event-requests", "/galaxy/people?q=abc",
    "/galaxy/support", "/galaxy/analytics", "/galaxy/app-content", "/galaxy/staff", "/galaxy/documents"];
  for (const path of opens) assert.equal((await as(a)("GET", path)).status, 200, path);
  for (const path of shut) assert.equal((await as(a)("GET", path)).status, 404, path);
  // Writes too: Refunds alone doesn't refund a payment, start a payout, check an account, set fees or cancel a booking.
  const id = "00000000-0000-4000-8000-000000000000";
  for (const [m, path] of [["POST", `/galaxy/money/payments/${id}/refund`], ["POST", "/galaxy/money/payouts"], ["POST", `/galaxy/money/payout-accounts/${id}/verify`],
    ["PUT", `/galaxy/money/fees/${id}`], ["POST", `/galaxy/bookings/${id}/cancel`]])
    assert.equal((await as(a)(m!, path!, { reason: "Host asked" })).status, 404, path);
  // The Dashboard sends only its pages' blocks: refunds waiting, no revenue (Payments) and no host numbers (Hosts).
  const d = (await as(a)("GET", "/galaxy/dashboard")).body;
  assert.ok(d.waiting && "refunds" in d.waiting && !("payouts" in d.waiting));
  assert.ok(!d.revenue && !d.hosts && !d.people);
});

// ---------- Event seats (B10): an Event lead and Crew on one event ----------

const newEvent = async (u: P, hostId: string, title = "Open Mic Night") => {
  const r = await as(u)("POST", `/hosts/${hostId}/events`, { title });
  assert.equal(r.status, 201);
  return r.body.id as string;
};
// The event ends `endsIn` from now, after two hours.
const timed = (id: string, endsIn: number) =>
  t.db.update(events).set({ startsAt: new Date(t.now() + endsIn - 2 * HOUR), endsAt: new Date(t.now() + endsIn) }).where(eq(events.id, id));
// The access helper's answer, as every event route will read it (B11).
const roleOn = async (eventId: string, u: P) => (await eventTeamOf(t.db, eventId, u.me.id, t.now()))?.role ?? null;
// Invited to an event and accepted; a lead also confirmed by whoever added them.
const seatOn = async (by: P, eventId: string, who: P, role: "lead" | "crew") => {
  const inv = await as(by)("POST", `/events/${eventId}/team`, { to: who.p, role });
  assert.equal(inv.status, 201, JSON.stringify(inv.body));
  assert.equal((await as(who)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  if (role === "lead") assert.equal((await as(by)("POST", `/events/${eventId}/team/${inv.body.id}/confirm`)).status, 200);
  return inv.body.id as string;
};
const inbox = (kind: string, u: P) => t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, u.me.id), eq(inboxItems.kind, kind)));

test("event lead: invite, accept, and nothing starts until the Admin who added them confirms", async () => {
  const a = await join(), b = await join(), c = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await addAdmin(a, h.id, c);
  const inv = await as(a)("POST", `/events/${e}/team`, { to: b.p, role: "lead" });
  assert.equal(inv.status, 201);
  const sent = t.notices.find((x) => x.kind === "teamInvite" && (x.to as any).contact === e164(b.p))!;
  assert.deepEqual(sent.data, { seatId: inv.body.id, hostId: h.id, hostName: "Punchline Collective", eventId: e, eventTitle: "Open Mic Night", role: "lead" });
  assert.deepEqual((await as(b)("GET", "/me/invites?events=1")).body, [
    { id: inv.body.id, hostId: h.id, hostName: "Punchline Collective", role: "lead", accepted: false, eventId: e, eventTitle: "Open Mic Night" },
  ]);
  assert.deepEqual((await as(b)("GET", "/me/invites")).body, []); // builds from before event seats don't ask for them
  assert.equal((await as(b)("POST", `/invites/${inv.body.id}/accept`)).body.status, "accepted");
  const told = t.notices.filter((x) => x.kind === "teamAccepted" && (x.to as any).userId === a.me.id);
  assert.deepEqual(told.at(-1)!.data, { seatId: inv.body.id, hostId: h.id, eventId: e, name: "Riya Kapoor", role: "lead" });
  // Accepted isn't started: nothing on the event, nothing in /me, no notice.
  assert.equal(await roleOn(e, b), null);
  assert.deepEqual((await me(b)).teams, []);
  assert.equal((await as(b)("GET", `/events/${e}/team`)).status, 404);
  assert.ok(!t.notices.some((x) => x.kind === "teamRoleStarted" && (x.to as any).userId === b.me.id));
  // The confirm can't be skipped: not by the lead, not by another Admin, not through the host's own confirm.
  assert.equal((await as(b)("POST", `/events/${e}/team/${inv.body.id}/confirm`)).status, 404);
  assert.equal((await as(c)("POST", `/events/${e}/team/${inv.body.id}/confirm`)).status, 404);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`)).status, 404);
  assert.equal(await roleOn(e, b), null);
  // The adder confirms: it starts, once, and they hear it in Event Partner.
  assert.equal((await as(a)("POST", `/events/${e}/team/${inv.body.id}/confirm`)).body.status, "started");
  assert.equal((await as(a)("POST", `/events/${e}/team/${inv.body.id}/confirm`)).status, 409);
  assert.equal(await roleOn(e, b), "lead");
  // `events` stays empty for builds from before event seats, which sign out on a value they don't know.
  assert.deepEqual((await me(b)).teams, [{ hostId: h.id, kind: "comedy-group", name: "Punchline Collective", owner: false, admin: false, desk: false, events: {}, eventRoles: { [e]: "lead" }, status: "live" }]);
  assert.deepEqual((await inbox("teamRoleStarted", b)).map((i) => [i.app, i.text]), [["launch", "You’re on Open Mic Night as Event lead."]]);
  // The host's own team lists its Admins only.
  assert.deepEqual((await as(a)("GET", `/hosts/${h.id}/team`)).body.members.map((m: any) => m.role), ["admin", "admin"]);
});

test("event Crew start on Accept and hear it in Event Partner, a Venue's too", async () => {
  const a = await join(), b = await join();
  const h = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const e = await newEvent(a, h.id, "Retro Night");
  const inv = await as(a)("POST", `/events/${e}/team`, { to: b.p, role: "crew" });
  assert.equal((await as(b)("POST", `/invites/${inv.body.id}/accept`)).body.status, "started");
  assert.equal(await roleOn(e, b), "crew");
  // Crew on one event of a Venue isn't its Desk.
  assert.deepEqual((await me(b)).teams, [{ hostId: h.id, kind: "venue", name: "Pixel Lounge", owner: false, admin: false, desk: false, events: {}, eventRoles: { [e]: "crew" }, status: "live" }]);
  const mine = t.notices.filter((x) => x.kind === "teamRoleStarted" && (x.to as any).userId === b.me.id);
  assert.deepEqual(
    mine.map((x) => [x.key, x.data]),
    [[inv.body.id, { hostId: h.id, hostName: "Pixel Lounge", eventId: e, eventTitle: "Retro Night", role: "crew" }]],
  );
  assert.deepEqual((await inbox("teamRoleStarted", b)).map((i) => [i.app, i.text]), [["launch", "You’re on Retro Night as Crew."]]);
  assert.deepEqual((await inbox("teamAccepted", a)).map((i) => [i.app, i.text]), [["launch", "Riya Kapoor is on the door now, as Crew."]]);
});

test("a lead adds Crew to their own event only; Crew add nobody; the team is for its Admins and lead", async () => {
  const a = await join(), lead = await join(), crew = await join(), x = await join(), y = await join(), stranger = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id), other = await newEvent(a, h.id, "Other Night");
  await seatOn(a, e, lead, "lead");
  await seatOn(lead, e, crew, "crew");
  assert.equal(await roleOn(e, crew), "crew");
  const no = async (u: P, eventId: string, role: string) => {
    const r = await as(u)("POST", `/events/${eventId}/team`, { to: x.p, role });
    return [r.status, r.body.error];
  };
  assert.deepEqual(await no(lead, e, "lead"), [403, "adminOnly"]);
  assert.deepEqual(await no(lead, other, "crew"), [404, "notFound"]);
  assert.deepEqual(await no(crew, e, "crew"), [404, "notFound"]);
  assert.deepEqual(await no(stranger, e, "crew"), [404, "notFound"]);
  // Someone on the host itself has every event already.
  assert.deepEqual([(await as(a)("POST", `/events/${e}/team`, { to: a.p, role: "crew" })).body.error], ["onTeam"]);
  // Admins and the lead read the team; whoever may withdraw an invite sees it.
  const inv = await as(a)("POST", `/events/${e}/team`, { to: y.p, role: "crew" });
  for (const u of [a, lead]) {
    const r = (await as(u)("GET", `/events/${e}/team`)).body;
    assert.deepEqual(r.members.map((m: any) => [m.userId, m.role]).sort(), [[lead.me.id, "lead"], [crew.me.id, "crew"]].sort());
    assert.deepEqual(r.invites.map((i: any) => [i.id, i.role, i.contact, i.accepted]), [[inv.body.id, "crew", e164(y.p), false]]);
  }
  for (const [u, eventId] of [[crew, e], [stranger, e], [lead, other]] as const) assert.equal((await as(u)("GET", `/events/${eventId}/team`)).status, 404);
});

test("one lead per event: to change it, remove the lead first; a lapsed lead invite stands in nobody's way", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await timed(e, 30 * DAY);
  const first = await seatOn(a, e, b, "lead");
  const two = await as(a)("POST", `/events/${e}/team`, { to: c.p, role: "lead" });
  assert.deepEqual([two.status, two.body.error], [409, "hasLead"]);
  assert.equal((await as(a)("DELETE", `/events/${e}/team/${first}`)).status, 204);
  assert.equal(await roleOn(e, b), null);
  assert.deepEqual((await inbox("teamRemoved", b)).map((i) => i.app), ["launch"]);
  assert.equal((await as(a)("POST", `/events/${e}/team`, { to: c.p, role: "lead" })).status, 201);
  assert.equal((await as(a)("POST", `/events/${e}/team`, { to: d.p, role: "lead" })).body.error, "hasLead");
  t.tick(15 * DAY); // c never answered
  assert.equal((await as(a)("POST", `/events/${e}/team`, { to: d.p, role: "lead" })).status, 201);
  const leads = await t.db.select().from(teamRoles).where(and(eq(teamRoles.eventId, e), eq(teamRoles.role, "lead")));
  assert.deepEqual(leads.map((l) => l.endReason).sort(), ["expired", "removed", null].sort());
});

test("a seat on an event ends when its check-in closes, worked out on read", async () => {
  const a = await join(), lead = await join(), crew = await join(), late = await join(), st = await join();
  await give(st, "hosts");
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await timed(e, DAY);
  await seatOn(a, e, lead, "lead");
  const crewSeat = await seatOn(lead, e, crew, "crew");
  const waiting = await as(a)("POST", `/events/${e}/team`, { to: late.p, role: "crew" });
  const listed = async () => (await as(st)("GET", "/galaxy/teams")).body.seats.filter((s: any) => s.hostId === h.id).map((s: any) => [s.role, s.event?.title ?? null]);
  assert.deepEqual((await listed()).sort(), [["admin", null], ["crew", "Open Mic Night"], ["lead", "Open Mic Night"]].sort());
  t.tick(DAY + 3 * HOUR); // the door's last moment
  assert.equal(await roleOn(e, crew), "crew");
  t.tick(1);
  for (const u of [lead, crew]) {
    assert.equal(await roleOn(e, u), null);
    assert.deepEqual((await me(u)).teams, []);
  }
  assert.equal(await roleOn(e, a), "admin");
  assert.equal((await as(lead)("GET", `/events/${e}/team`)).status, 404);
  assert.deepEqual((await as(a)("GET", `/events/${e}/team`)).body, { members: [], invites: [] });
  assert.deepEqual((await as(late)("GET", "/me/invites?events=1")).body, []);
  assert.equal((await as(late)("POST", `/invites/${waiting.body.id}/accept`)).body.error, "eventOver");
  assert.equal((await as(a)("POST", `/events/${e}/team`, { to: phone(), role: "crew" })).body.error, "eventOver");
  assert.equal((await as(a)("DELETE", `/events/${e}/team/${crewSeat}`)).body.error, "notOpen");
  assert.deepEqual(await listed(), [["admin", null]]);
});

test("a seat on one event gives nothing on another event or on the host", async () => {
  const a = await join(), lead = await join(), crew = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id), other = await newEvent(a, h.id, "Other Night");
  await seatOn(a, e, lead, "lead");
  await seatOn(a, e, crew, "crew");
  for (const u of [lead, crew]) {
    assert.equal(await roleOn(other, u), null);
    const tries: [string, string, unknown?][] = [
      ["GET", `/hosts/${h.id}`],
      ["GET", `/hosts/${h.id}/team`],
      ["GET", `/hosts/${h.id}/events`],
      ["GET", `/hosts/${h.id}/stats`],
      ["GET", `/hosts/${h.id}/money`],
      ["GET", `/hosts/${h.id}/payout-account`],
      ["POST", `/hosts/${h.id}/team`, { to: phone() }],
      ["POST", `/hosts/${h.id}/events`, { title: "Mine" }],
      ["POST", `/hosts/${h.id}/leave`],
      ["POST", `/hosts/${h.id}/check-in/scan`, { eventId: other, text: "ABCDEFGH" }],
      ["GET", `/events/${other}/team`],
      ["POST", `/events/${other}/team`, { to: phone(), role: "crew" }],
    ];
    for (const [m, path, body] of tries) assert.equal((await as(u)(m, path, body)).status, 404, `${m} ${path}`);
  }
});

test("removing someone from an event: an Admin anyone, the lead Crew; off the host is off its events", async () => {
  const a = await join(), lead = await join(), crew = await join(), crew2 = await join(), b = await join(), c = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await timed(e, 10 * DAY);
  const leadSeat = await seatOn(a, e, lead, "lead");
  await seatOn(lead, e, crew, "crew");
  const crew2Seat = await seatOn(a, e, crew2, "crew");
  assert.equal((await as(crew)("DELETE", `/events/${e}/team/${crew2Seat}`)).status, 404);
  assert.equal((await as(lead)("DELETE", `/events/${e}/team/${leadSeat}`)).status, 404);
  assert.equal((await as(lead)("DELETE", `/events/${e}/team/${crew2Seat}`)).status, 204);
  assert.equal(await roleOn(e, crew2), null);
  assert.deepEqual((await inbox("teamRemoved", crew2)).map((i) => i.app), ["launch"]);
  // A withdrawn invite tells whoever sent it.
  const inv = await as(lead)("POST", `/events/${e}/team`, { to: b.p, role: "crew" });
  assert.equal((await as(a)("DELETE", `/events/${e}/team/${inv.body.id}`)).status, 204);
  assert.ok(t.notices.some((x) => x.kind === "teamInviteWithdrawn" && (x.to as any).userId === lead.me.id));
  // Crew who become an Admin, then are removed from the host, keep nothing on its events.
  await seatOn(a, e, c, "crew");
  const adminSeat = await addAdmin(a, h.id, c);
  assert.equal(await roleOn(e, c), "admin");
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${adminSeat}`)).status, 204);
  assert.equal(await roleOn(e, c), null);
  assert.deepEqual((await me(c)).teams, []);
});

// An email on someone's account, verified or not.
const mailOf = (u: P) => `${u.p}@example.com`;
const giveMail = (u: P, verified: boolean) =>
  t.db.update(users).set({ email: mailOf(u), emailVerifiedAt: verified ? new Date(t.now()) : null }).where(eq(users.id, u.me.id));

test("an invite finds the person behind a verified phone or email, not only the text typed", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await addAdmin(a, h.id, b); // by phone
  // An unverified email on their account isn't them: the invite goes out as to anyone.
  await giveMail(b, false);
  const fresh = await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(b) });
  assert.equal(fresh.status, 201);
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${fresh.body.id}`)).status, 204);
  // Verified, it is: on the host, and so on its events.
  await giveMail(b, true);
  const host = await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(b) });
  assert.deepEqual([host.status, host.body.error], [409, "onTeam"]);
  const event = await as(a)("POST", `/events/${e}/team`, { to: mailOf(b), role: "crew" });
  assert.deepEqual([event.status, event.body.error], [409, "onTeam"]);
  // An Admin invite accepted by phone and waiting for the confirm: invited.
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: c.p });
  assert.equal((await as(c)("POST", `/invites/${inv.body.id}/accept`)).body.status, "accepted");
  await giveMail(c, true);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(c) })).body.error, "invited");
  // Crew on the event by phone: on its team by email too.
  await seatOn(a, e, d, "crew");
  await giveMail(d, true);
  const crew = await as(a)("POST", `/events/${e}/team`, { to: mailOf(d), role: "crew" });
  assert.deepEqual([crew.status, crew.body.error], [409, "onTeam"]);
  assert.equal((await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, h.id), isNull(teamRoles.endedAt)))).length, 4); // a, b, c, d: nothing new
});

test("Withdraw (?withdraw=1) is refused once they accepted and started, and never removes; without it, as before", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const h = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const e = await newEvent(a, h.id, "Retro Night");
  await timed(e, 10 * DAY);
  const open = async (id: string) => (await t.db.select().from(teamRoles).where(eq(teamRoles.id, id)))[0]!.endedAt === null;
  const reason = async (id: string) => (await t.db.select().from(teamRoles).where(eq(teamRoles.id, id)))[0]!.endReason;
  // Desk starts on Accept: b accepts while a looks at the invite.
  const crewSeat = await seatOn(a, e, b, "crew");
  const desk = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p, role: "desk" });
  assert.equal((await as(b)("POST", `/invites/${desk.body.id}/accept`)).body.status, "started");
  const late = await as(a)("DELETE", `/hosts/${h.id}/team/${desk.body.id}?withdraw=1`);
  assert.deepEqual([late.status, late.body.error, late.body.message], [409, "accepted", "They accepted while you were looking. They're on the team now."]);
  assert.ok((await open(desk.body.id)) && (await open(crewSeat)));
  assert.ok((await me(b)).teams[0].desk);
  // Remove still removes, off its events too.
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${desk.body.id}`)).status, 204);
  assert.equal(await reason(desk.body.id), "removed");
  assert.ok(!(await open(crewSeat)));
  // A waiting invite, and an Admin's accepted but not confirmed, are withdrawn.
  const waiting = await as(a)("POST", `/hosts/${h.id}/team`, { to: phone(), role: "desk" });
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${waiting.body.id}?withdraw=1`)).status, 204);
  assert.equal(await reason(waiting.body.id), "withdrawn");
  const admin = await as(a)("POST", `/hosts/${h.id}/team`, { to: c.p });
  assert.equal((await as(c)("POST", `/invites/${admin.body.id}/accept`)).body.status, "accepted");
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${admin.body.id}?withdraw=1`)).status, 204);
  assert.equal(await reason(admin.body.id), "withdrawn");
  // An event seat the same.
  const crew = await as(a)("POST", `/events/${e}/team`, { to: d.p, role: "crew" });
  assert.equal((await as(d)("POST", `/invites/${crew.body.id}/accept`)).body.status, "started");
  const eventLate = await as(a)("DELETE", `/events/${e}/team/${crew.body.id}?withdraw=1`);
  assert.deepEqual([eventLate.status, eventLate.body.error], [409, "accepted"]);
  assert.equal(await roleOn(e, d), "crew");
  assert.equal((await as(a)("DELETE", `/events/${e}/team/${crew.body.id}`)).status, 204);
  assert.equal(await roleOn(e, d), null);
  const eventWaiting = await as(a)("POST", `/events/${e}/team`, { to: phone(), role: "crew" });
  assert.equal((await as(a)("DELETE", `/events/${e}/team/${eventWaiting.body.id}?withdraw=1`)).status, 204);
  assert.equal(await reason(eventWaiting.body.id), "withdrawn");
});

// Accept and a Withdraw sent at once, 20 rounds: Desk on a Venue and Crew on its event by turns, either sent first.
// Each round ends withdrawn, or started and open (or, a plain DELETE that read it started, removed); never a started
// seat ended as withdrawn.
// 20 rounds is exactly INVITES_PER_DAY for one inviter: more rounds answer tooMany.
const raceWithdraw = async (flag: boolean) => {
  const a = await join();
  const h = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const e = await newEvent(a, h.id, "Retro Night");
  await timed(e, 10 * DAY);
  const ends = [
    ["waiting", "withdrawn", "notWaiting", 204, null],
    ["started", null, "started", 409, "accepted"],
    ...(flag ? [] : [["started", "removed", "started", 204, null]]),
  ].map((x) => JSON.stringify(x));
  for (let i = 0; i < 20; i++) {
    const b = await join();
    const team = i % 2 ? `/events/${e}/team` : `/hosts/${h.id}/team`;
    const inv = await as(a)("POST", team, { to: b.p, role: i % 2 ? "crew" : "desk" });
    assert.equal(inv.status, 201);
    const accept = () => as(b)("POST", `/invites/${inv.body.id}/accept`);
    const withdraw = () => as(a)("DELETE", `${team}/${inv.body.id}${flag ? "?withdraw=1" : ""}`);
    const [acc, out] = i % 4 < 2 ? await Promise.all([accept(), withdraw()]) : (await Promise.all([withdraw(), accept()])).reverse();
    const [s] = await t.db.select().from(teamRoles).where(eq(teamRoles.id, inv.body.id));
    const got = JSON.stringify([s!.startedAt ? "started" : "waiting", s!.endReason, acc!.body.status ?? acc!.body.error, out!.status, out!.body?.error ?? null]);
    assert.ok(ends.includes(got), `round ${i}: ${got}`);
  }
};

test("Withdraw (?withdraw=1) raced with Accept: withdrawn, or started and still on", () => raceWithdraw(true));
test("a plain DELETE raced with Accept never ends a started seat as withdrawn", () => raceWithdraw(false));

// A DELETE that read the invite waiting and meets it started (the seat's row held on a connection of its own; once the
// DELETE waits on it, it starts): ends nothing, and answers `accepted`, with ?withdraw=1 or without (an older app's
// Withdraw, API33).
const meetsStarted = async (onEvent: boolean, flag: boolean) => {
  const a = await join(), b = await join();
  const h = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const e = await newEvent(a, h.id, "Retro Night");
  await timed(e, 10 * DAY);
  const team = onEvent ? `/events/${e}/team` : `/hosts/${h.id}/team`;
  const inv = await as(a)("POST", team, { to: b.p, ...(onEvent ? { role: "crew" } : {}) });
  assert.equal(inv.status, 201);
  let release!: () => void, held!: () => void;
  const gate = new Promise<void>((r) => (release = r)), ready = new Promise<void>((r) => (held = r));
  const holder = t.db.transaction(async (tx) => {
    await tx.select({ id: teamRoles.id }).from(teamRoles).where(eq(teamRoles.id, inv.body.id)).for("update");
    held();
    await gate;
    await tx.update(teamRoles).set({ userId: b.me.id, startedAt: new Date(t.now()) }).where(eq(teamRoles.id, inv.body.id));
  });
  await Promise.race([ready, holder]); // a holder that failed fails here, not by hanging
  const out = as(a)("DELETE", `${team}/${inv.body.id}${flag ? "?withdraw=1" : ""}`);
  const waiting = async () => (await t.db.execute(sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query ilike 'update "team_roles"%'`)).length;
  for (let i = 0; i < 500 && !(await waiting()); i++) await new Promise((r) => setTimeout(r, 10));
  const blocked = await waiting();
  release(); // before any assert, so a failure never leaves the row held
  await holder;
  assert.equal(blocked, 1);
  const res = await out;
  assert.deepEqual([res.status, res.body.error, res.body.message], [409, "accepted", "They accepted while you were looking. They're on the team now."]);
  const [s] = await t.db.select().from(teamRoles).where(eq(teamRoles.id, inv.body.id));
  assert.deepEqual([!!s!.startedAt, s!.endedAt], [true, null]);
};

for (const onEvent of [false, true])
  for (const flag of [false, true])
    test(`a DELETE${flag ? " ?withdraw=1" : ""} on the ${onEvent ? "event" : "host"} that read the invite waiting and meets it started ends nothing: accepted`, () => meetsStarted(onEvent, flag));

test("an invite to a verified email on Orbit answers as one to an address nobody has", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  await giveMail(b, true);
  const on = await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(b) });
  const off = await as(a)("POST", `/hosts/${h.id}/team`, { to: `nobody${++n}@example.com` });
  const strip = ({ id, contact, ...rest }: any) => rest;
  assert.equal(on.status, 201);
  assert.deepEqual([on.status, Object.keys(on.body), strip(on.body)], [off.status, Object.keys(off.body), strip(off.body)]);
});

test("an Admin invite accepted by phone and left to lapse: inviting their email ends it, and nothing else", async () => {
  const a = await join(), b = await join(), c = await join();
  const h = await startHost(a);
  const old = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  assert.equal((await as(b)("POST", `/invites/${old.body.id}/accept`)).body.status, "accepted");
  await as(a)("POST", `/hosts/${h.id}/team`, { to: c.p }); // lapses too, but isn't theirs
  t.tick(14 * DAY + 1);
  await giveMail(b, true);
  const seats = () => t.db.select().from(teamRoles).where(eq(teamRoles.hostId, h.id)).orderBy(teamRoles.id);
  const before = await seats();
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(b) });
  assert.equal(inv.status, 201);
  const after = await seats();
  assert.equal(after.find((s) => s.id === old.body.id)!.endReason, "expired");
  assert.deepEqual(after.filter((s) => s.id !== old.body.id && s.id !== inv.body.id), before.filter((s) => s.id !== old.body.id));
});

test("someone added by email is on the team when invited by their verified phone", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  await giveMail(b, true);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(b) });
  assert.equal((await as(b)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`)).status, 200);
  const again = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  assert.deepEqual([again.status, again.body.error], [409, "onTeam"]);
});

test("on the team by one contact with an invite to the other still waiting: answers onTeam, not invited", async () => {
  const a = await join(), b = await join(), d = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await giveMail(b, true);
  await giveMail(d, true);
  // Their phone's invite waits (read first: "+91…" sorts before the email), and they joined by email.
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p })).status, 201);
  const byMail = await as(a)("POST", `/hosts/${h.id}/team`, { to: mailOf(b) });
  assert.equal((await as(b)("POST", `/invites/${byMail.body.id}/accept`)).status, 200);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team/${byMail.body.id}/confirm`)).status, 200);
  const host = await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p });
  assert.deepEqual([host.status, host.body.error], [409, "onTeam"]);
  // The same on an event.
  assert.equal((await as(a)("POST", `/events/${e}/team`, { to: d.p, role: "crew" })).status, 201);
  const crewByMail = await as(a)("POST", `/events/${e}/team`, { to: mailOf(d), role: "crew" });
  assert.equal((await as(d)("POST", `/invites/${crewByMail.body.id}/accept`)).body.status, "started");
  const crew = await as(a)("POST", `/events/${e}/team`, { to: d.p, role: "crew" });
  assert.deepEqual([crew.status, crew.body.error], [409, "onTeam"]);
});

test("a Crew invite from a lead who's gone starts nothing", async () => {
  const a = await join(), lead = await join(), b = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  const leadSeat = await seatOn(a, e, lead, "lead");
  const inv = await as(lead)("POST", `/events/${e}/team`, { to: b.p, role: "crew" });
  assert.equal((await as(a)("DELETE", `/events/${e}/team/${leadSeat}`)).status, 204);
  const acc = await as(b)("POST", `/invites/${inv.body.id}/accept`);
  assert.deepEqual([acc.status, acc.body.error], [409, "notWaiting"]);
  assert.equal(await roleOn(e, b), null);
});

test("one person crews several of a host's events in a day, and is asked to its team the same day", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const e1 = await newEvent(a, h.id), e2 = await newEvent(a, h.id, "Second Night");
  await seatOn(a, e1, b, "crew");
  await seatOn(a, e2, b, "crew");
  assert.deepEqual((await me(b)).teams[0].eventRoles, { [e1]: "crew", [e2]: "crew" });
  assert.equal((await as(a)("POST", `/hosts/${h.id}/team`, { to: b.p })).status, 201);
});

test("a person's event seats in /me: soonest first, the one on now leading, then over, undated, cancelled; kept through JSON and the contract", async () => {
  const a = await join(), b = await join(), c = await join();
  const mine = await startHost(b); // their own host: an Admin seat, taken first
  const h = await startHost(a), h2 = await startHost(c);
  const ev = (title: string) => newEvent(a, h.id, title);
  const off = await ev("Called Off"), undated = await ev("Some Day"), early = await ev("Early Show"), sat = await ev("Saturday");
  const twin1 = await ev("Twin"), twin2 = await ev("Twin"), fri = await ev("Friday"), late = await ev("Late Show"), fest = await ev("Festival");
  const other = await newEvent(c, h2.id, "Elsewhere");
  // Seated in no order the answer could copy: Elsewhere first, then this host's from last to first.
  await seatOn(c, other, b, "lead");
  for (const e of [off, undated, early, twin2, twin1, sat, fri, late, fest]) await seatOn(a, e, b, "crew");
  await t.db.update(events).set({ startsAt: new Date(t.now() - DAY), endsAt: new Date(t.now() + 3 * DAY) }).where(eq(events.id, fest)); // on now, ends last
  await timed(late, HOUR); // on now: started an hour ago
  await timed(early, -HOUR); // over an hour ago: its door is still open
  await timed(fri, DAY);
  await timed(sat, 2 * DAY);
  await timed(twin1, 3 * DAY);
  await timed(twin2, 3 * DAY);
  await timed(off, HOUR);
  await timed(other, 3 * HOUR);
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(events.id, off));
  const twins = [twin1, twin2].sort(); // same hours: the id settles it
  const want = [fest, late, fri, sat, ...twins, early, undated, off];
  const body = await me(b); // already through JSON (t.call parses the response)
  const at = (teams: { hostId: string; eventRoles: Record<string, string> }[], id: string) => teams.find((x) => x.hostId === id)!.eventRoles;
  assert.deepEqual(Object.keys(at(body.teams, h.id)), want);
  const parsed = Me.parse(body);
  assert.deepEqual(Object.keys(at(parsed.teams, h.id)), want);
  assert.deepEqual(Object.keys(at(JSON.parse(JSON.stringify(parsed)).teams, h.id)), want); // and as the app keeps it
  // Teams: a seat on a host first, then by their soonest event seat (Festival's host before Elsewhere's, though its
  // seats were made after).
  assert.deepEqual(parsed.teams.map((x) => [x.hostId, x.admin]), [[mine.id, true], [h.id, false], [h2.id, false]]);
  // Only the order moved: the same seats, each its own role.
  assert.deepEqual(at(parsed.teams, mine.id), {});
  assert.deepEqual(at(parsed.teams, h2.id), { [other]: "lead" });
  assert.ok(Object.values(at(parsed.teams, h.id)).every((r) => r === "crew"));
  // Two hours on, the early show's door has closed and it's gone; the late show is over, door open.
  t.tick(2 * HOUR + 1);
  assert.deepEqual(Object.keys(at((await me(b)).teams, h.id)), [fest, fri, sat, ...twins, late, undated, off]);
});

test("ten event invites a day to one address, whichever hosts send them", async () => {
  const a = await join(), b = await join(), to = phone();
  const e = await newEvent(a, (await startHost(a)).id), f = await newEvent(b, (await startHost(b)).id);
  for (let i = 0; i < 10; i++) {
    const r = await as(a)("POST", `/events/${e}/team`, { to, role: "crew" });
    assert.equal(r.status, 201);
    assert.equal((await as(a)("DELETE", `/events/${e}/team/${r.body.id}`)).status, 204);
  }
  const r = await as(b)("POST", `/events/${f}/team`, { to, role: "crew" });
  assert.deepEqual([r.status, r.body.error], [429, "tooMany"]);
});

test("a cancelled event takes no team: invite, accept and confirm refused, its invites hidden", async () => {
  const a = await join(), lead = await join(), crew = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  const leadInv = await as(a)("POST", `/events/${e}/team`, { to: lead.p, role: "lead" });
  assert.equal((await as(lead)("POST", `/invites/${leadInv.body.id}/accept`)).status, 200);
  const crewInv = await as(a)("POST", `/events/${e}/team`, { to: crew.p, role: "crew" });
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, e));
  assert.equal((await as(a)("POST", `/events/${e}/team`, { to: phone(), role: "crew" })).body.error, "eventCancelled");
  assert.equal((await as(a)("POST", `/events/${e}/team/${leadInv.body.id}/confirm`)).body.error, "eventCancelled");
  assert.deepEqual((await as(crew)("GET", "/me/invites?events=1")).body, []);
  assert.equal((await as(crew)("POST", `/invites/${crewInv.body.id}/accept`)).body.error, "eventCancelled");
  assert.equal(await roleOn(e, lead), null);
  assert.equal(await roleOn(e, crew), null);
});

test("leaving a host leaves its events", async () => {
  const a = await join(), b = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await timed(e, 10 * DAY);
  await seatOn(a, e, b, "crew");
  await addAdmin(a, h.id, b);
  assert.equal((await as(b)("POST", `/hosts/${h.id}/leave`)).status, 204);
  assert.equal(await roleOn(e, b), null);
  const [row] = await t.db.select().from(teamRoles).where(and(eq(teamRoles.eventId, e), eq(teamRoles.userId, b.me.id)));
  assert.equal(row!.endReason, "left");
});

test("Desk works every event of its Venue as Crew, and reads no event team; an archived host is its owner's alone", async () => {
  const a = await join(), desk = await join(), crew = await join();
  const h = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const e = await newEvent(a, h.id);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: desk.p, role: "desk" });
  assert.equal((await as(desk)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  assert.equal(await roleOn(e, desk), "crew");
  assert.equal((await as(desk)("GET", `/events/${e}/team`)).status, 404);
  assert.equal((await as(desk)("POST", `/events/${e}/team`, { to: crew.p, role: "crew" })).status, 404);
  await seatOn(a, e, crew, "crew");
  await t.db.update(hosts).set({ status: "archived" }).where(eq(hosts.id, h.id));
  assert.deepEqual([await roleOn(e, a), await roleOn(e, desk), await roleOn(e, crew)], ["admin", null, null]);
});

test("staff on an event's team can't act on its host until 30 days after its door; an unconfirmed lead, until the door", async () => {
  const a = await join(), crew = await join(), lead = await join();
  const h = await startHost(a);
  const e = await newEvent(a, h.id);
  await timed(e, DAY);
  await seatOn(a, e, crew, "crew");
  const inv = await as(a)("POST", `/events/${e}/team`, { to: lead.p, role: "lead" });
  assert.equal((await as(lead)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  const on = async (u: P) => onHost(t.db, h.id, (await t.db.select().from(users).where(eq(users.id, u.me.id)))[0]!, t.now());
  assert.deepEqual([await on(crew), await on(lead)], [true, true]);
  t.tick(DAY + 3 * HOUR + 1); // the door closed
  assert.deepEqual([await on(crew), await on(lead)], [true, false]);
  t.tick(30 * DAY);
  assert.equal(await on(crew), false);
});

// ---------- What an Event lead and Crew may do (B11) ----------

// A published event on the host whose door is open (it starts in 2 hours and runs 3), with one ticket type at ₹299.
const live = async (u: P, hostId: string, title?: string) => {
  const id = await newEvent(u, hostId, title);
  await t.db
    .update(events)
    .set({
      status: "published", publishedAt: new Date(t.now()), startsAt: new Date(t.now() + 2 * HOUR), endsAt: new Date(t.now() + 5 * HOUR), category: "comedy",
      venue: "Punchline Studio", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad",
    })
    .where(eq(events.id, id));
  const [tt] = await t.db.insert(ticketTypes).values({ eventId: id, name: "General", pricePaise: 29_900 }).returning({ id: ticketTypes.id });
  return { id, tier: tt!.id };
};
const booked = async (e: { id: string; tier: string }, u: P, quantity = 2) =>
  (await t.db.insert(bookings).values({ userId: u.me.id, eventId: e.id, ticketTypeId: e.tier, quantity, qr: randomUUID(), code: randomUUID(), createdAt: new Date(t.now()) }).returning())[0]!;
// An image sent as the apps send one, in a form.
const upload = async (u: P, path: string, width: number, height: number) => {
  const form = new FormData();
  const png = await sharp({ create: { width, height, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  const r = await t.app.request(path, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  return { status: r.status, body: (await r.json()) as any };
};
// A host's Admin and, on one of its events, its lead, its Crew, and a lead who was removed; a lead of its other event;
// and a stranger.
const cast = async () => {
  const a = await join(), lead = await join(), crew = await join(), leadOther = await join(), gone = await join(), stranger = await join();
  const h = await startHost(a);
  const e = await live(a, h.id), other = await live(a, h.id, "Other Night");
  const was = await seatOn(a, e.id, gone, "lead");
  assert.equal((await as(a)("DELETE", `/events/${e.id}/team/${was}`)).status, 204);
  await seatOn(a, e.id, lead, "lead");
  await seatOn(lead, e.id, crew, "crew");
  await seatOn(a, other.id, leadOther, "lead");
  return { a, lead, crew, leadOther, gone, stranger, h, e, other };
};

test("every event route asks who someone is on the event: Admin, lead, Crew, a removed seat, another event's lead, a stranger", async () => {
  const { a, lead, crew, leadOther, gone, stranger, h, e } = await cast();
  const bk = await booked(e, await join());
  const extra = async () => (await as(a)("POST", `/events/${e.id}/tickets`, { name: "Spare", pricePaise: 0 })).body.id as string;
  type Who = "admin" | "lead" | "crew";
  const LEAD: Who[] = ["admin", "lead"], CREW: Who[] = ["admin", "lead", "crew"], ADMIN: Who[] = ["admin"];
  // Each route, who it lets in and what they get; everyone else gets the usual 404. Each row asks the refused first,
  // so a change lands only once they've been turned away; Cancel goes last.
  const rows: { m: string; path: string | (() => Promise<string>); body?: unknown; form?: [number, number]; who: Who[]; ok: number }[] = [
    { m: "GET", path: `/events/${e.id}`, who: LEAD, ok: 200 },
    { m: "PATCH", path: `/events/${e.id}`, body: { about: "Bring a friend." }, who: LEAD, ok: 200 },
    { m: "PUT", path: `/events/${e.id}/poster`, form: [900, 1200], who: LEAD, ok: 200 },
    { m: "PUT", path: `/events/${e.id}/wide`, form: [1200, 900], who: LEAD, ok: 200 },
    { m: "DELETE", path: `/events/${e.id}/wide`, who: LEAD, ok: 200 },
    { m: "GET", path: `/events/${e.id}/tickets`, who: LEAD, ok: 200 },
    { m: "POST", path: `/events/${e.id}/tickets`, body: { name: "Front row", pricePaise: 49_900 }, who: LEAD, ok: 201 },
    { m: "PATCH", path: `/events/${e.id}/tickets/${e.tier}`, body: { note: "Doors at 7:30" }, who: LEAD, ok: 200 },
    { m: "DELETE", path: async () => `/events/${e.id}/tickets/${await extra()}`, who: LEAD, ok: 204 },
    { m: "GET", path: `/events/${e.id}/acts`, who: LEAD, ok: 200 },
    { m: "PUT", path: `/events/${e.id}/acts`, body: { shown: [], hostIds: [] }, who: LEAD, ok: 200 },
    { m: "GET", path: `/events/${e.id}/stats`, who: LEAD, ok: 200 },
    { m: "GET", path: `/events/${e.id}/money`, who: LEAD, ok: 200 },
    { m: "GET", path: `/events/${e.id}/announcements`, who: CREW, ok: 200 },
    { m: "POST", path: `/events/${e.id}/announcements`, body: { text: "Doors open at 7:30." }, who: LEAD, ok: 201 },
    { m: "PUT", path: `/events/${e.id}/auto-messages`, body: { thanks: false }, who: LEAD, ok: 200 },
    { m: "GET", path: `/hosts/${h.id}/events/${e.id}/guests`, who: CREW, ok: 200 },
    { m: "POST", path: `/hosts/${h.id}/check-in/scan`, body: { eventId: e.id, text: "ABCDEFGH" }, who: CREW, ok: 200 },
    { m: "POST", path: `/hosts/${h.id}/check-in/${bk.id}/admit`, body: { from: 0, total: 1 }, who: CREW, ok: 200 },
    { m: "POST", path: `/hosts/${h.id}/check-in/${bk.id}/undo`, body: { from: 1, total: 1 }, who: CREW, ok: 200 },
    // Its host's Admins alone. On a published event Publish and a venue's ask are refused in words, past the gate.
    { m: "POST", path: `/events/${e.id}/copy`, who: ADMIN, ok: 201 },
    { m: "POST", path: `/events/${e.id}/publish`, who: ADMIN, ok: 409 },
    { m: "PUT", path: `/events/${e.id}/venue-ask`, body: { venueHostId: randomUUID(), unitIds: [`${randomUUID()}:1`] }, who: ADMIN, ok: 409 },
    { m: "DELETE", path: `/events/${e.id}/venue-ask`, who: ADMIN, ok: 409 },
    { m: "POST", path: `/events/${e.id}/cancel`, body: { reason: "The venue flooded." }, who: ADMIN, ok: 200 },
  ];
  const people: [string, P, Who | null][] = [
    ["a stranger", stranger, null], ["a removed lead", gone, null], ["another event's lead", leadOther, null], ["Crew", crew, "crew"], ["its lead", lead, "lead"], ["an Admin", a, "admin"],
  ];
  for (const r of rows)
    for (const [name, u, role] of people) {
      const path = typeof r.path === "string" ? r.path : await r.path();
      const res = r.form ? await upload(u, path, ...r.form) : await as(u)(r.m, path, r.body);
      assert.equal(res.status, role && r.who.includes(role) ? r.ok : 404, `${r.m} ${path}, ${name}: ${JSON.stringify(res.body)}`);
    }
  // What the lead's and Crew's writes did is theirs: the admit is Crew's, the message the lead's.
  const [row] = await t.db.select().from(bookings).where(eq(bookings.id, bk.id));
  assert.deepEqual([row!.admitted, row!.checkedInBy], [1, crew.me.id]);
  assert.deepEqual((await as(a)("GET", `/events/${e.id}/announcements`)).body.items.length, 2);
});

test("a lead reads their event's statement, adding up as the host's does, and never the host's money; it ends with their seat", async () => {
  const { a, lead, crew, h, e, other } = await cast();
  // Three ₹299 sales on 3% + 2% with the fee on top; ₹100 of one refunded.
  const sold = [];
  for (let i = 0; i < 3; i++) {
    const buyer = await join();
    const bk = await booked(e, buyer, 1);
    const terms = feeTerms(29_900, 1, "3+2", false);
    const { pricePaise: _p, ...cols } = terms;
    const [p] = await t.db
      .insert(payments)
      .values({ kind: "ticket", userId: buyer.me.id, hostId: h.id, eventId: e.id, ticketTypeId: e.tier, ...cols, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: `pay_${randomUUID()}`, status: "paid", bookingId: bk.id, createdAt: new Date(t.now()), updatedAt: new Date(t.now()) })
      .returning();
    sold.push(p!);
  }
  await t.db.insert(refunds).values({ paymentId: sold[0]!.id, razorpayPaymentId: sold[0]!.razorpayPaymentId!, amountPaise: 10_000, reason: "Came late", kind: "staff", status: "processed", createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });

  const mine = await as(lead)("GET", `/events/${e.id}/money`);
  assert.equal(mine.status, 200);
  const m = mine.body;
  // The statement alone: no fee plan, account, payouts or what can be asked for.
  assert.deepEqual(Object.keys(m).sort(), [
    "cancelledAs", "chargePaise", "commissionPaise", "earningsPaise", "endsAt", "eventId", "eventTitle", "hostId", "hostName", "includedPaise", "opensAt", "refundedPaise", "salesPaise",
  ]);
  assert.equal(m.salesPaise, 3 * 29_900);
  assert.equal(m.refundedPaise, 10_000);
  assert.equal(m.salesPaise - m.commissionPaise - m.includedPaise - m.refundedPaise - m.chargePaise, m.earningsPaise);
  assert.equal(m.opensAt, new Date(Date.parse(m.endsAt) + 3 * DAY).toISOString());
  // The same numbers as the event's row in the host's money, and as an Admin reads it here.
  const host = (await as(a)("GET", `/hosts/${h.id}/money`)).body;
  const row = host.events.find((x: any) => x.eventId === e.id);
  for (const k of Object.keys(m)) assert.deepEqual(m[k], row[k], k);
  assert.deepEqual((await as(a)("GET", `/events/${e.id}/money`)).body, m);
  // Before a sale, all 0.
  const none = (await as(a)("GET", `/events/${other.id}/money`)).body;
  assert.deepEqual([none.salesPaise, none.earningsPaise, none.chargePaise, none.cancelledAs], [0, 0, 0, null]);

  // Crew read no money; the lead none of the host's: not its money, account, payouts or refund asks.
  assert.equal((await as(crew)("GET", `/events/${e.id}/money`)).status, 404);
  const hostOnly: [string, string, unknown?][] = [
    ["GET", `/hosts/${h.id}/money`],
    ["GET", `/hosts/${h.id}/payout-account`],
    ["PUT", `/hosts/${h.id}/payout-account`, { holder: "Rahul Verma", account: "123456789012", ifsc: "HDFC0001234" }],
    ["POST", `/hosts/${h.id}/payouts`, { eventId: e.id, amountPaise: 100 }],
    ["GET", `/hosts/${h.id}/refund-requests`],
  ];
  for (const u of [lead, crew]) for (const [method, path, body] of hostOnly) assert.equal((await as(u)(method, path, body)).status, 404, `${method} ${path}`);

  // Cancelled by its Admin: the charge and who cancelled are in the lead's statement, still adding up as the host's.
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "The venue flooded." })).status, 200);
  const after = (await as(lead)("GET", `/events/${e.id}/money`)).body;
  assert.ok(after.chargePaise > 0);
  assert.equal(after.cancelledAs, "host");
  assert.equal(after.salesPaise - after.commissionPaise - after.includedPaise - after.refundedPaise - after.chargePaise, after.earningsPaise);
  const again = (await as(a)("GET", `/hosts/${h.id}/money`)).body.events.find((x: any) => x.eventId === e.id);
  for (const k of Object.keys(after)) assert.deepEqual(after[k], again[k], k);

  // Once the door closes the seat has ended: nothing to read, nothing to write.
  t.tick(5 * HOUR + 3 * HOUR + 1);
  for (const path of [`/events/${e.id}/money`, `/events/${e.id}`, `/events/${e.id}/stats`, `/events/${e.id}/announcements`]) assert.equal((await as(lead)("GET", path)).status, 404, path);
  const writes: [string, string, unknown][] = [
    ["PATCH", `/events/${e.id}`, { about: "Thanks for coming." }],
    ["POST", `/events/${e.id}/tickets`, { name: "Late", pricePaise: 0 }],
    ["POST", `/events/${e.id}/announcements`, { text: "Thanks for coming." }],
    ["PUT", `/events/${e.id}/auto-messages`, { thanks: true }],
    ["POST", `/hosts/${h.id}/check-in/scan`, { eventId: e.id, text: "ABCDEFGH" }],
  ];
  for (const [method, path, body] of writes) assert.equal((await as(lead)(method, path, body)).status, 404, `${method} ${path}`);
  assert.equal((await as(a)("GET", `/events/${e.id}/money`)).status, 200);
});

test("a lead edits their event, but an on-sale event's day and hours, and any move that ends a venue's ask, are its Admins'", async () => {
  const { a, lead, h, e } = await cast();
  const later = (ms: number) => new Date(t.now() + ms).toISOString();
  // On sale: the page is the lead's, the day and hours an Admin's (the end is when the payout opens and seats end).
  assert.equal((await as(lead)("PATCH", `/events/${e.id}`, { title: "Open Mic Night: Holiday", about: "Bring a friend." })).status, 200);
  for (const b of [{ endsAt: later(30 * DAY) }, { startsAt: later(HOUR), endsAt: later(5 * HOUR) }]) {
    const r = await as(lead)("PATCH", `/events/${e.id}`, b);
    assert.deepEqual([r.status, r.body.error], [403, "adminOnly"], JSON.stringify(b));
  }
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { endsAt: later(6 * HOUR) })).status, 200);
  // A draft's day and hours are the lead's to set.
  const d = await newEvent(a, h.id, "New Year Special"), leadD = await join();
  await seatOn(a, d, leadD, "lead");
  assert.equal((await as(leadD)("PATCH", `/events/${d}`, { startsAt: later(3 * DAY), endsAt: later(3 * DAY + 2 * HOUR) })).status, 200);
  // Unless an Admin asked a venue to hold them: then no move that would end the ask, not even of the place.
  const v = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  await t.db.insert(venues).values({ hostId: v.id, address: "1 Road", area: "Madhapur", lat: 17.44, lng: 78.39, deskPhone: "+919999999999", week: Array(7).fill([9, 23]) }).onConflictDoNothing();
  const [ask] = await t.db
    .insert(venueAsks)
    .values({ eventId: d, venueHostId: v.id, units: [], startsAt: new Date(t.now() + 3 * DAY), endsAt: new Date(t.now() + 3 * DAY + 2 * HOUR), askedBy: a.me.id, askedAt: new Date(t.now()) })
    .returning();
  const place = { venue: "Elsewhere", address: "Road 2", area: "Banjara Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
  for (const b of [{ startsAt: later(4 * DAY), endsAt: later(4 * DAY + 2 * HOUR) }, { place }]) {
    const r = await as(leadD)("PATCH", `/events/${d}`, b);
    assert.deepEqual([r.status, r.body.error], [403, "adminOnly"], JSON.stringify(b));
    assert.match(r.body.message, /Pixel Lounge/);
  }
  assert.equal((await as(leadD)("PATCH", `/events/${d}`, { about: "Dress code: sparkle." })).status, 200);
  const status = async () => (await t.db.select().from(venueAsks).where(eq(venueAsks.id, ask!.id)))[0]!.status;
  assert.equal(await status(), "asked");
  assert.equal((await as(a)("PATCH", `/events/${d}`, { startsAt: later(4 * DAY), endsAt: later(4 * DAY + 2 * HOUR) })).status, 200);
  assert.equal(await status(), "ended");
  // A suspended host: the lead still reads, and changes nothing.
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, h.id));
  assert.equal((await as(lead)("GET", `/events/${e.id}`)).status, 200);
  assert.deepEqual([(await as(lead)("PATCH", `/events/${e.id}`, { about: "x" })).status], [409]);
});

test("the door: a seat on one event works that event's door only, at its own host; Desk and Admins work every event", async () => {
  const { a, lead, crew, h, e, other } = await cast();
  const theirs = await booked(e, await join()), elsewhere = await booked(other, await join());
  // Crew and the lead of one event, at the host's other event: not its guests, its scan or its tickets.
  for (const u of [crew, lead]) {
    assert.equal((await as(u)("GET", `/hosts/${h.id}/events/${other.id}/guests`)).status, 404);
    assert.equal((await as(u)("POST", `/hosts/${h.id}/check-in/scan`, { eventId: other.id, text: elsewhere.code })).status, 404);
    assert.equal((await as(u)("POST", `/hosts/${h.id}/check-in/${elsewhere.id}/admit`, { from: 0, total: 1 })).status, 404);
  }
  // Their own event under another host in the path is nobody's.
  const h2 = (await as(a)("POST", "/hosts", { name: "Second Club", kind: "comedy-group", city: "Hyderabad" })).body;
  assert.equal((await as(crew)("GET", `/hosts/${h2.id}/events/${e.id}/guests`)).status, 404);
  assert.equal((await as(crew)("POST", `/hosts/${h2.id}/check-in/${theirs.id}/admit`, { from: 0, total: 1 })).status, 404);
  assert.equal((await as(a)("GET", `/hosts/${h2.id}/events/${e.id}/guests`)).status, 404);
  // The guest list carries the event's title, the one thing of it Crew read.
  const g = (await as(crew)("GET", `/hosts/${h.id}/events/${e.id}/guests`)).body;
  assert.deepEqual([g.title, g.booked, g.guests.length], ["Open Mic Night", 2, 1]);
  // An Admin works every event's door, as before.
  assert.equal((await as(a)("GET", `/hosts/${h.id}/events/${other.id}/guests`)).status, 200);

  // Desk, a crew seat on a Venue itself, works every event of its Venue; a Venue event's Crew, theirs alone.
  const v = (await as(a)("POST", "/hosts", { name: "Pixel Lounge", kind: "venue", city: "Hyderabad" })).body;
  const desk = await join(), vcrew = await join();
  const inv = await as(a)("POST", `/hosts/${v.id}/team`, { to: desk.p, role: "desk" });
  assert.equal((await as(desk)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  const v1 = await live(a, v.id, "Retro Night"), v2 = await live(a, v.id, "Arcade Night");
  await seatOn(a, v1.id, vcrew, "crew");
  for (const x of [v1, v2]) assert.equal((await as(desk)("GET", `/hosts/${v.id}/events/${x.id}/guests`)).status, 200);
  assert.deepEqual(
    [(await as(vcrew)("GET", `/hosts/${v.id}/events/${v1.id}/guests`)).status, (await as(vcrew)("GET", `/hosts/${v.id}/events/${v2.id}/guests`)).status],
    [200, 404],
  );
  // Neither reads the event itself or its money.
  for (const u of [desk, vcrew]) for (const path of [`/events/${v1.id}`, `/events/${v1.id}/money`]) assert.equal((await as(u)("GET", path)).status, 404, path);

  // When the door closes, Crew's seat ends with it: the usual 404, where an Admin hears the door is shut.
  t.tick(5 * HOUR + 3 * HOUR + 1);
  assert.equal((await as(crew)("POST", `/hosts/${h.id}/check-in/${theirs.id}/admit`, { from: 0, total: 1 })).status, 404);
  const shut = await as(a)("POST", `/hosts/${h.id}/check-in/${theirs.id}/admit`, { from: 0, total: 1 });
  assert.deepEqual([shut.status, shut.body.error], [409, "ended"]);
});

test("people: a search by name is A to Z, 20 a page with its total, logged with its page; without page the first 20 as an array", async () => {
  const p = await join(), s = await join(), nobody = await join(), other = await join();
  await give(p, "people");
  await give(s, "staff");
  await t.db.insert(users).values(Array.from({ length: 45 }, (_, i) => ({ name: `Bulk Searcher ${String.fromCharCode(74 - (i % 10))}` }))); // out of order, names repeated
  const read = async (page: number) => (await as(p)("GET", `/galaxy/people?q=bulk%20searcher&page=${page}`)).body;
  const seen: any[] = [];
  for (const [page, n] of [[1, 20], [2, 20], [3, 5], [4, 0]] as const) {
    const r = await read(page);
    assert.deepEqual([r.people.length, r.total, r.page, r.pageSize], [n, 45, page, 20]);
    seen.push(...r.people);
  }
  assert.equal(new Set(seen.map((x) => x.id)).size, 45);
  assert.deepEqual(seen.map((x) => x.name), seen.map((x) => x.name).sort());
  assert.deepEqual((await as(p)("GET", "/galaxy/people?q=bulk%20searcher")).body, seen.slice(0, 20));
  const logged = (await audits("people.search")).filter((x) => x.actorId === p.me.id).map((x) => x.data as { by: string; page?: number; results: string[] });
  assert.deepEqual(logged.map((d) => d.page).sort(), [1, 2, 3, 4, undefined]);
  assert.deepEqual(logged.find((d) => d.page === 3), { by: "name", page: 3, results: seen.slice(40).map((x) => x.id) });
  // Staff alone: masked, by exact contact only, paged or not; a q that's there but empty is still refused.
  const m = await as(s)("GET", `/galaxy/people?q=${encodeURIComponent(e164(other.p))}&page=1`);
  assert.deepEqual([m.body.total, m.body.people[0].phone], [1, `+91 ••••••${other.p.slice(-4)}`]);
  assert.equal((await as(s)("GET", "/galaxy/people?q=bulk%20searcher&page=1")).status, 400);
  assert.deepEqual([(await read("" as any)).page, (await read("junk" as any)).page], [1, 1]); // paged, at its first
  for (const q of ["", "ab"]) assert.equal((await as(p)("GET", `/galaxy/people?q=${q}&page=1`)).status, 400);
  assert.equal((await as(nobody)("GET", "/galaxy/people?q=bulk%20searcher&page=1")).status, 404);
});

test("people: a search's pages past its first count as paging, with the list's, once each; its first page never does", async () => {
  const a = await join();
  await give(a, "people");
  await t.db.insert(users).values(Array.from({ length: 230 }, () => ({ name: "Heavy Reader" })));
  const heavy = () => t.notices.filter((n) => n.kind === "staffHeavyPaging" && (n.data as any).by === a.me.id && (n.to as any).userId === a.me.id).length;
  const search = (page?: number) => as(a)("GET", `/galaxy/people?q=heavy%20reader${page ? `&page=${page}` : ""}`);
  for (let i = 0; i < 10; i++) await as(a)("GET", "/galaxy/people?page=2");
  for (let page = 2; page <= 10; page++) await search(page);
  for (let i = 0; i < 5; i++) await search(2); // the same people again: nobody new
  await search(1);
  await search();
  assert.equal(heavy(), 0); // 19
  await search(11);
  assert.equal(heavy(), 1); // the 20th, from a search
  await search(11);
  await search(1);
  await search();
  assert.equal(heavy(), 1); // still 20, and no second alert
  await as(a)("GET", "/galaxy/people");
  assert.equal(heavy(), 1);
});
