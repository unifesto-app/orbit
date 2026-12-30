import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, isNull, sql } from "drizzle-orm";
import { HostPage } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { runDeletions } from "../auth/deletion.ts";
import { auditLog, deliveries, documents, eventRequests, hosts, inboxItems, payoutAccounts, payouts, sessions, signatures, staffGrants, staffRoles, teamRoles, users } from "../db/schema.ts";

// EVENT27: a host's owner changes (owner.ts): handed over by the owner, or asked of Orbit by another Admin.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => {
  t = await testApp();
});
after(async () => {
  await t.close();
});

let holder = 0; // the backend holding the row
// n requests waiting behind the held row, or behind one that is (as verify.test.ts).
const blocked = async (n: number) => {
  for (const until = Date.now() + 5000; Date.now() < until; await new Promise((r) => setTimeout(r, 20))) {
    const [r] = (await t.db.execute(sql`with recursive w as materialized (select pid, pg_blocking_pids(pid) as by from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'),
      behind as (select pid from w where ${holder}::int = any(by) union select w.pid from w join behind b on b.pid = any(w.by))
      select count(*)::int as n from behind`)) as unknown as { n: number }[];
    if (r!.n >= n) return;
  }
  assert.fail(`never saw ${n} waiting`);
};
type Held = typeof hosts | typeof eventRequests | typeof signatures;
// Runs `first`, then `second`, while the row is locked: each is waiting before the next step, so `first` goes first.
const meet = async (id: string, first: () => Promise<any>, second: () => Promise<any>, table: Held = hosts) => {
  let p1!: Promise<any>, p2!: Promise<any>;
  await t.db.transaction(async (tx) => {
    const [r] = (await tx.execute(sql`select pg_backend_pid() as pid from ${table} where ${table.id} = ${id} for update`)) as unknown as { pid: number }[];
    holder = r!.pid;
    p1 = first();
    await blocked(1);
    p2 = second();
    await blocked(2);
  });
  return [await p1, await p2];
};

const device = { name: "iPhone", client: "app" as const };
const DAY = 24 * 3600_000;
let n = 0;
const join = async (name = "Riya Kapoor") => {
  const p = `8${String(7_600_000 + ++n * 11).padStart(9, "0")}`;
  t.tick(30_000);
  const from = { "x-forwarded-for": `198.51.100.${n % 250}` }; // codes are counted by address, and this file asks for many
  assert.equal((await t.call("POST", "/auth/code", { to: p }, undefined, from)).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device }, undefined, from);
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const ago = (days: number) => new Date(t.now() - days * DAY);
const staff = async (...roleIds: string[]) => {
  const s = await join("Meera Rao");
  for (const roleId of roleIds.length ? roleIds : [t.roles.hosts]) await t.db.insert(staffGrants).values({ userId: s.me.id, roleId, addedBy: s.me.id, addedAt: ago(2), startsAt: ago(1) });
  return s;
};
const only = async (by: P, ...permissions: ("requests" | "hosts")[]) =>
  staff((await t.db.insert(staffRoles).values({ name: `Only ${permissions} ${++n}`, permissions, createdBy: by.me.id }).returning({ id: staffRoles.id }))[0]!.id);
const seat = async (hostId: string, who: P, x: Partial<typeof teamRoles.$inferInsert> = {}) =>
  (await t.db.insert(teamRoles).values({ hostId, role: "admin", contact: `+91${who.p}`, userId: who.me.id, addedBy: who.me.id, addedAt: ago(40), acceptedAt: ago(40), startedAt: ago(40), ...x }).returning())[0]!.id;
// A host of `a`'s with these Admins, all on it 40 days.
const hosted = async (a: P, admins: P[] = [], kind = "comedy-group") => {
  const { id } = (await as(a)("POST", "/hosts", { name: "Punchline Collective", kind, city: "Hyderabad" })).body as { id: string };
  for (const u of admins) await seat(id, u);
  return id;
};
const fresh = (u: P, at: Date | null = new Date(t.now())) => t.db.update(sessions).set({ freshAt: at, freshVia: "phone" }).where(eq(sessions.userId, u.me.id));
const offer = async (u: P, id: string, to: P) => (await fresh(u), as(u)("POST", `/hosts/${id}/owner`, { to: to.me.id }));
const ask = async (u: P, id: string, why = "left") => (await fresh(u), as(u)("POST", `/hosts/${id}/owner/ask`, { why }));
const accept = async (u: P, id: string) => (await fresh(u), as(u)("POST", `/hosts/${id}/owner/accept`));
const stop = (u: P, id: string) => as(u)("DELETE", `/hosts/${id}/owner`);
const R = { reason: "Spoke to the team" };
const approve = (st: P, r: string) => as(st)("POST", `/galaxy/event-requests/${r}/owner`, R);
const undo = (st: P, r: string) => as(st)("POST", `/galaxy/event-requests/${r}/undo`, R);
const decline = (st: P, r: string) => as(st)("POST", `/galaxy/event-requests/${r}/decline`, R);
const rowsOf = (id: string) => t.db.select().from(eventRequests).where(and(eq(eventRequests.hostId, id), eq(eventRequests.kind, "owner"))).orderBy(eventRequests.createdAt);
const last = async (id: string) => (await rowsOf(id)).at(-1)!;
const age = (r: string, days: number) => t.db.update(eventRequests).set({ createdAt: ago(days) }).where(eq(eventRequests.id, r));
const hostRow = async (id: string) => (await t.db.select().from(hosts).where(eq(hosts.id, id)))[0]!;
const owner = async (id: string) => (await hostRow(id)).ownerId;
const own = async (u: P, id: string) => (await as(u)("GET", `/hosts/${id}`)).body.ownership;
const told = (u: P, kind: string) => t.notices.filter((x) => x.kind === kind && "userId" in x.to && x.to.userId === u.me.id);
const audits = (id: string, action: string) => t.db.select().from(auditLog).where(and(eq(auditLog.targetHost, id), eq(auditLog.action, action))).orderBy(auditLog.at);
const code = (r: { status: number; body: any }) => [r.status, r.body.error];
const handed = async (a: P, id: string, b: P) => {
  assert.equal((await offer(a, id, b)).status, 201);
  assert.equal((await accept(b, id)).status, 200);
  return (await last(id)).id;
};
// The host's last change was 7 days ago: it can be handed on again.
const settle = (id: string) => t.db.update(hosts).set({ ownerSince: ago(7) }).where(eq(hosts.id, id));
// An ask 7 days old, ready for staff.
const waited = async (u: P, id: string) => {
  assert.equal((await ask(u, id)).status, 201);
  const r = (await last(id)).id;
  await age(r, 7);
  return r;
};
const suspend = (u: P) => t.db.update(users).set({ suspendedAt: new Date(t.now()) }).where(eq(users.id, u.me.id));

test("hand over: offered, seen by its two people only, accepted; the host is theirs at once", async () => {
  const a = await join("Asha Owner"), b = await join("Bela Admin"), c = await join("Chand Admin"), desk = await join(), st = await staff();
  const id = await hosted(a, [b, c]);
  await seat(id, desk, { role: "crew" });
  const before = await own(a, id);
  assert.deepEqual(before, {
    state: "none", from: null, to: null, why: null, at: null, until: null, decideFrom: null, mine: false, forMe: false, canStop: false, canAsk: false, askBlock: null, askFrom: null,
    admins: [{ id: b.me.id, name: "Bela Admin" }, { id: c.me.id, name: "Chand Admin" }], lockedUntil: null, handOverFrom: null,
  });
  const sent = await offer(a, id, b);
  assert.equal(sent.status, 201);
  const offered = { ...before, state: "offered", from: { id: a.me.id, name: "Asha Owner" }, to: { id: b.me.id, name: "Bela Admin" }, at: new Date(t.now()).toISOString(), until: new Date(t.now() + 14 * DAY).toISOString() };
  assert.deepEqual(sent.body, { ...offered, mine: true });
  assert.deepEqual(await own(b, id), { ...offered, forMe: true, askBlock: "open", admins: [] });
  assert.deepEqual(await own(c, id), { ...before, askBlock: "open", admins: [] }); // nothing of it, but they can't ask
  assert.ok(HostPage.safeParse((await as(b)("GET", `/hosts/${id}`)).body).success);
  assert.ok(!("ownership" in (await as(desk)("GET", `/hosts/${id}`)).body));
  assert.ok(!("ownership" in (await t.call("GET", `/public/hosts/${(await hostRow(id)).slug}`)).body));
  const until = offered.until;
  assert.deepEqual(told(b, "hostOwnerOffered").map((x) => x.data), [{ hostId: id, hostName: "Punchline Collective", name: "Asha Owner", until }]);
  assert.equal(told(c, "hostOwnerOffered").length, 0);
  assert.deepEqual(await audits(id, "hosts.ownerOffer").then((x) => x.map((r) => [r.actorId, r.targetUser])), [[a.me.id, b.me.id]]);

  // Nobody but the one it's offered to accepts it.
  for (const u of [a, c, desk]) assert.equal((await accept(u, id)).status, 404);
  const was = await hostRow(id);
  await t.db.update(hosts).set({ verifiedAt: was.createdAt, feePlan: "5+0" }).where(eq(hosts.id, id));
  t.tick(1000);
  const done = await accept(b, id);
  assert.equal(done.status, 200);
  const week = new Date(t.now() + 7 * DAY).toISOString();
  assert.deepEqual([done.body.state, done.body.lockedUntil, done.body.handOverFrom, done.body.admins.length], ["none", week, week, 2]);
  assert.deepEqual([(await own(a, id)).lockedUntil, (await own(a, id)).handOverFrom], [week, null]);
  const h = await hostRow(id);
  assert.deepEqual([h.ownerId, h.ownerSince?.getTime(), h.updatedAt.getTime(), !!h.verifiedAt, h.feePlan], [b.me.id, t.now(), t.now(), true, "5+0"]);
  const r = await last(id);
  assert.deepEqual([r.status, r.decidedBy, r.decidedAt?.getTime(), r.why, r.userId, r.fromUserId, r.toUserId], ["approved", b.me.id, t.now(), null, a.me.id, a.me.id, b.me.id]);
  const team = (await as(a)("GET", `/hosts/${id}/team`)).body.members.filter((m: any) => m.role === "admin");
  assert.deepEqual(team.map((m: any) => [m.name, m.owner]).sort(), [["Asha Owner", false], ["Bela Admin", true], ["Chand Admin", false]]);
  const [log] = await audits(id, "hosts.owner");
  assert.deepEqual([log!.actorId, log!.targetUser, log!.data], [b.me.id, b.me.id, { from: a.me.id, to: b.me.id, how: "handover", requestId: r.id }]);
  assert.deepEqual([a, b, c].map((u) => told(u, "ownerChange").map((x) => x.data?.you)), [["old"], ["new"], ["admin"]]);
  const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, a.me.id), eq(inboxItems.kind, "ownerChange")));
  assert.match(item!.text, /Not you\? Tell Orbit/);
  assert.equal(told(st, "staffOwnerAsked").length + told(st, "staffRiskyAction").filter((x) => x.data?.hostId === id).length, 0);
  assert.equal((await accept(b, id)).status, 404);
});

