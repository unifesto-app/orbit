import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { testApp } from "./testkit.ts";
import { auditLog, inboxItems, staffGrants, supportMessages, supportThreads, users } from "./db/schema.ts";
import { runDeletions } from "./auth/deletion.ts";

// Help and support (X16): Write to us, the person's thread, and Galaxy's Support inbox.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(8_500_000 + ++n * 13).padStart(9, "0")}`;
const DAY = 24 * 3600_000;

const join = async (name = "Riya Kapoor") => {
  const p = phone();
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const staff = async () => {
  const s = await join("Meera Rao");
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.queues, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
const send = async (u: P, body: string, app = "orbit") => {
  t.tick(1000);
  return as(u)("POST", "/me/support", { app, body });
};

test("send: a thread per app, a second message appends, 400 on an empty body, 401 signed out", async () => {
  const a = await join();
  assert.equal((await t.call("POST", "/me/support", { app: "orbit", body: "Hi" })).status, 401);
  assert.equal((await as(a)("POST", "/me/support", { app: "orbit", body: "   " })).status, 400);
  assert.equal((await as(a)("POST", "/me/support", { app: "crew", body: "Hi" })).status, 400);
  assert.equal((await as(a)("POST", "/me/support", { app: "orbit", body: "x".repeat(2001) })).status, 400);

  const one = await send(a, "My ticket didn't show up");
  assert.equal(one.status, 201);
  const two = await send(a, "It's for Open Mic Night");
  assert.equal(two.body.threadId, one.body.threadId);
  const other = await send(a, "Venue question", "station");
  assert.notEqual(other.body.threadId, one.body.threadId);

  const mine = await as(a)("GET", "/me/support?app=orbit");
  assert.equal(mine.body.thread.id, one.body.threadId);
  assert.deepEqual(mine.body.thread.messages.map((m: { body: string; from: string }) => [m.from, m.body]), [
    ["person", "My ticket didn't show up"],
    ["person", "It's for Open Mic Night"],
  ]);
  assert.equal((await as(a)("GET", "/me/support?app=launch")).body.thread, null);
  assert.equal((await as(a)("GET", "/me/support?app=nope")).status, 400);
});

test("GET /me/support shows only your own thread", async () => {
  const a = await join(), b = await join();
  await send(a, "Mine");
  assert.equal((await as(b)("GET", "/me/support?app=orbit")).body.thread, null);
  await send(b, "Theirs");
  const got = await as(b)("GET", "/me/support?app=orbit");
  assert.deepEqual(got.body.thread.messages.map((m: { body: string }) => m.body), ["Theirs"]);
});

test("20 a day, then 429 until tomorrow", async () => {
  const a = await join();
  for (let i = 0; i < 20; i++) assert.equal((await send(a, `Message ${i}`)).status, 201);
  const many = await send(a, "One more");
  assert.equal(many.status, 429);
  assert.equal(many.body.error, "tooMany");
  t.tick(DAY);
  assert.equal((await send(a, "Next day")).status, 201);
});

test("Galaxy: non-holders get 404 on every route", async () => {
  const a = await join();
  const { threadId } = (await send(a, "Hello")).body;
  for (const [m, path, body] of [
    ["GET", "/galaxy/support"],
    ["GET", `/galaxy/support/${threadId}`],
    ["POST", `/galaxy/support/${threadId}/reply`, { body: "Hi" }],
    ["POST", `/galaxy/support/${threadId}/status`, { status: "closed" }],
  ] as const)
    assert.equal((await as(a)(m, path, body)).status, 404, path);
});

test("Galaxy: list, view, reply (answered, logged, a supportReply in the right app), close, reopen", async () => {
  const s = await staff();
  const a = await join("Arjun Mehta");
  const { threadId } = (await send(a, "Payout question", "launch")).body;

  const list = await as(s)("GET", "/galaxy/support");
  const row = list.body.threads.find((r: { id: string }) => r.id === threadId);
  assert.equal(row.app, "launch");
  assert.equal(row.status, "open");
  assert.equal(row.preview, "Payout question");
  assert.equal(row.person.name, "Arjun Mehta");
  assert.match(row.person.phone, /^\+91 ••••••\d{4}$/);
  assert.equal((await as(s)("GET", "/galaxy/support?status=nope")).status, 400);
  assert.equal((await as(s)("GET", `/galaxy/support/${crypto.randomUUID()}`)).status, 404);

  assert.equal((await as(s)("POST", `/galaxy/support/${threadId}/reply`, { body: " " })).status, 400);
  t.tick(1000);
  const r = await as(s)("POST", `/galaxy/support/${threadId}/reply`, { body: "Payouts go every Monday." });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "answered");
  assert.deepEqual(r.body.messages.map((m: { from: string; name: string | null }) => [m.from, m.name]), [
    ["person", null],
    ["staff", "Meera"],
  ]);
  const notice = t.notices.filter((x) => x.kind === "supportReply").at(-1)!;
  assert.deepEqual(notice.to, { userId: a.me.id });
  assert.deepEqual(notice.data, { threadId, app: "launch" });
  const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, a.me.id), eq(inboxItems.kind, "supportReply")));
  assert.equal(item!.app, "launch");
  assert.deepEqual(item!.opens, { to: "help" });
  assert.ok((await t.db.select().from(auditLog).where(and(eq(auditLog.actorId, s.me.id), eq(auditLog.action, "support.reply")))).length);
  assert.equal((await as(s)("GET", "/galaxy/support?status=answered")).body.threads[0].id, threadId);
  assert.equal((await as(a)("GET", "/me/support?app=launch")).body.thread.messages.at(-1).body, "Payouts go every Monday.");

  // The person writes again: open again.
  await send(a, "Thanks, and the fee?", "launch");
  assert.equal((await as(s)("GET", `/galaxy/support/${threadId}`)).body.status, "open");

  // Closed: the next message starts a new thread; the old one can't reopen while that one is live.
  const closed = await as(s)("POST", `/galaxy/support/${threadId}/status`, { status: "closed" });
  assert.equal(closed.body.status, "closed");
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.action, "support.close"))).length, 1);
  assert.equal((await as(s)("POST", `/galaxy/support/${threadId}/status`, { status: "answered" })).status, 400);
  const fresh = await send(a, "New question", "launch");
  assert.equal(fresh.status, 201);
  assert.notEqual(fresh.body.threadId, threadId);
  assert.equal((await as(a)("GET", "/me/support?app=launch")).body.thread.id, fresh.body.threadId);
  const refused = await as(s)("POST", `/galaxy/support/${threadId}/status`, { status: "open" });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, "newerThread");
  // A reply to it is refused too: nothing written, nothing sent.
  const before = await as(a)("GET", "/me/support?app=launch");
  const told = t.notices.length;
  t.tick(1000);
  const noReply = await as(s)("POST", `/galaxy/support/${threadId}/reply`, { body: "Fee is 5%." });
  assert.equal(noReply.status, 409);
  assert.equal(noReply.body.error, "newerThread");
  assert.equal(t.notices.length, told);
  assert.deepEqual(await as(a)("GET", "/me/support?app=launch"), before);
  assert.equal((await as(s)("GET", `/galaxy/support/${threadId}`)).body.messages.length, 3);

  // With the newer one closed, the old one reopens: open, as the person wrote last.
  await as(s)("POST", `/galaxy/support/${fresh.body.threadId}/status`, { status: "closed" });
  assert.equal((await as(s)("POST", `/galaxy/support/${threadId}/status`, { status: "open" })).body.status, "open");
  // A reply to a closed thread reopens it as answered.
  await as(s)("POST", `/galaxy/support/${threadId}/status`, { status: "closed" });
  t.tick(1000);
  await as(s)("POST", `/galaxy/support/${fresh.body.threadId}/reply`, { body: "Answered." });
  const [again] = await t.db.select().from(supportThreads).where(eq(supportThreads.id, fresh.body.threadId));
  assert.equal(again!.status, "answered");
  // Staff wrote last: reopening makes it answered.
  await as(s)("POST", `/galaxy/support/${fresh.body.threadId}/status`, { status: "closed" });
  assert.equal((await as(s)("POST", `/galaxy/support/${fresh.body.threadId}/status`, { status: "open" })).body.status, "answered");
});