test("who may offer, ask, accept and close; to whom", async () => {
  const a = await join(), b = await join(), c = await join(), desk = await join(), out = await join();
  const id = await hosted(a, [b, c]);
  await seat(id, desk, { role: "crew" });
  assert.equal((await t.call("POST", `/hosts/${id}/owner`, { to: b.me.id })).status, 401);
  for (const u of [b, desk, out]) assert.equal((await offer(u, id, c)).status, 404);
  for (const u of [a, desk, out]) assert.equal((await ask(u, id)).status, 404);
  for (const u of [a, b, desk, out]) assert.equal((await stop(u, id)).status, 404);
  for (const to of [a, desk, out]) assert.deepEqual(code(await offer(a, id, to)), [409, "notAdmin"]);
  for (const x of [{}, { to: "someone" }]) assert.equal((await as(a)("POST", `/hosts/${id}/owner`, x)).status, 400);
  for (const x of [{}, { why: "because" }]) assert.equal((await as(b)("POST", `/hosts/${id}/owner/ask`, x)).status, 400);
  // An invite that hasn't started is no Admin.
  const waiting = await join();
  await seat(id, waiting, { startedAt: null });
  assert.deepEqual(code(await offer(a, id, waiting)), [409, "notAdmin"]);

  assert.equal((await offer(a, id, b)).status, 201);
  assert.equal((await stop(c, id)).status, 404); // not theirs to see, nor to close
  assert.deepEqual(code(await offer(a, id, c)), [409, "ownerOpen"]);
  assert.deepEqual(code(await ask(c, id)), [409, "ownerOpen"]);
  // No thanks: the owner hears. Withdrawn: nobody does.
  assert.equal((await stop(b, id)).status, 200);
  let r = await last(id);
  assert.deepEqual([r.status, r.decidedBy, r.decidedAt?.getTime()], ["withdrawn", b.me.id, t.now()]);
  assert.deepEqual(told(a, "hostOwnerClosed").map((x) => [x.data?.ask, x.data?.reason]), [[false, null]]);
  t.tick(1000);
  assert.equal((await offer(a, id, b)).status, 201);
  assert.equal((await stop(a, id)).body.state, "none");
  r = await last(id);
  assert.deepEqual([r.status, r.decidedBy, r.decidedAt], ["withdrawn", null, null]);
  assert.equal(told(a, "hostOwnerClosed").length + told(b, "hostOwnerClosed").length, 1);
  assert.equal((await audits(id, "hosts.ownerStop")).length, 2);
  assert.equal(await owner(id), a.me.id);
});

test("offering, asking and accepting need a code on this device and no hold; closing needs neither", async () => {
  const a = await join(), b = await join();
  const id = await hosted(a, [b]);
  const tries: [P, string, string, unknown?][] = [[a, "POST", "", { to: b.me.id }], [b, "POST", "/ask", { why: "left" }]];
  const refused = async (want: unknown[]) => {
    for (const [u, m, path, body] of tries) assert.deepEqual(code(await as(u)(m, `/hosts/${id}/owner${path}`, body)), want, path);
  };
  for (const at of [null, new Date(t.now() - 10 * 60_000)]) {
    for (const u of [a, b]) await fresh(u, at);
    await refused([403, "needsFresh"]);
  }
  assert.equal((await rowsOf(id)).length, 0);
  // A number that just moved to a new phone, on an account with an email: held, and the email hears.
  const mark = new Date(t.now() - DAY);
  for (const u of [a, b]) {
    await fresh(u);
    await t.db.update(users).set({ email: `${u.p}@example.com`, emailVerifiedAt: ago(40), newDevicePhoneAt: mark }).where(eq(users.id, u.me.id));
  }
  await refused([403, "held"]);
  assert.equal((await as(a)("POST", `/hosts/${id}/owner`, { to: b.me.id })).body.until, new Date(mark.getTime() + 7 * DAY).toISOString());
  const heard = t.notices.filter((x) => x.kind === "signInMethodChangeHeld" && "contact" in x.to && x.to.contact === `${a.p}@example.com`);
  assert.deepEqual(heard.map((x) => x.data?.method), ["host"]); // once an hour
  // A way in from before then lifts it.
  await t.db.update(sessions).set({ freshVia: "email" }).where(eq(sessions.userId, a.me.id));
  assert.equal((await as(a)("POST", `/hosts/${id}/owner`, { to: b.me.id })).status, 201);
  assert.deepEqual(code(await as(b)("POST", `/hosts/${id}/owner/accept`)), [403, "held"]);
  await fresh(b, null);
  assert.deepEqual(code(await as(b)("POST", `/hosts/${id}/owner/accept`)), [403, "needsFresh"]);
  assert.equal(await owner(id), a.me.id);
  assert.equal((await stop(b, id)).status, 200);
});

test("an offer lapses after 14 days, and doesn't stand in the way of the next; 5 offers a day", async () => {
  const a = await join(), b = await join(), c = await join();
  const id = await hosted(a, [b, c]);
  await offer(a, id, b);
  await age((await last(id)).id, 14);
  for (const u of [a, b]) assert.equal((await own(u, id)).state, "none");
  assert.equal((await own(c, id)).canAsk, true);
  assert.equal((await accept(b, id)).status, 404);
  assert.equal((await stop(a, id)).status, 404);
  assert.equal((await offer(a, id, c)).status, 201);
  assert.deepEqual((await rowsOf(id)).map((r) => [r.status, r.decidedBy]), [["withdrawn", null], ["open", null]]);
  await age((await last(id)).id, 14);
  assert.equal((await ask(b, id)).status, 201);
  assert.equal((await stop(b, id)).status, 200);
  for (let i = 0; i < 5; i++) {
    t.tick(1000);
    assert.equal((await offer(a, id, b)).status, 201, String(i));
    assert.equal((await stop(a, id)).status, 200);
  }
  assert.deepEqual(code(await offer(a, id, b)), [429, "tooMany"]);
});

test("refused for a closed host, a demo account, and a new owner who can't run it", async () => {
  const a = await join(), b = await join(), st = await staff();
  const id = await hosted(a, [b]);
  const set = (v: Partial<typeof hosts.$inferInsert>) => t.db.update(hosts).set(v).where(eq(hosts.id, id));
  const person = (u: P, v: Partial<typeof users.$inferInsert>) => t.db.update(users).set(v).where(eq(users.id, u.me.id));
  for (const status of ["archived", "suspended"] as const) {
    await set({ status });
    assert.deepEqual(code(await offer(a, id, b)), [409, "hostClosed"], status);
    // An archived host is its owner's alone.
    assert.deepEqual(code(await ask(b, id)), status === "archived" ? [404, "notFound"] : [409, "hostClosed"], status);
  }
  await set({ status: "live" });
  for (const u of [a, b]) {
    await person(u, { review: "launch" });
    assert.deepEqual(code(await offer(a, id, b)), [409, "reviewAccount"]);
    assert.deepEqual(code(await ask(b, id)), [409, "reviewAccount"]);
    await person(u, { review: null });
  }
  const gone = [{ suspendedAt: new Date(t.now()) }, { deletionRequestedAt: new Date(t.now()) }];
  const back = { suspendedAt: null, deletionRequestedAt: null };
  for (const v of gone) {
    await person(b, v);
    assert.deepEqual(code(await offer(a, id, b)), [409, "unavailable"]);
    assert.deepEqual((await own(a, id)).admins, []);
    await person(b, back);
  }
  await person(b, gone[1]!);
  assert.deepEqual(code(await ask(b, id)), [409, "leaving"]);
  await person(b, back);

  // Meanwhile, on an offer: the host closes, the taker is leaving, the owner is suspended.
  await offer(a, id, b);
  await set({ status: "suspended" });
  assert.deepEqual(code(await accept(b, id)), [409, "hostClosed"]);
  await set({ status: "paused" });
  await person(b, gone[1]!);
  assert.deepEqual(code(await accept(b, id)), [409, "unavailable"]);
  await person(b, back);
  await suspend(a);
  assert.deepEqual(code(await accept(b, id)), [409, "unavailable"]);
  await person(a, back);
  assert.equal((await stop(b, id)).status, 200);

  // And on an ask.
  const r = await waited(b, id);
  await set({ status: "suspended" });
  assert.deepEqual(code(await approve(st, r)), [409, "hostClosed"]);
  await set({ status: "live" });
  for (const v of [...gone, { review: "launch" as const }]) {
    await person(b, v);
    assert.deepEqual(code(await approve(st, r)), [409, "review" in v ? "reviewAccount" : "unavailable"]);
    await person(b, { ...back, review: null });
  }
  await t.db.update(teamRoles).set({ role: "crew" }).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, b.me.id)));
  assert.deepEqual(code(await approve(st, r)), [409, "notAdmin"]);
  assert.equal(await owner(id), a.me.id);
  assert.equal((await decline(st, r)).status, 200); // whatever the state
});

test("ask Orbit: everyone hears, staff approve after 7 days; HQ reads what Orbit holds", async () => {
  const a = await join("Asha Owner"), b = await join("Bela Admin"), c = await join("Chand Admin"), st = await staff(), on = await staff();
  const id = await hosted(a, [c, on], "venue");
  await seat(id, b, { addedBy: a.me.id });
  await t.db.insert(payoutAccounts).values({ hostId: id, kind: "upi", holder: "A", upi: "a@upi", bankName: "UPI", last4: "a", state: "verified", createdAt: ago(20), updatedAt: ago(9) });
  await t.db.insert(payouts).values([1, 2].map((x) => ({ hostId: id, amountPaise: x * 1000, by: a.me.id, at: new Date(t.now()), createdAt: new Date(t.now()) })));
  await ask(c, id);
  await stop(c, id);
  t.tick(1000);
  const lastUse = new Date(t.now() - 21 * DAY);
  await t.db.update(sessions).set({ lastActiveAt: lastUse }).where(eq(sessions.userId, a.me.id));
  const sent = await ask(b, id, "unreachable");
  assert.equal(sent.status, 201);
  const from = new Date(t.now() + 7 * DAY).toISOString();
  assert.deepEqual([sent.body.state, sent.body.why, sent.body.decideFrom, sent.body.until, sent.body.mine, sent.body.canStop, sent.body.canAsk, sent.body.askBlock], ["asked", "unreachable", from, null, true, false, false, "open"]);
  const seen = await own(c, id);
  assert.deepEqual([seen.state, seen.to.name, seen.mine, seen.forMe, seen.canStop], ["asked", "Bela Admin", false, false, true]);
  const r = await last(id);
  for (const u of [a, c, on]) assert.deepEqual(told(u, "hostOwnerAsked").at(-1)!.data, { hostId: id, hostName: "Punchline Collective", name: "Bela Admin", why: "unreachable", from });
  assert.equal(told(b, "hostOwnerAsked").filter((x) => x.data?.why === "unreachable").length, 0);
  assert.deepEqual(told(st, "staffOwnerAsked").at(-1)!.data, {});
  assert.ok((await t.got(st.me.id, "staffOwnerAsked")).text.every((x) => x === "An Admin asked to be their host’s owner."));
  assert.equal(told(on, "staffOwnerAsked").length, 0);
  const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, a.me.id), eq(inboxItems.kind, "hostOwnerAsked")));
  assert.equal(item!.app, "station"); // a venue's, in Play Partner

  await t.db.update(deliveries).set({ status: "delivered" }).where(eq(deliveries.dedupeKey, `hostOwnerAsked:${a.me.id}:owner:${r.id}`));
  const page = (await as(st)("GET", `/galaxy/event-requests/${r.id}`)).body;
  const { evidence, ...row } = page;
  assert.deepEqual([row.kind, row.status, row.why, row.askedName, row.host.id, row.host.verified, row.canUndo, row.decideFrom, { id: row.owner.id, name: row.owner.name }], ["owner", "open", "unreachable", "Punchline Collective", id, false, false, from, { id: a.me.id, name: "Asha Owner" }]);
  assert.deepEqual([row.user.id, row.to.id, row.from.id], [b.me.id, b.me.id, a.me.id]);
  assert.ok([row.user, row.to, row.from].every((u) => u.phone.includes("••")));
  assert.deepEqual(evidence, {
    ownerSince: evidence.ownerSince, ownerLastActiveAt: lastUse.toISOString(), ownerSuspended: false, ownerTold: evidence.ownerTold, adminSince: evidence.adminSince, addedBy: { id: a.me.id, name: "Asha Owner" },
    bankChangedAt: evidence.bankChangedAt, payouts: { count: 2, amountPaise: 3000 }, otherAdmins: [{ id: c.me.id, name: "Chand Admin" }, { id: on.me.id, name: "Meera Rao" }], adminsGone: [], earlierAsks: 1,
  });
  assert.deepEqual(evidence.ownerTold.map((d: any) => `${d.channel} ${d.status}`).sort(), ["email delivered", "push delivered"]);
  assert.ok(Date.parse(evidence.adminSince) < t.now() - 39 * DAY && Date.parse(evidence.bankChangedAt) < t.now() - 8 * DAY);
  assert.deepEqual((await as(st)("GET", "/galaxy/event-requests?kind=owner")).body.requests.find((x: any) => x.id === r.id), row); // the list leaves the evidence out

  const soon = await approve(st, r.id);
  assert.deepEqual([...code(soon), soon.body.until], [409, "tooSoon", from]);
  await age(r.id, 7 - 1 / 1440);
  assert.deepEqual(code(await approve(st, r.id)), [409, "tooSoon"]);
  await age(r.id, 7);
  assert.equal(await owner(id), a.me.id); // nothing lands by itself
  const done = await approve(st, r.id);
  assert.deepEqual([done.status, done.body.status, done.body.owner.id, done.body.canUndo, done.body.decidedBy, done.body.note], [200, "approved", b.me.id, true, st.me.id, null]);
  assert.deepEqual([(await hostRow(id)).ownerId, (await hostRow(id)).ownerSince?.getTime()], [b.me.id, t.now()]);
  const [log] = await audits(id, "hosts.owner");
  assert.deepEqual([log!.actorId, log!.reason, (log!.data as any).how], [st.me.id, R.reason, "orbit"]);
  assert.deepEqual([a, b, c].map((u) => told(u, "ownerChange").map((x) => [x.data?.you, x.data?.how])), [[["old", "orbit"]], [["new", "orbit"]], [["admin", "orbit"]]]);
  assert.deepEqual(told(st, "staffRiskyAction").filter((x) => x.data?.requestId === r.id).map((x) => [x.data?.action, x.data?.reason]), [["hosts.owner", R.reason]]);
  assert.deepEqual(code(await approve(st, r.id)), [409, "notOpen"]);
  assert.deepEqual(code(await decline(st, r.id)), [409, "notOpen"]);
});

test("asking: 30 days an Admin first, 30 days after a stop or a decline, 3 in 30 days with one's own", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join(), st = await staff();
  const id = await hosted(a, [c, d]);
  const since = ago(30 - 1 / 1440);
  const s = await seat(id, b, { startedAt: since });
  const early = await ask(b, id);
  assert.deepEqual([...code(early), early.body.until], [409, "tooNew", new Date(since.getTime() + 30 * DAY).toISOString()]);
  const o = await own(b, id);
  assert.deepEqual([o.canAsk, o.askBlock, o.askFrom], [false, "tooNew", early.body.until]);
  await t.db.update(teamRoles).set({ startedAt: ago(30) }).where(eq(teamRoles.id, s));
  assert.equal((await own(b, id)).canAsk, true);

  // Stopped by the owner, then by another Admin: each holds only who asked.
  assert.equal((await ask(b, id)).status, 201);
  assert.equal((await stop(a, id)).status, 200);
  const stopped = await last(id);
  assert.deepEqual([stopped.status, stopped.decidedBy], ["withdrawn", a.me.id]);
  const until = new Date(t.now() + 30 * DAY).toISOString();
  assert.deepEqual(told(b, "hostOwnerClosed").map((x) => [x.data?.ask, x.data?.reason, x.data?.until]), [[true, null, until]]);
  const cool = await ask(b, id);
  assert.deepEqual([...code(cool), cool.body.until], [409, "cooldown", until]);
  assert.deepEqual([(await own(b, id)).askBlock, (await own(b, id)).askFrom], ["cooldown", until]);
  t.tick(1000);
  assert.equal((await ask(c, id)).status, 201);
  assert.equal((await stop(b, id)).status, 200);
  assert.deepEqual(code(await ask(c, id)), [409, "cooldown"]);
  await t.db.update(eventRequests).set({ createdAt: ago(35), decidedAt: ago(30) }).where(eq(eventRequests.hostId, id));
  assert.equal((await own(b, id)).canAsk, true);

  // Declined, on day 0: the asker alone hears why, and waits too.
  t.tick(1000);
  assert.equal((await ask(b, id)).status, 201);
  const r = (await last(id)).id;
  const no = await decline(st, r);
  assert.deepEqual([no.status, no.body.kind, no.body.status, no.body.note, no.body.decidedBy], [200, "owner", "declined", R.reason, st.me.id]);
  assert.equal(told(b, "hostOwnerClosed").at(-1)!.data?.reason, R.reason);
  assert.equal(told(a, "hostOwnerClosed").length, 0);
  assert.deepEqual((await audits(id, "hosts.ownerDecline")).map((x) => [x.actorId, x.targetUser]), [[st.me.id, b.me.id]]);
  assert.ok(told(st, "staffRiskyAction").some((x) => x.data?.action === "hosts.ownerDecline" && x.data.requestId === r));
  assert.deepEqual(code(await ask(b, id)), [409, "cooldown"]);

  // Their own withdrawals: no wait, but the 4th in 30 days does.
  for (let i = 0; i < 3; i++) {
    t.tick(1000);
    assert.equal((await ask(d, id)).status, 201);
    assert.equal((await stop(d, id)).status, 200);
  }
  assert.deepEqual(code(await ask(d, id)), [429, "tooMany"]);
  assert.equal((await own(d, id)).askBlock, "tooMany");
  assert.equal(told(d, "hostOwnerClosed").length, 0);
});