test("account deletion takes the person's threads and their messages", async () => {
  const s = await staff();
  const a = await join();
  const { threadId } = (await send(a, "Delete me after this")).body;
  await as(s)("POST", `/galaxy/support/${threadId}/reply`, { body: "Done." });
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, a.me.id));
  assert.equal(await runDeletions(t.db, async () => {}, t.now()), 1);
  assert.equal((await t.db.select().from(supportThreads).where(eq(supportThreads.userId, a.me.id))).length, 0);
  assert.equal((await t.db.select().from(supportMessages).where(eq(supportMessages.threadId, threadId))).length, 0);
});

// Search: GET /galaxy/support?q=
const known = async (name: string, ph: string, email: string) => {
  const u = await join(name);
  await t.db.update(users).set({ phone: ph, email }).where(eq(users.id, u.me.id));
  return u;
};
const q = (s: P, qs: string) => as(s)("GET", `/galaxy/support?${qs}`);
const ids = (r: { body: { threads: { id: string }[] } }) => r.body.threads.map((x) => x.id).sort();

test("Galaxy support search: by name, exact phone or email, every status unless given, at most 20, masked", async () => {
  const s = await staff();
  const a = await known("Quillon Zeppelin", "+919000011122", "quillon.z@example.com");
  const b = await join("Other Person");
  const open = (await send(a, "Where is my ticket?")).body.threadId as string;
  const other = (await send(b, "Unrelated")).body.threadId as string;
  void other;
  assert.deepEqual(ids(await q(s, "q=zEPPel")), [open]);
  assert.deepEqual(ids(await q(s, `q=${encodeURIComponent("+91 90000 11122")}`)), [open]);
  assert.deepEqual(ids(await q(s, "q=9000011122")), [open]);
  assert.deepEqual(ids(await q(s, "q=quillon.z%40EXAMPLE.com")), [open]);
  assert.deepEqual((await q(s, "q=nobodyxyz")).body, { threads: [], total: 0, page: 1, pageSize: 20 });

  // Contacts are masked.
  const row = (await q(s, "q=zeppelin")).body.threads[0];
  assert.equal(row.person.phone, "+91 ••••••1122");
  assert.equal(row.person.email, "q•••@example.com");

  // Every status unless one is given.
  await as(s)("POST", `/galaxy/support/${open}/reply`, { body: "On its way" });
  assert.deepEqual(ids(await q(s, "q=zeppelin")), [open]);
  await as(s)("POST", `/galaxy/support/${open}/status`, { status: "closed" });
  assert.deepEqual(ids(await q(s, "q=zeppelin")), [open]);
  assert.deepEqual(ids(await q(s, "q=zeppelin&status=closed")), [open]);
  assert.deepEqual((await q(s, "q=zeppelin&status=open")).body, { threads: [], total: 0, page: 1, pageSize: 20 });
});

test("Galaxy support search: validation, no q is still open only, Queues only", async () => {
  const s = await staff();
  const a = await known("Wendeline Okafor", "+919000022233", "wendeline@example.com");
  const open = (await send(a, "Hi there")).body.threadId as string;
  assert.equal((await q(s, "q=ab")).status, 400);
  assert.equal((await q(s, "q=%20ab%20")).status, 400);
  assert.equal((await q(s, "q=")).status, 400);
  assert.equal((await q(s, "q=wendeline&status=nope")).status, 400);
  // No q: default open, unchanged.
  assert.ok((await q(s, "")).body.threads.some((r: { id: string }) => r.id === open));
  await as(s)("POST", `/galaxy/support/${open}/reply`, { body: "Done" });
  assert.ok(!(await q(s, "")).body.threads.some((r: { id: string }) => r.id === open));
  assert.ok((await q(s, "status=answered")).body.threads.some((r: { id: string }) => r.id === open)); // a given status still filters
  // Without Queues: 404.
  const p = await join();
  await t.db.insert(staffGrants).values({ userId: p.me.id, roleId: t.roles.hosts, addedBy: p.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.equal((await q(p, "q=wendeline")).status, 404);
  assert.equal((await q(await join(), "q=wendeline")).status, 404);
});

test("Galaxy support search is logged once, by thread ids only, never by what was typed", async () => {
  const s = await staff();
  const a = await known("Fenwick Aldersgate", "+919000033344", "fenwick.a@example.com");
  const th = (await send(a, "Help")).body.threadId as string;
  const logs = async () => (await t.db.select().from(auditLog).where(and(eq(auditLog.actorId, s.me.id), eq(auditLog.action, "support.search")))).sort((x, y) => x.at.getTime() - y.at.getTime());
  const typed: [string, string, string][] = [["+91 90000 33344", "phone", "33344"], ["FENWICK.A@example.com", "email", "fenwick.a"], ["aldersgate", "name", "aldersgate"]];
  let count = 0;
  for (const [text, by] of typed) {
    t.tick(1000);
    assert.equal((await q(s, `q=${encodeURIComponent(text)}`)).status, 200);
    const rows = await logs();
    assert.equal(rows.length, ++count);
    assert.deepEqual(rows.at(-1)!.data, { by, results: [th] });
  }
  // A search that finds nothing is logged too, with no ids.
  await q(s, "q=zzznobody");
  assert.deepEqual((await logs()).at(-1)!.data, { by: "name", results: [] });
  const all = JSON.stringify(await logs()).toLowerCase();
  for (const bad of ["90000 33344", "9000033344", "fenwick", "aldersgate", "example.com", "zzznobody"]) assert.ok(!all.includes(bad), bad);
  // Refused searches and plain lists write nothing.
  await q(s, "q=ab");
  await q(s, "");
  assert.equal((await logs()).length, count + 1);
});

// HQ PR 17: holders of Queues hear when a thread starts waiting (new, or answered before), never of a message into a
// thread already waiting; never the writer, nor the message itself.
test("support: staff told once a thread starts waiting, not for each message", async () => {
  const q = await staff(), a = await staff(), plain = await join();
  for (const u of [q, a, plain]) await t.db.update(users).set({ email: `${u.me.id}@example.com`, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, u.me.id));
  const one = await send(a, "My locker code is 4417");
  assert.equal(one.status, 201);
  const got = await t.got(q.me.id, "staffNewSupport");
  assert.deepEqual(got, { inbox: 1, email: 1, rows: 2, text: ["A new message on Help from the Orbit app is waiting."] });
  assert.equal((await t.got(a.me.id, "staffNewSupport")).rows, 0);
  assert.equal((await t.got(plain.me.id, "staffNewSupport")).rows, 0);
  assert.ok(!JSON.stringify(t.notices.filter((x) => x.kind === "staffNewSupport").map((x) => x.data)).includes("4417"));

  await send(a, "Still waiting");
  assert.equal((await t.got(q.me.id, "staffNewSupport")).inbox, 1);
  assert.equal((await as(q)("POST", `/galaxy/support/${one.body.threadId}/reply`, { body: "On it" })).status, 200);
  await send(a, "Thanks, one more thing");
  assert.equal((await t.got(q.me.id, "staffNewSupport")).inbox, 2);

  await send(a, "From Play Partner", "station");
  assert.ok((await t.got(q.me.id, "staffNewSupport")).text.includes("A new message on Help from Orbit Play Partner is waiting."));

  const undo = await t.breakStaffInbox();
  try {
    const r = await send(a, "Event Partner question", "launch");
    assert.equal(r.status, 201);
    assert.ok((await t.db.select().from(supportThreads).where(eq(supportThreads.id, r.body.threadId))).length);
  } finally {
    await undo();
  }
});

test("Galaxy support pages: a true total past the old caps, no overlap; without page the old cap; Queues only", async () => {
  const s = await staff(), plain = await join();
  const when = new Date(t.now());
  const made = await t.db.insert(users).values(Array.from({ length: 230 }, () => ({ name: "Bulk Threader" }))).returning({ id: users.id });
  await t.db.insert(supportThreads).values(made.map((u) => ({ userId: u.id, app: "orbit" as const, createdAt: when, updatedAt: when }))); // one moment: the id breaks the tie
  const open = (await t.db.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.status, "open"))).length;

  const whole = (await q(s, "status=open")).body;
  assert.deepEqual([whole.threads.length, whole.total, whole.page, whole.pageSize], [200, open, 1, 200]);
  const seen: string[] = [];
  for (let page = 1; page <= Math.ceil(open / 50); page++) {
    const r = (await q(s, `status=open&page=${page}`)).body;
    assert.deepEqual([r.total, r.page, r.pageSize], [open, page, 50]);
    seen.push(...r.threads.map((x: { id: string }) => x.id));
  }
  assert.deepEqual([seen.length, new Set(seen).size], [open, open]);
  assert.deepEqual(whole.threads.map((x: { id: string }) => x.id), seen.slice(0, 200));

  const found = (await q(s, "q=bulk%20threader")).body;
  assert.deepEqual([found.threads.length, found.total, found.page, found.pageSize], [20, 230, 1, 20]);
  const last = (await q(s, "q=bulk%20threader&page=5")).body;
  assert.deepEqual([last.threads.length, last.total, last.page, last.pageSize], [30, 230, 5, 50]);
  assert.deepEqual((await q(s, "status=open&page=99")).body, { threads: [], total: open, page: 99, pageSize: 50 });
  for (const qs of ["page=1", "q=bulk&page=1"]) assert.equal((await q(plain, qs)).status, 404);
});