test("who answers in HQ: both pages, nobody on the host, nobody it's about; not even the platform owner for themselves", async () => {
  const a = await join(), st = await staff(), on = await staff(), self = await staff(), twin = await staff(), was = await staff();
  const reads = await only(a, "requests"), writes = await only(a, "hosts");
  const id = await hosted(a, [on, self, was]);
  await t.db.update(sessions).set({ deviceHash: "shared-phone" }).where(eq(sessions.userId, twin.me.id));
  const r = await waited(self, id);
  const on2 = async (u: P, device: string) => t.db.update(sessions).set({ phoneHash: device }).where(eq(sessions.userId, u.me.id));
  for (const u of [reads, writes, a]) assert.equal((await approve(u, r)).status, 404);
  assert.equal((await as(writes)("GET", `/galaxy/event-requests/${r}`)).status, 404);
  const each = async (u: P, want: unknown[]) => {
    for (const act of [approve, decline]) assert.deepEqual(code(await act(u, r)), want);
  };
  await each(on, [403, "ownHost"]);
  await each(self, [403, "self"]);
  // Another account of the asker's, then of the owner's: on the same phone.
  for (const u of [self, a]) {
    await on2(u, `phone-${u.p}`);
    await on2(twin, `phone-${u.p}`);
    await each(twin, [403, "self"]);
  }
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, self.me.id));
  assert.deepEqual(code(await approve(self, r)), [403, "self"]);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, self.me.id));
  // On the team, the platform owner may, for someone else.
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, on.me.id));
  assert.equal((await approve(on, r)).status, 200);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, on.me.id));
  for (const u of [self, twin]) assert.deepEqual(code(await undo(u, r)), [403, "self"]);
  assert.deepEqual(code(await undo(was, r)), [403, "ownHost"]);
  for (const u of [reads, writes]) assert.equal((await undo(u, r)).status, 404);
  assert.equal(await owner(id), self.me.id);
  assert.equal((await undo(st, r)).status, 200);
  assert.equal(await owner(id), a.me.id);

  const r2 = await waited(on, id);
  assert.equal((await approve(reads, r2)).status, 404);
  assert.equal((await decline(reads, r2)).status, 200); // Requests is enough to decline
});

test("an owner row never makes a host, and stays out of every other list; an offer never shows in HQ", async () => {
  const a = await join(), b = await join(), c = await join(), st = await staff();
  const id = await hosted(a, [b]), other = await hosted(a, [c]);
  const list = async (q: string) => (await as(st)("GET", `/galaxy/event-requests${q}`)).body;
  const plain = await Promise.all(["", "?status=approved", "?status=declined", "?status=withdrawn", "?kind=verify"].map(list));
  const count = (await t.db.select().from(hosts)).length;
  await offer(a, id, b);
  await ask(c, other);
  const [hidden, r] = [(await last(id)).id, (await last(other)).id];
  for (const x of [hidden, r]) for (const path of ["approve", "changes"]) assert.equal((await as(st)("POST", `/galaxy/event-requests/${x}/${path}`, R)).status, 404, path);
  for (const act of [approve, undo, decline]) assert.equal((await act(st, hidden)).status, 404);
  assert.equal((await as(st)("GET", `/galaxy/event-requests/${hidden}`)).status, 404);
  assert.deepEqual(code(await undo(st, r)), [409, "ownerMoved"]); // it hasn't landed
  assert.deepEqual([(await last(id)).status, (await last(other)).status], ["open", "open"]);
  const open = await list("?kind=owner");
  assert.ok(open.requests.some((x: any) => x.id === r) && !open.requests.some((x: any) => x.id === hidden));
  assert.equal(open.total, open.requests.length);
  assert.equal((await as(st)("GET", "/galaxy/dashboard")).body.waiting.ownerRequests, open.total);

  // Turned down, an offer still isn't HQ's; landed, it is, so Undo reaches it.
  await stop(b, id);
  assert.ok(!(await list("?kind=owner&status=withdrawn")).requests.some((x: any) => x.id === hidden));
  t.tick(1000);
  const landed = await handed(a, id, b);
  await stop(c, other);
  const approved = (await list("?kind=owner&status=approved")).requests.find((x: any) => x.id === landed);
  assert.deepEqual([approved.why, approved.decideFrom, approved.canUndo, approved.owner.id], [null, null, true, b.me.id]);
  assert.equal((await approve(st, landed)).status, 404); // only an ask is approved
  assert.ok((await list("?kind=owner&status=withdrawn")).requests.some((x: any) => x.id === r));

  assert.equal((await t.db.select().from(hosts)).length, count);
  assert.deepEqual(await Promise.all(["", "?status=approved", "?status=declined", "?status=withdrawn", "?kind=verify"].map(list)), plain);
  assert.equal((await as(c)("GET", "/me/event-request")).body, null);
});

test("undo: the latest change alone; the seat comes back, and what was open closes", async () => {
  const a = await join("Asha Owner"), b = await join(), c = await join(), d = await join(), st = await staff();
  const id = await hosted(a, [b, c, d]);
  await handed(a, id, b);
  t.tick(1000);
  await settle(id);
  const second = await handed(b, id, c);
  // b left, and was invited again: that invite gives way to the seat.
  assert.equal((await as(b)("POST", `/hosts/${id}/leave`)).status, 204);
  await seat(id, b, { userId: null, acceptedAt: null, startedAt: null, addedAt: new Date(t.now()) });
  t.tick(1000);
  await settle(id);
  assert.equal((await offer(c, id, d)).status, 201); // the wrong owner passing it on
  t.tick(1000);
  const done = await undo(st, second);
  assert.deepEqual([done.status, done.body.owner.id, done.body.canUndo], [200, b.me.id, false]);
  assert.deepEqual([(await hostRow(id)).ownerId, (await hostRow(id)).ownerSince?.getTime()], [b.me.id, t.now()]);
  const seats = await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), isNull(teamRoles.endedAt), eq(teamRoles.role, "admin")));
  assert.equal(seats.filter((s) => s.userId === b.me.id && s.startedAt).length, 1);
  assert.equal(seats.length, 4); // the invite ended
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy], ["withdrawn", null]);
  assert.deepEqual((await audits(id, "hosts.ownerStop")).map((x) => x.actorId), [st.me.id]);
  assert.equal((await accept(d, id)).status, 404);
  assert.deepEqual(told(c, "hostOwnerClosed").map((x) => [x.data?.how, x.data?.until]), [["undone", null]]);
  const [said] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, c.me.id), eq(inboxItems.kind, "hostOwnerClosed")));
  assert.ok(!/still the owner/.test(said!.text), said!.text);
  assert.deepEqual((await audits(id, "hosts.owner")).map((x) => (x.data as any).how), ["handover", "handover", "undo"]);
  assert.deepEqual([b, c, a].map((u) => { const x = told(u, "ownerChange").at(-1)!.data!; return [x.you, x.how]; }), [["new", "undo"], ["old", "undo"], ["admin", "undo"]]);
  assert.deepEqual(code(await undo(st, second)), [409, "ownerMoved"]);
  // Whoever wrongly had it can be removed at once; the bank waits 7 days more, for all but the owner.
  assert.deepEqual([(await own(b, id)).lockedUntil, (await own(a, id)).lockedUntil], [null, new Date(t.now() + 7 * DAY).toISOString()]);
  const theirs = seats.find((s) => s.userId === c.me.id)!.id;
  assert.equal((await as(b)("DELETE", `/hosts/${id}/team/${theirs}`)).status, 204);
});

test("undo walks back one change at a time; each keeps when; the owner's asker isn't made to wait", async () => {
  const o = await join(), thief = await join(), friend = await join(), c = await join(), st = await staff();
  const id = await hosted(o, [thief, friend, c]);
  const read = async (r: string) => (await as(st)("GET", `/galaxy/event-requests/${r}`)).body;
  const first = await handed(o, id, thief);
  await settle(id);
  await t.db.update(eventRequests).set({ decidedAt: ago(7) }).where(eq(eventRequests.id, first));
  t.tick(1000);
  const second = await handed(thief, id, friend);
  assert.deepEqual([(await read(first)).canUndo, (await read(second)).canUndo, (await read(second)).undoneAt], [true, true, null]);
  t.tick(1000);
  assert.equal((await ask(c, id)).status, 201);
  t.tick(1000);
  const back = await undo(st, second);
  assert.deepEqual([back.status, back.body.owner.id, back.body.status, back.body.undoneAt], [200, thief.me.id, "approved", new Date(t.now()).toISOString()]);
  // The ask was about the wrong owner: closed, with no wait.
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy, (await own(c, id)).canAsk], ["withdrawn", null, true]);
  assert.deepEqual(told(c, "hostOwnerClosed").map((x) => [x.data?.ask, x.data?.how, x.data?.until]), [[true, "undone", null]]);
  assert.deepEqual([(await read(first)).canUndo, (await read(second)).canUndo], [true, false]);
  // Nobody's seat is held by it, and 7 days run from the undo.
  const seatId = async (u: P) => (await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, u.me.id), isNull(teamRoles.endedAt))))[0]!.id;
  assert.deepEqual(code(await offer(thief, id, friend)), [409, "ownerChanged"]);
  assert.equal((await as(thief)("DELETE", `/hosts/${id}/team/${await seatId(friend)}`)).status, 204);
  assert.equal((await as(thief)("DELETE", `/hosts/${id}/team/${await seatId(o)}`)).status, 204);
  t.tick(1000);
  assert.equal((await undo(st, first)).status, 200);
  assert.deepEqual([await owner(id), (await own(o, id)).handOverFrom], [o.me.id, new Date(t.now() + 7 * DAY).toISOString()]);
  assert.equal((await as(o)("DELETE", `/hosts/${id}/team/${await seatId(thief)}`)).status, 204);
  for (const r of [first, second]) assert.deepEqual(code(await undo(st, r)), [409, "ownerMoved"]);
  assert.ok((await as(st)("GET", "/galaxy/event-requests?kind=owner&status=approved")).body.requests.find((x: any) => x.id === first).undoneAt);
});

test("undo: never by whoever gets the host back, the platform owner too", async () => {
  const a = await join(), b = await join();
  const id = await hosted(a, [b]);
  const r = await handed(a, id, b);
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, a.me.id));
  assert.deepEqual(code(await undo(a, r)), [403, "self"]);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, a.me.id));
  assert.equal(await owner(id), b.me.id);
});

test("undo: not to someone gone, leaving or suspended; on a closed host it may; a hold for want of an Admin ends", async () => {
  const a = await join(), b = await join(), st = await staff();
  const id = await hosted(a, [b]);
  const r = await handed(a, id, b);
  for (const v of [{ suspendedAt: new Date(t.now()) }, { deletionRequestedAt: new Date(t.now()) }, { deletedAt: new Date(t.now()) }]) {
    await t.db.update(users).set(v).where(eq(users.id, a.me.id));
    assert.deepEqual(code(await undo(st, r)), [409, "unavailable"]);
    assert.equal((await as(st)("GET", `/galaxy/event-requests/${r}`)).body.canUndo, false);
    await t.db.update(users).set({ suspendedAt: null, deletionRequestedAt: null, deletedAt: null }).where(eq(users.id, a.me.id));
  }
  await as(a)("POST", `/hosts/${id}/leave`);
  await suspend(b);
  await t.db.update(hosts).set({ status: "suspended", suspendedWith: b.me.id }).where(eq(hosts.id, id));
  assert.equal((await undo(st, r)).status, 200);
  assert.deepEqual([(await hostRow(id)).status, (await hostRow(id)).suspendedWith, await owner(id)], ["live", null, a.me.id]);

  const c = await join(), d = await join();
  const two = await hosted(c, [d]);
  const r2 = await handed(c, two, d);
  assert.equal((await as(d)("POST", `/hosts/${two}/archive`)).status, 200);
  assert.equal((await undo(st, r2)).status, 200);
  assert.equal((await as(c)("POST", `/hosts/${two}/restore`)).status, 200);
});

test("the previous owner stays 7 days, but may leave; the asker or the one offered going closes it", async () => {
  const a = await join(), b = await join(), c = await join();
  const id = await hosted(a, [b, c]);
  const seatOf = async (u: P) => (await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, u.me.id), isNull(teamRoles.endedAt))))[0]!.id;
  const remove = async (by: P, u: P) => as(by)("DELETE", `/hosts/${id}/team/${await seatOf(u)}`);
  await offer(a, id, b);
  assert.equal((await remove(c, b)).status, 204);
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy], ["withdrawn", c.me.id]);
  assert.equal(told(a, "hostOwnerClosed").length, 1);
  await seat(id, b);
  t.tick(1000);
  await offer(a, id, b);
  assert.equal((await as(b)("POST", `/hosts/${id}/leave`)).status, 204);
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy], ["withdrawn", b.me.id]);
  await seat(id, b);
  t.tick(1000);
  await ask(b, id);
  assert.equal((await remove(c, b)).status, 204);
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy], ["withdrawn", c.me.id]);
  await seat(id, b);
  t.tick(1000);
  const d = await join();
  await seat(id, d);
  await ask(d, id);
  assert.equal((await as(d)("POST", `/hosts/${id}/leave`)).status, 204);
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy], ["withdrawn", null]);
  assert.equal((await audits(id, "hosts.ownerStop")).length, 4);

  t.tick(1000);
  const r = await handed(a, id, b);
  const no = await remove(b, a);
  assert.deepEqual([...code(no), no.body.until], [409, "wasOwner", new Date((await last(id)).decidedAt!.getTime() + 7 * DAY).toISOString()]);
  assert.deepEqual(code(await remove(c, a)), [409, "wasOwner"]);
  assert.equal((await remove(b, c)).status, 204);
  assert.deepEqual(code(await as(b)("POST", `/hosts/${id}/leave`)), [403, "owner"]);
  assert.match((await as(b)("POST", `/hosts/${id}/leave`)).body.message, /Hand the host to another Admin first/);
  await t.db.update(eventRequests).set({ decidedAt: ago(7) }).where(eq(eventRequests.id, r));
  assert.equal((await remove(b, a)).status, 204);

  const two = await hosted(b, [c]);
  await handed(b, two, c);
  assert.equal((await as(b)("POST", `/hosts/${two}/leave`)).status, 204);
});

const bank = (u: P, id: string) => as(u)("PUT", `/hosts/${id}/payout-account`, { upi: "thief@upi" });
test("not handed on for 7 days after a change, so the first owner keeps their seat and HQ its Undo", async () => {
  const a = await join("Asha Owner"), thief = await join(), friend = await join(), st = await staff();
  const id = await hosted(a, [thief, friend]);
  const first = await handed(a, id, thief);
  const until = new Date(t.now() + 7 * DAY).toISOString();
  const no = await offer(thief, id, friend);
  assert.deepEqual([...code(no), no.body.until], [409, "ownerChanged", until]);
  const [seatA] = await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, a.me.id)));
  assert.deepEqual(code(await as(thief)("DELETE", `/hosts/${id}/team/${seatA!.id}`)), [409, "wasOwner"]);
  assert.equal((await undo(st, first)).status, 200);
  assert.equal(await owner(id), a.me.id);
  // An undo is a change too; 7 days on, the host can be handed over again.
  assert.deepEqual(code(await offer(a, id, friend)), [409, "ownerChanged"]);
  await settle(id);
  assert.equal((await offer(a, id, friend)).status, 201);
});

test("the bank account can't change for 7 days after a new owner, nor while an ask is open; an offer holds nothing", async () => {
  const a = await join(), b = await join(), c = await join();
  const id = await hosted(a, [b, c]);
  await offer(a, id, b);
  assert.equal((await bank(a, id)).status, 200);
  await accept(b, id);
  for (const u of [a, b, c]) {
    const no = await bank(u, id);
    assert.deepEqual([...code(no), no.body.until], [409, "ownerChanged", new Date(t.now() + 7 * DAY).toISOString()]);
  }
  await t.db.update(hosts).set({ ownerSince: ago(7) }).where(eq(hosts.id, id));
  assert.equal((await bank(b, id)).status, 200);
  assert.equal((await own(b, id)).lockedUntil, null);
  await ask(c, id);
  assert.deepEqual(code(await bank(b, id)), [409, "ownerAsked"]);
  await stop(b, id);
  assert.equal((await bank(b, id)).status, 200);
});

test("payouts wait while an ask is open: none asked for, by the host or staff, none marked paid; a cancel still goes", async () => {
  const a = await join(), b = await join(), money = await staff(t.roles.money);
  const id = await hosted(a, [b]);
  await t.db.insert(payoutAccounts).values({ hostId: id, kind: "upi", holder: "A", upi: "a@upi", bankName: "UPI", last4: "a", state: "verified", createdAt: ago(20), updatedAt: ago(20) });
  const e = (await as(a)("POST", `/hosts/${id}/events`, { title: "Open Mic" })).body.id as string;
  const made = async (eventId: string | null) => (await t.db.insert(payouts).values({ hostId: id, eventId, amountPaise: 1000, by: a.me.id, at: new Date(t.now()), createdAt: new Date(t.now()) }).returning())[0]!.id;
  const paid = (p: string) => as(money)("POST", `/galaxy/money/payouts/${p}/paid`, { utr: `UTR${p.slice(0, 8)}` });
  const asks = () => Promise.all([as(b)("POST", `/hosts/${id}/payouts`, { amountPaise: 100 }), as(money)("POST", "/galaxy/money/payouts", { hostId: id, amountPaise: 100, reason: "Slot money" })]);
  const held = async (yes: boolean) => {
    for (const r of [...(await asks()), await paid(await made(null)), await paid(await made(e))]) assert.equal(r.body.error === "ownerAsked", yes, JSON.stringify(r.body));
  };
  await offer(a, id, b);
  await held(false);
  await stop(a, id);
  await ask(b, id);
  await held(true);
  assert.equal((await as(money)("POST", `/galaxy/money/payouts/${await made(e)}/cancel`, { reason: "Asked twice" })).status, 200);
  await stop(a, id);
  await held(false);
});

test("the old owner's unsigned host agreement is voided, a signed one kept; the new owner signs anew", async () => {
  const a = await join(), b = await join();
  const id = await hosted(a, [b]), other = await hosted(a);
  const docs = await t.db.insert(documents).values([1, 2].map((version) => ({ slug: "host-agreement", audience: "host" as const, title: "Host agreement", body: "x", version, publishedAt: ago(1), publishedBy: a.me.id, resign: true, createdBy: a.me.id, createdAt: ago(2) }))).returning();
  const paper = (documentId: string, hostId: string, x: object = {}) => ({ documentId, userId: a.me.id, hostId, body: "x", bodySha256: "x", requestedBy: a.me.id, requestedAt: ago(1), ...x });
  const signed = { typedName: "A", phone: "+91", ip: "1", signedAt: ago(1), pdfKey: "k" };
  const [old, open, elsewhere] = await t.db.insert(signatures).values([paper(docs[0]!.id, id, signed), paper(docs[1]!.id, id), paper(docs[1]!.id, other)]).returning();
  await handed(a, id, b);
  const read = async (s: string) => (await t.db.select().from(signatures).where(eq(signatures.id, s)))[0]!;
  assert.deepEqual([(await read(old!.id)).voidedAt, (await read(open!.id)).voidedBy, (await read(elsewhere!.id)).voidedAt], [null, b.me.id, null]);
  assert.deepEqual((await audits(id, "signatures.void")).map((x) => [x.targetUser, (x.data as any).version]), [[a.me.id, 2]]);
  const agreement = (await as(b)("GET", `/hosts/${id}/agreement`)).body;
  assert.deepEqual([agreement.current, agreement.owner, !!agreement.paper], [false, true, true]);
  assert.equal((await as(b)("POST", `/hosts/${id}/payouts`, { amountPaise: 100 })).body.error, "agreementNeeded");

  // A signing under way: it holds the paper, and names the host in its audit row while a landing holds the host.
  const c = await join();
  await seat(id, c);
  await settle(id);
  const mine = agreement.paper.id as string;
  assert.equal((await offer(b, id, c)).status, 201);
  let landing!: Promise<any>;
  await t.db.transaction(async (tx) => {
    const [r] = (await tx.execute(sql`select pg_backend_pid() as pid from ${signatures} where ${signatures.id} = ${mine} for update`)) as unknown as { pid: number }[];
    holder = r!.pid;
    landing = accept(c, id);
    await blocked(1);
    await tx.update(signatures).set(signed).where(eq(signatures.id, mine));
    await tx.insert(auditLog).values({ actorId: b.me.id, action: "signatures.sign", targetUser: b.me.id, targetHost: id, at: new Date(t.now()) });
  });
  assert.equal((await landing).status, 200);
  assert.deepEqual([!!(await read(mine)).signedAt, (await read(mine)).voidedAt], [true, null]);
  await t.db.update(documents).set({ slug: "old-agreement" }).where(eq(documents.slug, "host-agreement")); // nothing for later tests to wait on
});

test("at once: a removal or a leave against an acceptance", async () => {
  const a = await join(), b = await join(), c = await join();
  const seatIn = async (id: string, u: P) => (await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, u.me.id), isNull(teamRoles.endedAt))))[0]!.id;
  const offered = async () => { const id = await hosted(a, [b, c]); assert.equal((await offer(a, id, b)).status, 201); await fresh(b); return id; };
  // Accepted first: the new owner can't be removed or leave, nor the old one be removed, though each read the old state.
  for (const who of ["new", "old", "leave"] as const) {
    const id = await offered();
    const target = await seatIn(id, who === "old" ? a : b);
    const [won, late] = await meet(id, () => as(b)("POST", `/hosts/${id}/owner/accept`), () => (who === "leave" ? as(b)("POST", `/hosts/${id}/leave`) : as(c)("DELETE", `/hosts/${id}/team/${target}`)));
    assert.equal(won.status, 200, who);
    assert.deepEqual(code(late), who === "old" ? [409, "wasOwner"] : [403, "owner"], who);
    assert.equal(await owner(id), b.me.id);
    assert.ok(await seatIn(id, b));
  }
  // Removed first: there's nothing left to accept.
  const id = await offered();
  const target = await seatIn(id, b);
  const [gone, late] = await meet(id, () => as(c)("DELETE", `/hosts/${id}/team/${target}`), () => as(b)("POST", `/hosts/${id}/owner/accept`));
  assert.deepEqual([gone.status, late.status, await owner(id), (await last(id)).status], [204, 404, a.me.id, "withdrawn"]);
});

test("at once: stop and approve, two asks, the bank and an ask, a payout and an ask", async () => {
  const a = await join(), b = await join(), c = await join(), st = await staff();
  const id = await hosted(a, [b, c]);
  const again = () => t.db.update(eventRequests).set({ createdAt: ago(80), decidedAt: ago(70) }).where(eq(eventRequests.hostId, id));
  let r = await waited(b, id);
  const [stopped, late] = await meet(id, () => stop(a, id), () => approve(st, r));
  assert.deepEqual([stopped.status, ...code(late), await owner(id)], [200, 409, "notOpen", a.me.id]);
  await again();

  for (const u of [b, c]) await fresh(u);
  const raw = (u: P) => () => as(u)("POST", `/hosts/${id}/owner/ask`, { why: "left" });
  const two = await meet(id, raw(b), raw(c));
  assert.deepEqual([two[0].status, ...code(two[1])], [201, 409, "ownerOpen"]);
  await stop(b, id);
  await again();

  const asked = await meet(id, raw(b), () => bank(a, id));
  assert.deepEqual([asked[0].status, ...code(asked[1])], [201, 409, "ownerAsked"]);
  assert.equal((await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, id))).length, 0);
  await stop(b, id);
  await again();
  const paid = await meet(id, raw(b), () => as(a)("POST", `/hosts/${id}/payouts`, { amountPaise: 100 }));
  assert.deepEqual([paid[0].status, ...code(paid[1])], [201, 409, "ownerAsked"]);
  // Removed as they change the bank account: it isn't theirs to change any more.
  await stop(b, id);
  const [seatC] = await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, c.me.id)));
  const off = await meet(id, () => as(a)("DELETE", `/hosts/${id}/team/${seatC!.id}`), () => bank(c, id));
  assert.deepEqual([off[0].status, off[1].status], [204, 404]);

  await again();
  r = await waited(b, id);
  const won = await meet(id, () => approve(st, r), () => stop(a, id));
  assert.deepEqual([won[0].status, won[1].status, await owner(id)], [200, 404, b.me.id]);
});

test("at once, against a landing: the bank account, a payout ask on the old owner's signature", async () => {
  const a = await join(), b = await join(), c = await join();
  const offered = async () => { const id = await hosted(a, [b, c]); assert.equal((await offer(a, id, b)).status, 201); await fresh(b); return id; };
  const take = (id: string) => () => as(b)("POST", `/hosts/${id}/owner/accept`);
  const id = await offered();
  const [won, late] = await meet(id, take(id), () => bank(a, id));
  assert.deepEqual([won.status, ...code(late)], [200, 409, "ownerChanged"]);
  assert.equal((await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, id))).length, 0);
  const two = await offered();
  assert.deepEqual((await meet(two, () => bank(a, two), take(two))).map((x) => x.status), [200, 200]);

  const three = await offered();
  const [doc] = await t.db.insert(documents).values({ slug: "host-agreement", audience: "host", title: "Host agreement", body: "x", version: 9, publishedAt: ago(1), publishedBy: a.me.id, resign: true, createdBy: a.me.id, createdAt: ago(2) }).returning();
  await t.db.insert(signatures).values({ documentId: doc!.id, userId: a.me.id, hostId: three, body: "x", bodySha256: "x", requestedBy: a.me.id, requestedAt: ago(1), typedName: "A", phone: "+91", ip: "1", signedAt: ago(1), pdfKey: "k" });
  const pay = () => as(c)("POST", `/hosts/${three}/payouts`, { amountPaise: 100 });
  assert.equal((await pay()).body.error, "accountNotVerified"); // the agreement is signed
  const [took, unsigned] = await meet(three, take(three), pay);
  assert.deepEqual([took.status, ...code(unsigned)], [200, 409, "agreementNeeded"]);
  await t.db.delete(signatures).where(eq(signatures.documentId, doc!.id));
  await t.db.delete(documents).where(eq(documents.id, doc!.id));
});

test("at once, against an undo: a removal, and the wrong owner's offer", async () => {
  const a = await join(), b = await join(), c = await join(), st = await staff();
  const landed = async () => {
    const id = await hosted(a, [b, c]);
    const r = await handed(a, id, b);
    await settle(id);
    await t.db.update(eventRequests).set({ decidedAt: ago(7) }).where(eq(eventRequests.id, r));
    const [s] = await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, a.me.id)));
    return { id, r, remove: () => as(b)("DELETE", `/hosts/${id}/team/${s!.id}`) };
  };
  const seats = async (id: string) => (await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, a.me.id), isNull(teamRoles.endedAt)))).length;
  let x = await landed();
  const kept = await meet(x.id, () => undo(st, x.r), x.remove);
  assert.deepEqual([kept[0].status, ...code(kept[1]), await seats(x.id)], [200, 403, "owner", 1]);
  x = await landed();
  const again = await meet(x.id, x.remove, () => undo(st, x.r)); // removed first: the seat comes back
  assert.deepEqual([again[0].status, again[1].status, await seats(x.id), await owner(x.id)], [204, 200, 1, a.me.id]);

  const pass = (id: string) => () => as(b)("POST", `/hosts/${id}/owner`, { to: c.me.id });
  x = await landed();
  await fresh(b);
  const first = await meet(x.id, () => undo(st, x.r), pass(x.id));
  assert.deepEqual([first[0].status, first[1].status, (await rowsOf(x.id)).length], [200, 404, 1]);
  x = await landed();
  await fresh(b);
  const late = await meet(x.id, pass(x.id), () => undo(st, x.r));
  assert.deepEqual([late[0].status, late[1].status, (await rowsOf(x.id)).filter((r) => r.status === "open").length], [201, 200, 0]);
  assert.equal(await owner(x.id), a.me.id);
});

test("an offer that lapses while its acceptance waits isn't taken", async () => {
  const a = await join(), b = await join();
  const id = await hosted(a, [b]);
  await offer(a, id, b);
  await fresh(b);
  const r = (await last(id)).id;
  let late!: Promise<any>;
  await t.db.transaction(async (tx) => {
    const [h] = (await tx.execute(sql`select pg_backend_pid() as pid from ${hosts} where ${hosts.id} = ${id} for update`)) as unknown as { pid: number }[];
    holder = h!.pid;
    late = as(b)("POST", `/hosts/${id}/owner/accept`);
    await blocked(1);
    await tx.update(eventRequests).set({ createdAt: ago(14) }).where(eq(eventRequests.id, r));
  });
  assert.deepEqual([(await late).status, await owner(id)], [404, a.me.id]);
});

test("a number just moved to a new phone holds a phone-only account too, but not from deleting itself", async () => {
  const a = await join(), b = await join();
  const id = await hosted(a, [b]);
  await offer(a, id, b);
  for (const u of [a, b]) await t.db.update(users).set({ newDevicePhoneAt: new Date(t.now()) }).where(eq(users.id, u.me.id));
  const no = await accept(b, id);
  assert.deepEqual([...code(no), no.body.until], [403, "held", new Date(t.now() + 7 * DAY).toISOString()]);
  assert.match(no.body.message, /Try again after/);
  await stop(a, id);
  assert.deepEqual([code(await offer(a, id, b)), code(await ask(b, id))], [[403, "held"], [403, "held"]]);
  assert.equal((await as(b)("POST", "/me/deletion")).status, 200);
});

test("a bank account saved before a change can't be verified in the 7 days after, nor any while an ask is open; reject stays; after an undo the owner puts theirs back", async () => {
  const a = await join(), b = await join(), c = await join(), st = await staff(), money = await staff(t.roles.money);
  const id = await hosted(a, [b, c]);
  assert.equal((await bank(b, id)).status, 200); // any Admin, just before
  const saved = async () => (await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, id)))[0]!;
  const check = async (how: "verify" | "reject") => as(money)("POST", `/galaxy/money/payout-accounts/${id}/${how}`, { reason: "Checked the cheque", seen: (await saved()).updatedAt.toISOString() });
  await ask(c, id);
  assert.deepEqual(code(await check("verify")), [409, "ownerAsked"]);
  await stop(c, id);
  t.tick(1000);
  const r = await handed(a, id, b);
  const until = new Date(t.now() + 7 * DAY).toISOString();
  let no = await check("verify");
  assert.deepEqual([...code(no), no.body.until], [409, "ownerChanged", until]);
  for (const u of [a, b]) assert.match((await bank(u, id)).body.message, /can't be added or changed/);
  t.tick(1000);
  assert.equal((await undo(st, r)).status, 200);
  no = await check("verify");
  assert.deepEqual(code(no), [409, "ownerChanged"]);
  assert.equal((await check("reject")).status, 200);
  for (const u of [b, c]) {
    const x = await bank(u, id);
    assert.deepEqual(code(x), [409, "ownerChanged"]);
    assert.match(x.body.message, /only they can/);
  }
  t.tick(1000);
  assert.equal((await bank(a, id)).status, 200);
  assert.equal((await check("verify")).status, 200);
  assert.equal((await saved()).state, "verified");

  // 7 days on, whichever it was.
  const two = await hosted(a, [b]);
  await bank(a, two);
  t.tick(1000);
  await handed(a, two, b);
  await settle(two);
  const [old] = await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, two));
  assert.equal((await as(money)("POST", `/galaxy/money/payout-accounts/${two}/verify`, { reason: "Checked", seen: old!.updatedAt.toISOString() })).status, 200);
});

test("HQ sees the Admins who went, and by whom; staff it's about, or on the host, see none of what Orbit holds", async () => {
  const a = await join("Asha Owner"), b = await join("Bela Admin"), c = await join("Chand Admin"), d = await join("Dev Admin"), old = await join(), self = await staff(), on = await staff(), st = await staff();
  const id = await hosted(a, [b, c, d, self, on]);
  await seat(id, old, { endedAt: ago(31), endedBy: b.me.id, endReason: "removed" });
  const [s] = await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, c.me.id)));
  assert.equal((await as(b)("DELETE", `/hosts/${id}/team/${s!.id}`)).status, 204);
  const removed = new Date(t.now()).toISOString();
  t.tick(1000);
  await ask(b, id);
  t.tick(1000);
  assert.equal((await as(d)("POST", `/hosts/${id}/leave`)).status, 204); // since
  const r = (await last(id)).id;
  const page = (u: P, x: string) => as(u)("GET", `/galaxy/event-requests/${x}`);
  assert.deepEqual((await page(st, r)).body.evidence.adminsGone, [
    { id: d.me.id, name: "Dev Admin", at: new Date(t.now()).toISOString(), by: null },
    { id: c.me.id, name: "Chand Admin", at: removed, by: { id: b.me.id, name: "Bela Admin" } },
  ]);
  const hidden = await page(on, r);
  assert.deepEqual([hidden.status, hidden.body.id, "evidence" in hidden.body], [200, r, false]);
  await stop(a, id);
  t.tick(1000);
  await ask(self, id);
  assert.ok(!("evidence" in (await page(self, (await last(id)).id)).body));
});

test("an open change closes with the host archived, or with its sender or the one offered asking to delete their account", async () => {
  const a = await join(), b = await join(), c = await join();
  const id = await hosted(a, [b]);
  await ask(b, id);
  assert.equal((await as(a)("POST", `/hosts/${id}/pause`)).status, 200);
  assert.equal((await last(id)).status, "open");
  assert.equal((await as(a)("POST", `/hosts/${id}/archive`)).status, 200);
  assert.deepEqual([(await last(id)).status, (await last(id)).decidedBy], ["withdrawn", a.me.id]);
  assert.deepEqual(told(b, "hostOwnerClosed").map((x) => x.data?.how), ["archived"]);

  // The one offered, on one host, and asking for another: both close, and only the offer's sender hears.
  const two = await hosted(a, [c]), three = await hosted(a, [c, b]);
  await offer(a, two, c);
  await ask(c, three);
  assert.equal((await as(c)("POST", "/me/deletion")).status, 200);
  assert.deepEqual([(await last(two)).status, (await last(two)).decidedBy, (await last(three)).status, (await last(three)).decidedBy], ["withdrawn", c.me.id, "withdrawn", null]);
  assert.deepEqual(told(a, "hostOwnerClosed").map((x) => [x.data?.hostId, x.data?.ask]), [[two, false]]);
  assert.equal(told(c, "hostOwnerClosed").length, 0);
  assert.equal((await own(b, three)).canAsk, true);
  assert.equal((await bank(a, three)).status, 200); // the money isn't held any more

  // At once with an acceptance: people are locked first, so it's one or the other.
  const four = await hosted(a, [b]);
  await offer(a, four, b);
  await fresh(b);
  const [gone, late] = await meet(four, () => as(b)("POST", "/me/deletion"), () => as(b)("POST", `/hosts/${four}/owner/accept`));
  assert.deepEqual([gone.status, late.status, await owner(four)], [200, 404, a.me.id]);
});

// O to T to T2, each settled. `st` can undo either.
const passed = async (o: P, thief: P, friend: P, more: P[] = []) => {
  const id = await hosted(o, [thief, friend, ...more]);
  const first = await handed(o, id, thief);
  await settle(id);
  await t.db.update(eventRequests).set({ decidedAt: ago(7) }).where(eq(eventRequests.id, first));
  t.tick(1000);
  return { id, first, second: await handed(thief, id, friend) };
};
test("undo: an account saved or verified since the change is checked again; one saved and verified before it stays", async () => {
  const st = await staff();
  for (const [saved, checked] of [[1, 1], [11, 1], [20, 15]] as const) { // days ago; the change was 10
    const o = await join(), thief = await join();
    const id = await hosted(o, [thief]);
    const r = await handed(o, id, thief);
    await t.db.update(eventRequests).set({ decidedAt: ago(10) }).where(eq(eventRequests.id, r));
    await t.db.update(hosts).set({ ownerSince: ago(10) }).where(eq(hosts.id, id));
    await t.db.insert(payoutAccounts).values({ hostId: id, kind: "upi", holder: "T", upi: "thief@upi", bankName: "UPI", last4: "hief", state: "verified", checkedBy: st.me.id, checkedAt: ago(checked), createdAt: ago(saved), updatedAt: ago(saved) });
    assert.equal((await undo(st, r)).status, 200);
    const [a] = await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, id));
    assert.deepEqual([a!.state, a!.checkedBy, a!.updatedAt.getTime()], checked === 1 ? ["checking", null, ago(saved).getTime()] : ["verified", st.me.id, ago(saved).getTime()]);
    assert.equal((await audits(id, "hosts.owner")).some((x) => (x.data as any).bankRecheck), checked === 1);
  }
});

test("undoing an earlier change undoes every one since, whoever is in between: suspended, or deleted", async () => {
  const st = await staff();
  for (const gone of ["suspended", "deleted"] as const) {
    const o = await join("Asha Owner"), thief = await join(), friend = await join(), c = await join();
    const { id, first, second } = await passed(o, thief, friend, [c]);
    if (gone === "suspended") await suspend(thief);
    else {
      await due(thief);
      assert.equal(await run(), 1);
    }
    const page = async (r: string) => (await as(st)("GET", `/galaxy/event-requests/${r}`)).body;
    assert.deepEqual([(await page(first)).canUndo, (await page(second)).canUndo], [true, false]);
    assert.deepEqual([(await page(first)).undoesLater, (await page(second)).undoesLater], [true, false]);
    assert.deepEqual(code(await undo(st, second)), [409, "unavailable"]); // to them, no
    const [doc] = await t.db.insert(documents).values({ slug: "host-agreement", audience: "host", title: "Host agreement", body: "x", version: 9, publishedAt: ago(1), publishedBy: o.me.id, resign: true, createdBy: o.me.id, createdAt: ago(2) }).returning();
    const [paper] = await t.db.insert(signatures).values({ documentId: doc!.id, userId: friend.me.id, hostId: id, body: "x", bodySha256: "x", requestedBy: o.me.id, requestedAt: ago(1) }).returning();
    t.tick(1000);
    const done = await undo(st, first);
    assert.deepEqual([done.status, done.body.owner.id, done.body.canUndo, done.body.undoneAt], [200, o.me.id, false, new Date(t.now()).toISOString()], gone);
    assert.deepEqual((await rowsOf(id)).map((r) => [r.id, r.undoneAt?.getTime()]), [first, second].map((r) => [r, t.now()]));
    const logs = (await audits(id, "hosts.owner")).filter((x) => (x.data as any).how === "undo");
    assert.deepEqual(logs.map((x) => x.data), [{ from: friend.me.id, to: o.me.id, how: "undo", requestId: first, undone: [first, second] }]);
    assert.ok((await t.db.select().from(signatures).where(eq(signatures.id, paper!.id)))[0]!.voidedAt);
    const heard = (u: P) => told(u, "ownerChange").filter((x) => x.data?.how === "undo").map((x) => x.data?.you);
    assert.deepEqual([o, friend, c].map(heard), [["new"], ["old"], ["admin"]]);
    assert.deepEqual([o, friend, c].map((u) => told(u, "ownerChange").at(-1)!.data!.reason), [R.reason, R.reason, null]);
    assert.deepEqual([(await own(o, id)).lockedUntil, !!(await own(o, id)).handOverFrom, !!(await own(c, id)).lockedUntil], [null, true, true]);
    const [s] = await t.db.select().from(teamRoles).where(and(eq(teamRoles.hostId, id), eq(teamRoles.userId, friend.me.id)));
    assert.equal((await as(o)("DELETE", `/hosts/${id}/team/${s!.id}`)).status, 204); // nothing holds their seat
    for (const r of [first, second]) assert.deepEqual(code(await undo(st, r)), [409, "ownerMoved"]);
    await t.db.delete(signatures).where(eq(signatures.documentId, doc!.id));
    await t.db.delete(documents).where(eq(documents.id, doc!.id));
  }
});

test("undo: not by staff on a device of anyone in between; nor to who has the host already", async () => {
  const o = await join(), thief = await join(), friend = await join(), st = await staff(), twin = await staff();
  const { id, first, second } = await passed(o, thief, friend);
  const third = await (async () => { await settle(id); t.tick(1000); const x = await join(); await seat(id, x); return handed(friend, id, x); })();
  for (const u of [friend, twin]) await t.db.update(sessions).set({ phoneHash: `phone-${friend.p}` }).where(eq(sessions.userId, u.me.id));
  assert.deepEqual(code(await undo(twin, first)), [403, "self"]); // friend is named by the 2nd and 3rd only
  const reads = async (u: P) => !!(await as(u)("GET", `/galaxy/event-requests/${first}`)).body.evidence;
  assert.deepEqual([await reads(twin), await reads(st)], [false, true]); // nor do they read what they can't answer
  assert.equal(await owner(id), (await last(id)).toUserId);
  assert.equal((await undo(st, second)).status, 200);
  assert.deepEqual([await owner(id), (await rowsOf(id)).filter((r) => r.undoneAt).map((r) => r.id)], [thief.me.id, [second, third]]);

  // Handed back by themselves: the first change has nothing to give.
  const two = await hosted(o, [thief]);
  const there = await handed(o, two, thief);
  await settle(two);
  t.tick(1000);
  const back = await handed(thief, two, o);
  assert.equal((await as(st)("GET", `/galaxy/event-requests/${there}`)).body.canUndo, false);
  assert.deepEqual(code(await undo(st, there)), [409, "ownerMoved"]);
  assert.equal((await undo(st, back)).status, 200);
});

test("at once: an undo of an earlier change against a landing", async () => {
  const o = await join(), thief = await join(), friend = await join(), x = await join(), st = await staff();
  const offered = async () => {
    const p = await passed(o, thief, friend, [x]);
    await settle(p.id);
    t.tick(1000);
    assert.equal((await offer(friend, p.id, x)).status, 201);
    await fresh(x);
    return { ...p, take: () => as(x)("POST", `/hosts/${p.id}/owner/accept`) };
  };
  // Landed first: one more change than the undo read, and one more person than it locked. Tried again, it takes that too.
  const a = await offered();
  const [took, late] = await meet(a.id, a.take, () => undo(st, a.first));
  assert.deepEqual([took.status, ...code(late), await owner(a.id)], [200, 409, "ownerMoved", x.me.id]);
  assert.equal((await undo(st, a.first)).status, 200);
  assert.deepEqual([await owner(a.id), (await rowsOf(a.id)).filter((r) => r.undoneAt).length], [o.me.id, 3]);
  // Undone first: there's no offer left to take.
  const b = await offered();
  const [back, none] = await meet(b.id, () => undo(st, b.first), b.take);
  assert.deepEqual([back.status, none.status, await owner(b.id)], [200, 404, o.me.id]);
});

const due = (u: P) => t.db.update(users).set({ deletionRequestedAt: ago(30), deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, u.me.id));
const run = () => runDeletions(t.db, async () => {}, t.now());
test("account deletion: their open changes go, landed ones stay and still read; whoever just got a host isn't deleted", async () => {
  const a = await join(), b = await join(), c = await join(), st = await staff();
  const id = await hosted(a, [b]), two = await hosted(a, [b]), three = await hosted(a, [c]);
  await ask(b, id);
  await offer(a, two, b);
  const landed = await handed(a, three, c);
  assert.equal((await as(a)("POST", `/hosts/${three}/leave`)).status, 204);
  await due(b);
  assert.equal(await run(), 1);
  assert.deepEqual([(await rowsOf(id)).length, (await rowsOf(two)).length], [0, 0]);

  // The previous owner deletes their account: the change still reads, and can't be undone to nobody.
  for (const h of [id, two]) assert.equal((await as(a)("POST", `/hosts/${h}/archive`)).status, 200);
  await due(a);
  assert.equal(await run(), 1);
  const page = await as(st)("GET", `/galaxy/event-requests/${landed}`);
  assert.deepEqual([page.status, page.body.note, page.body.from.name, page.body.from.phone, page.body.canUndo, page.body.evidence.ownerLastActiveAt], [200, null, null, null, false, null]);
  assert.ok((await as(st)("GET", "/galaxy/event-requests?kind=owner&status=approved")).body.requests.some((x: any) => x.id === landed));
  assert.deepEqual(code(await undo(st, landed)), [409, "unavailable"]);
  assert.equal((await own(c, three)).state, "none");
  assert.equal((await own(c, three)).lockedUntil !== null, true);

  // They took a host, then day 30 came: it's cancelled, as they own one. The other way round there's nothing left to take.
  const d = await join(), e = await join();
  const four = await hosted(d, [e]);
  await handed(d, four, e);
  await due(e);
  assert.equal(await run(), 0);
  assert.equal((await t.db.select().from(users).where(eq(users.id, e.me.id)))[0]!.deletionDueAt, null);
  const f = await join(), five = await hosted(d, [f]);
  const r = await waited(f, five);
  await due(f);
  const [ran, late] = await meet(r, run, () => approve(st, r), eventRequests);
  assert.deepEqual([ran, late.status, await owner(five), (await rowsOf(five)).length], [1, 404, d.me.id, 0]);
});

test("the database keeps a change of owner whole, and one open a host", async () => {
  const a = await join(), b = await join();
  const id = await hosted(a, [b]);
  const row = { userId: a.me.id, kind: "owner", hostId: id, fromUserId: a.me.id, toUserId: b.me.id, host: { name: "H", kind: "venue", city: "Hyderabad", about: null } } as const;
  const fails = (x: object, want: string) => assert.rejects(t.db.insert(eventRequests).values({ ...row, ...x }), (e: any) => (e.cause ?? e).code === want, JSON.stringify(x));
  for (const x of [{ undoneAt: new Date(t.now()) }, { hostId: null }, { toUserId: null }, { fromUserId: null }, { toUserId: a.me.id }, { why: "left" }, { userId: b.me.id }, { status: "changes" }, { userId: b.me.id, why: "other" }]) await fails(x, "23514");
  await fails({ kind: "host" }, "23514");
  await t.db.insert(eventRequests).values(row);
  await fails({ userId: b.me.id, why: "left" }, "23505");
});

test("a venue's owner notices are in Play Partner's inbox, and name the venue for the Console", async () => {
  const a = await join("Asha Owner"), b = await join("Bela Admin");
  const id = await hosted(a, [b], "venue");
  const row = async (u: P, kind: string) => (await as(u)("GET", "/me/inbox?app=station")).body.items.filter((x: any) => x.kind === kind).map((x: any) => x.opens);
  const opens = [{ to: "host", host: id }];
  assert.equal((await offer(a, id, b)).status, 201);
  assert.deepEqual(await row(b, "hostOwnerOffered"), opens);
  assert.equal((await stop(b, id)).status, 200);
  assert.deepEqual(await row(a, "hostOwnerClosed"), opens);
  assert.equal((await ask(b, id)).status, 201);
  assert.deepEqual(await row(a, "hostOwnerAsked"), opens);
  assert.equal((await stop(a, id)).status, 200);
  await handed(a, id, b);
  for (const u of [a, b]) assert.deepEqual(await row(u, "ownerChange"), opens);
  assert.equal((await as(b)("GET", "/me/inbox?app=launch")).body.items.length, 0);
});
