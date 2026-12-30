import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, sql } from "drizzle-orm";
import { HostPage } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { runDeletions } from "../auth/deletion.ts";
import { auditLog, deliveries, eventRequests, hosts, inboxItems, staffGrants, staffRoles, teamRoles, users } from "../db/schema.ts";

// EVENT23: a host's Admins ask Orbit to verify it (requests.ts), in the same table as requests to host.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => {
  t = await testApp();
});
after(async () => {
  await t.close();
});

let holder = 0; // the backend holding the row
// n requests waiting behind the held row, or behind one that is (as door.test.ts).
const blocked = async (n: number) => {
  for (const until = Date.now() + 5000; Date.now() < until; await new Promise((r) => setTimeout(r, 20))) {
    const [r] = (await t.db.execute(sql`with recursive w as materialized (select pid, pg_blocking_pids(pid) as by from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'),
      behind as (select pid from w where ${holder}::int = any(by) union select w.pid from w join behind b on b.pid = any(w.by))
      select count(*)::int as n from behind`)) as unknown as { n: number }[];
    if (r!.n >= n) return;
  }
  assert.fail(`never saw ${n} waiting`);
};
// Runs `first`, then `second`, while the row is locked: each is waiting before the next step, so `first` goes first.
const meet = async (id: string, first: () => Promise<any>, second: () => Promise<any>, table: typeof hosts | typeof eventRequests = hosts) => {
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
const join = async () => {
  const p = `8${String(6_000_000 + ++n * 11).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const staff = async (roleId = t.roles.hosts) => {
  const s = await join();
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
const seat = (hostId: string, who: P, role: "admin" | "crew" = "admin", x: object = {}) =>
  t.db.insert(teamRoles).values({ hostId, role, contact: `+91${who.p}`, userId: who.me.id, addedBy: who.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()), ...x });
// A host with everything an ask needs.
const ready = async (u: P, name = "Punchline Collective", kind = "comedy-group") => {
  const h = (await as(u)("POST", "/hosts", { name, kind, city: "Hyderabad" })).body as { id: string };
  await t.db.update(hosts).set({ about: "Stand-up on Fridays", logo: "https://api.test/media/logo.webp", visibility: "public" }).where(eq(hosts.id, h.id));
  return h.id;
};
const LINK = { link: "https://punchline.example.com/" };
const ask = (u: P, id: string, body: unknown = LINK) => as(u)("POST", `/hosts/${id}/verification`, body);
const asksOf = (id: string) => t.db.select().from(eventRequests).where(and(eq(eventRequests.hostId, id), eq(eventRequests.kind, "verify"))).orderBy(eventRequests.createdAt);
const hostRow = async (id: string) => (await t.db.select().from(hosts).where(eq(hosts.id, id)))[0]!;
const page = async (u: P, id: string) => (await as(u)("GET", `/hosts/${id}`)).body;
const R = { reason: "Checked the page" };
const verify = (st: P, id: string, name = "Punchline Collective") => as(st)("POST", `/galaxy/hosts/${id}/verify`, { ...R, name });
const told = (u: P, kind: string) => t.notices.filter((x) => x.kind === kind && "userId" in x.to && x.to.userId === u.me.id);

test("only an Admin asks, and only once the host is live and public with a logo and an about", async () => {
  const a = await join(), desk = await join(), out = await join();
  const id = await ready(a);
  await seat(id, desk, "crew");
  for (const u of [desk, out]) {
    assert.equal((await ask(u, id)).status, 404);
    assert.equal((await as(u)("DELETE", `/hosts/${id}/verification`)).status, 404);
  }
  assert.equal((await t.call("POST", `/hosts/${id}/verification`, LINK)).status, 401);
  assert.equal((await ask(a, "not-an-id")).status, 404);
  for (const link of ["http://a.com", "nodots", "https://me@a.com", 7]) assert.equal((await ask(a, id, { link })).status, 400, String(link));

  const set = (v: Partial<typeof hosts.$inferInsert>) => t.db.update(hosts).set(v).where(eq(hosts.id, id));
  const good = { logo: "l", about: "a", visibility: "public", status: "live" } as const;
  for (const [v, code, missing] of [
    [{ status: "paused" }, "notLive", "live"],
    [{ visibility: "private" }, "pagePrivate", "public"],
    [{ logo: null }, "noLogo", "logo"],
    [{ about: " " }, "noAbout", "about"],
  ] as const) {
    await set({ ...good, ...v });
    const no = await ask(a, id);
    assert.deepEqual([no.status, no.body.error], [409, code]);
    assert.deepEqual((await page(a, id)).verification, { state: "none", at: null, link: null, reason: null, missing: [missing] });
  }
  await set({ ...good, verifiedAt: new Date(t.now()) });
  assert.equal((await ask(a, id)).body.error, "already");
  assert.deepEqual(await asksOf(id), []);
});

test("a demo host, or a reviewer on a real one, never reaches the queue", async () => {
  const a = await join(), reviewer = await join();
  const id = await ready(a);
  await seat(id, reviewer);
  await t.db.update(users).set({ review: "launch" }).where(eq(users.id, reviewer.me.id));
  assert.equal((await ask(reviewer, id)).body.error, "reviewPrivate");
  await t.db.update(hosts).set({ ownerId: reviewer.me.id }).where(eq(hosts.id, id));
  assert.equal((await ask(a, id)).body.error, "reviewPrivate");
  assert.equal((await asksOf(id)).length, 0);
});

test("ask, see where it stands, withdraw; one open ask a host, 3 in 30 days", async () => {
  const a = await join(), b = await join(), desk = await join(), st = await staff();
  const id = await ready(a);
  await seat(id, b);
  await seat(id, desk, "crew");
  const sent = await ask(a, id, { link: " punchline.example.com " });
  assert.equal(sent.status, 201);
  assert.deepEqual(sent.body, { state: "asked", at: new Date(t.now()).toISOString(), link: LINK.link, reason: null, missing: [] });
  const [r] = await asksOf(id);
  assert.deepEqual([r!.userId, r!.link, r!.host, r!.event], [a.me.id, LINK.link, { name: "Punchline Collective", kind: "comedy-group", city: "Hyderabad", about: "Stand-up on Fridays" }, null]);

  // Every Admin sees it, on GET and PATCH; nobody else has the field at all.
  for (const u of [a, b]) assert.deepEqual((await page(u, id)).verification, sent.body);
  assert.deepEqual(HostPage.parse((await as(b)("PATCH", `/hosts/${id}`, { city: "Hyderabad" })).body).verification, sent.body);
  assert.ok(!("verification" in (await page(desk, id))));
  const slug = (await hostRow(id)).slug;
  for (const u of [undefined, a.access]) assert.ok(!("verification" in (await t.call("GET", `/public/hosts/${slug}`, undefined, u)).body));

  assert.equal((await ask(b, id)).body.error, "verifyOpen");
  // Another Admin may withdraw it.
  assert.equal((await as(b)("DELETE", `/hosts/${id}/verification`)).body.state, "none");
  assert.equal((await as(b)("DELETE", `/hosts/${id}/verification`)).status, 404);

  // Straight again after a decline; the 4th in 30 days waits.
  t.tick(1000);
  assert.equal((await ask(b, id)).status, 201);
  assert.equal((await as(st)("POST", `/galaxy/event-requests/${(await asksOf(id))[1]!.id}/decline`, { reason: "No Orbit link there" })).status, 200);
  const no = (await page(a, id)).verification;
  assert.deepEqual([no.state, no.link, no.reason, no.at], ["declined", LINK.link, "No Orbit link there", new Date(t.now()).toISOString()]);
  t.tick(1000);
  assert.equal((await ask(a, id)).status, 201);
  assert.equal((await as(a)("DELETE", `/hosts/${id}/verification`)).status, 200);
  const fourth = await ask(b, id);
  assert.deepEqual([fourth.status, fourth.body.error], [429, "tooMany"]);
  // Only the last 30 days count.
  await t.db.update(eventRequests).set({ createdAt: new Date(t.now() - 30 * DAY - 1000) }).where(eq(eventRequests.hostId, id));
  assert.equal((await ask(b, id)).status, 201);
});

test("a verify ask never becomes a host, and stays out of everything about requests to host", async () => {
  const a = await join(), st = await staff();
  const id = await ready(a);
  const before = (await t.db.select().from(hosts)).length;
  assert.equal((await ask(a, id)).status, 201);
  const [r] = await asksOf(id);
  for (const path of ["approve", "changes"]) assert.equal((await as(st)("POST", `/galaxy/event-requests/${r!.id}/${path}`, R)).status, 404, path);
  assert.deepEqual(await asksOf(id), [r]);
  assert.equal((await t.db.select().from(hosts)).length, before);
  assert.ok(!(await t.db.select().from(auditLog)).some((x) => (x.data as any)?.requestId === r!.id));

  // The person's own request: not this, neither read, edited nor withdrawn.
  assert.equal((await as(a)("GET", "/me/event-request")).body, null);
  assert.equal((await as(a)("DELETE", "/me/event-request")).status, 404);
  const mine = { host: { name: "Second", kind: "venue", city: "Hyderabad" } };
  assert.equal((await as(a)("PATCH", "/me/event-request", mine)).status, 409);
  // Nor in the way of one: asks to verify don't count toward its 5 a day.
  for (let i = 0; i < 5; i++) await t.db.insert(eventRequests).values({ userId: a.me.id, kind: "verify", status: "withdrawn", hostId: id, link: LINK.link, host: r!.host, createdAt: new Date(t.now()) });
  const sent = await as(a)("POST", "/event-requests", mine);
  assert.equal(sent.status, 201);
  assert.equal((await as(a)("POST", "/event-requests", mine)).body.error, "requestOpen");
  assert.equal((await as(a)("GET", "/me/event-request")).body.id, sent.body.id);

  // Each list has its own kind, and each count its own list.
  const list = async (q: string) => (await as(st)("GET", `/galaxy/event-requests${q}`)).body;
  const [plain, verifies] = [await list(""), await list("?kind=verify")];
  assert.ok(plain.requests.some((x: any) => x.id === sent.body.id) && plain.requests.every((x: any) => x.kind === "host"));
  assert.ok(verifies.requests.some((x: any) => x.id === r!.id) && verifies.requests.every((x: any) => x.kind === "verify"));
  assert.deepEqual([plain.total, verifies.total], [plain.requests.length, verifies.requests.length]);
  assert.deepEqual(await list("?kind=host"), plain);
  assert.equal((await as(st)("GET", "/galaxy/event-requests?kind=other")).status, 400);
  assert.equal((await as(a)("GET", "/galaxy/event-requests?kind=verify")).status, 404);
  const { waiting } = (await as(st)("GET", "/galaxy/dashboard")).body;
  assert.deepEqual([waiting.requests, waiting.verifyRequests], [plain.total, verifies.total]);
});

test("a rename keeps the ask open under both names, and takes the tick off", async () => {
  const a = await join(), st = await staff(), fan = await join();
  const id = await ready(a);
  assert.equal((await as(fan)("POST", `/hosts/${id}/follow`)).status, 200);
  await ask(a, id);
  const [r] = await asksOf(id);
  assert.equal((await as(a)("PATCH", `/hosts/${id}`, { name: "Punchline Club" })).body.verification.state, "asked");
  const got = (await as(st)("GET", `/galaxy/event-requests/${r!.id}`)).body;
  assert.deepEqual([got.kind, got.askedName, got.host.name, got.host.id, got.host.followers, got.host.verified, got.link], ["verify", "Punchline Collective", "Punchline Club", id, 1, false, LINK.link]);
  assert.ok(got.user.phone.includes("••"));
  assert.deepEqual((await as(st)("GET", "/galaxy/event-requests?kind=verify")).body.requests.find((x: any) => x.id === r!.id), got);

  // The name staff saw is gone: refused, and the ask still waits. On the new name it's answered.
  assert.equal((await verify(st, id)).body.error, "changed");
  assert.equal((await asksOf(id))[0]!.status, "open");
  assert.equal((await verify(st, id, "Punchline Club")).status, 200);
  const [done] = await asksOf(id);
  assert.deepEqual([done!.status, done!.decidedBy, done!.decidedAt?.getTime()], ["approved", st.me.id, t.now()]);
  assert.equal(told(a, "hostVerified").length, 1);
  const v = (await page(a, id)).verification;
  assert.deepEqual([v.state, v.at, v.link], ["verified", new Date(t.now()).toISOString(), null]);
  // Renamed again: no tick, nothing asked by itself, and they may ask.
  const back = (await as(a)("PATCH", `/hosts/${id}`, { name: "Punchline" })).body;
  assert.deepEqual([back.verified, back.verification.state], [false, "none"]);
  t.tick(1000);
  assert.equal((await ask(a, id)).status, 201);
});

test("a verify from an ask's page answers that ask only, while it's open", async () => {
  const a = await join(), b = await join(), st = await staff();
  const [id, other] = [await ready(a), await ready(b)];
  const from = (askId: string, hostId = id) => as(st)("POST", `/galaxy/hosts/${hostId}/verify`, { ...R, name: "Punchline Collective", askId });
  const refused = async (askId: string, why: string) => {
    const no = await from(askId);
    assert.deepEqual([no.status, no.body.error, (await hostRow(id)).verifiedAt], [409, "notOpen", null], why);
  };
  const last = async () => (await asksOf(id)).at(-1)!;
  assert.equal((await from("not-an-id")).status, 400);

  await ask(a, id);
  const first = (await last()).id;
  assert.equal((await as(st)("POST", `/galaxy/event-requests/${first}/decline`, R)).status, 200);
  await refused(first, "declined");

  t.tick(1000);
  await ask(a, id);
  const second = (await last()).id;
  assert.equal((await as(a)("DELETE", `/hosts/${id}/verification`)).status, 200);
  await refused(second, "withdrawn");

  // Sent again with another link: the page still showing the old one can't verify the new.
  t.tick(1000);
  assert.equal((await ask(a, id, { link: "https://other.example.com" })).status, 201);
  await refused(second, "sent again");
  await ask(b, other);
  await refused((await asksOf(other))[0]!.id, "another host's");
  const third = await last();
  assert.deepEqual([third.status, third.link], ["open", "https://other.example.com/"]);
  assert.equal(told(a, "hostVerified").length, 0);

  assert.equal((await from(third.id)).status, 200);
  assert.deepEqual([(await last()).status, !!(await hostRow(id)).verifiedAt], ["approved", true]);
  assert.equal((await from(third.id)).body.error, "notOpen"); // answered, by whoever
  // The host's own page sends none, and answers whatever is open.
  assert.equal((await verify(st, other)).status, 200);
  assert.equal((await asksOf(other))[0]!.status, "approved");
});

test("decline tells every Admin why; never by staff on the host, or who asked, the platform owner aside", async () => {
  const a = await join(), b = await join(), st = await staff(), on = await staff(), self = await staff();
  const id = await ready(a, "Respawn Arena", "venue");
  for (const u of [b, on]) await seat(id, u);
  await ask(a, id);
  const no = (u: P, r: string) => as(u)("POST", `/galaxy/event-requests/${r}/decline`, { reason: "Your page doesn't show the Orbit link" });
  const first = (await asksOf(id))[0]!.id;
  assert.equal((await no(on, first)).body.error, "ownHost");
  const done = await no(st, first);
  assert.deepEqual([done.status, done.body.kind, done.body.status, done.body.note, done.body.decidedBy], [200, "verify", "declined", "Your page doesn't show the Orbit link", st.me.id]);
  assert.equal((await no(st, first)).body.error, "notOpen");
  for (const u of [a, b, on]) {
    assert.deepEqual(told(u, "hostVerifyDeclined").map((x) => x.data), [{ hostId: id, hostName: "Respawn Arena", reason: "Your page doesn't show the Orbit link" }]);
    assert.equal(told(u, "eventRequestAnswered").length, 0);
  }
  // A venue's lands in Play Partner's inbox.
  const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, a.me.id), eq(inboxItems.kind, "hostVerifyDeclined")));
  assert.equal(item!.app, "station");
  const [log] = (await t.db.select().from(auditLog)).filter((x) => x.action === "hosts.verifyDecline" && x.targetHost === id);
  assert.deepEqual([log!.actorId, log!.targetUser], [st.me.id, a.me.id]);
  assert.ok(told(st, "staffRiskyAction").some((x) => x.data?.action === "hosts.verifyDecline" && x.data.hostId === id && x.data.requestId === first));

  // Who asked, long gone from the team, still can't answer it.
  const id2 = await ready(a);
  await seat(id2, self);
  await ask(self, id2);
  await t.db.update(teamRoles).set({ endedAt: new Date(t.now() - 60 * DAY) }).where(and(eq(teamRoles.hostId, id2), eq(teamRoles.userId, self.me.id)));
  const second = (await asksOf(id2))[0]!.id;
  assert.equal((await no(self, second)).body.error, "self");
  const own = await verify(self, id2);
  assert.deepEqual([own.status, own.body.error, (await hostRow(id2)).verifiedAt], [403, "self", null]);
  // The platform owner may, on their own team.
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, on.me.id));
  await seat(id2, on);
  assert.equal((await no(on, second)).status, 200);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, on.me.id));
});

test("holders of Requests hear of an ask once, with nothing the host typed; not the asker or the host's team", async () => {
  const a = await join(), st = await staff(), on = await staff(), self = await staff();
  const id = await ready(a, "Visit evil example");
  for (const u of [on, self]) await seat(id, u);
  assert.equal((await ask(self, id)).status, 201);
  assert.deepEqual((await t.got(st.me.id, "staffVerifyAsked")).text, ["A host asked to be verified."]);
  assert.deepEqual(told(st, "staffVerifyAsked").map((x) => x.data), [{}]);
  for (const u of [a, on, self]) assert.equal(told(u, "staffVerifyAsked").length, 0);
});

test("at once: two asks make one, a decline and a verify answer once, a rename beats a verify", async () => {
  const a = await join(), b = await join(), st = await staff(), st2 = await staff();
  const id = await ready(a);
  await seat(id, b);
  const two = await meet(id, () => ask(a, id), () => ask(b, id));
  assert.deepEqual(two.map((x) => x.status), [201, 409]);
  assert.equal(two[1].body.error, "verifyOpen");
  assert.equal((await asksOf(id)).length, 1);

  const decline = async () => as(st)("POST", `/galaxy/event-requests/${(await asksOf(id)).at(-1)!.id}/decline`, R);
  // Verified first: the decline finds it answered.
  const v = await meet(id, () => verify(st2, id), decline);
  assert.deepEqual([v[0].status, v[1].status, v[1].body.error], [200, 409, "notOpen"]);
  assert.equal((await asksOf(id))[0]!.status, "approved");
  assert.equal(told(a, "hostVerifyDeclined").length, 0);

  // Declined first: verifying still stands on its own, and the ask keeps its answer.
  await t.db.update(hosts).set({ verifiedAt: null, verifiedBy: null }).where(eq(hosts.id, id));
  t.tick(1000);
  await ask(a, id);
  const d = await meet(id, decline, () => verify(st2, id));
  assert.deepEqual(d.map((x) => x.status), [200, 200]);
  assert.equal((await asksOf(id))[1]!.status, "declined");
  assert.equal((await page(a, id)).verification.state, "verified");

  // Renamed first: no tick on a name nobody checked, and the ask still waits.
  await t.db.update(hosts).set({ verifiedAt: null, verifiedBy: null }).where(eq(hosts.id, id));
  t.tick(1000);
  await ask(a, id);
  const r = await meet(id, () => as(a)("PATCH", `/hosts/${id}`, { name: "Punchline Club" }), () => verify(st2, id));
  assert.deepEqual([r[0].status, r[1].status, r[1].body.error], [200, 409, "changed"]);
  assert.deepEqual([(await hostRow(id)).verifiedAt, (await asksOf(id))[2]!.status], [null, "open"]);
});

test("at once: an ask or a withdrawal against staff's answer", async () => {
  const a = await join(), st = await staff();
  const id = await ready(a);
  const last = async () => (await asksOf(id)).at(-1)!;
  const untick = async () => { await t.db.update(hosts).set({ verifiedAt: null, verifiedBy: null }).where(eq(hosts.id, id)); t.tick(1000); };
  // Asked first: the verify answers it. Verified first: nothing to ask.
  const asked = await meet(id, () => ask(a, id), () => verify(st, id));
  assert.deepEqual([asked[0].status, asked[1].status, (await last()).status], [201, 200, "approved"]);
  await untick();
  const late = await meet(id, () => verify(st, id), () => ask(a, id));
  assert.deepEqual([late[0].status, late[1].body.error, (await asksOf(id)).length], [200, "already", 1]);

  // Withdrawn first: nothing to decline, and nobody hears of one. Declined first: nothing to withdraw.
  await untick();
  await ask(a, id);
  const open = (await last()).id;
  const decline = (r: string) => as(st)("POST", `/galaxy/event-requests/${r}/decline`, R);
  const withdraw = () => as(a)("DELETE", `/hosts/${id}/verification`);
  const w = await meet(id, withdraw, () => decline(open));
  assert.deepEqual([w[0].status, w[1].body.error, (await last()).status, told(a, "hostVerifyDeclined").length], [200, "notOpen", "withdrawn", 0]);
  t.tick(1000);
  await ask(a, id);
  const next = (await last()).id;
  const d = await meet(id, () => decline(next), withdraw);
  assert.deepEqual([d[0].status, d[1].status, (await last()).status, told(a, "hostVerifyDeclined").length], [200, 404, "declined", 1]);
});

test("Requests alone sees an ask but can't verify; Hosts alone verifies, which answers it", async () => {
  const a = await join();
  const role = async (page: "requests" | "hosts") =>
    staff((await t.db.insert(staffRoles).values({ name: `Only ${page}`, permissions: [page], createdBy: a.me.id }).returning({ id: staffRoles.id }))[0]!.id);
  const reads = await role("requests"), verifies = await role("hosts");
  const id = await ready(a);
  await ask(a, id);
  const [r] = await asksOf(id);
  assert.equal((await as(reads)("GET", `/galaxy/event-requests/${r!.id}`)).status, 200);
  assert.equal((await verify(reads, id)).status, 404);
  assert.equal((await as(verifies)("GET", `/galaxy/event-requests/${r!.id}`)).status, 404);
  assert.equal((await as(verifies)("POST", `/galaxy/event-requests/${r!.id}/decline`, R)).status, 404);
  assert.equal((await verify(verifies, id)).status, 200);
  assert.deepEqual([(await asksOf(id))[0]!.status, (await asksOf(id))[0]!.decidedBy], ["approved", verifies.me.id]);
});

test("a decline is over once staff verified the host after it", async () => {
  const a = await join(), st = await staff();
  const id = await ready(a);
  await ask(a, id);
  assert.equal((await as(st)("POST", `/galaxy/event-requests/${(await asksOf(id))[0]!.id}/decline`, R)).status, 200);
  assert.equal((await page(a, id)).verification.state, "declined");
  t.tick(1000);
  assert.equal((await verify(st, id)).status, 200);
  const renamed = (await as(a)("PATCH", `/hosts/${id}`, { name: "Punchline Club" })).body;
  assert.deepEqual([renamed.verified, renamed.verification.state, renamed.verification.reason], [false, "none", null]);
});

test("the database refuses another kind, and a verify ask with no host or no link", async () => {
  const a = await join();
  const id = await ready(a);
  const row = { userId: a.me.id, host: { name: "H", kind: "venue", city: "Hyderabad", about: null } as const };
  for (const x of [{ kind: "other" as never }, { kind: "verify", link: LINK.link }, { kind: "verify", hostId: id }] as const)
    await assert.rejects(t.db.insert(eventRequests).values({ ...row, ...x }), (e: any) => (e.cause ?? e).code === "23514", JSON.stringify(x));
});

test("an answer to a request to host landing as its sender's account is deleted leaves them no message", async () => {
  const a = await join(), st = await staff();
  const r = (await as(a)("POST", "/event-requests", { host: { name: "Second", kind: "venue", city: "Hyderabad" } })).body;
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, a.me.id));
  const [no, gone] = await meet(
    r.id,
    () => as(st)("POST", `/galaxy/event-requests/${r.id}/decline`, R),
    () => runDeletions(t.db, async () => {}, t.now()),
    eventRequests,
  );
  assert.deepEqual([no.status, no.body.status, gone], [200, "declined", 1]);
  assert.equal(told(a, "eventRequestAnswered").length, 1); // it was written, and went with the account
  assert.deepEqual(await t.db.select().from(eventRequests).where(eq(eventRequests.id, r.id)), []);
  assert.deepEqual(await t.db.select().from(inboxItems).where(eq(inboxItems.userId, a.me.id)), []);
  assert.deepEqual(await t.db.select().from(deliveries).where(eq(deliveries.userId, a.me.id)), []);
});

test("the asker leaving keeps the ask; their account's deletion takes it, or an approved one's link and note", async () => {
  const a = await join(), b = await join(), st = await staff();
  const id = await ready(a), other = await ready(a, "Second Stage");
  for (const h of [id, other]) await seat(h, b);
  await ask(b, id);
  assert.equal((await verify(st, id)).status, 200);
  await ask(b, other);
  await t.db.update(eventRequests).set({ note: "kept text" }).where(eq(eventRequests.hostId, id));
  await t.db.update(teamRoles).set({ endedAt: new Date(t.now()) }).where(and(eq(teamRoles.hostId, other), eq(teamRoles.userId, b.me.id)));
  assert.equal((await page(a, other)).verification.state, "asked");

  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, b.me.id));
  assert.equal(await runDeletions(t.db, async () => {}, t.now()), 1);
  assert.deepEqual((await asksOf(id)).map((x) => [x.status, x.note, x.link]), [["approved", null, null]]);
  assert.deepEqual(await asksOf(other), []);
  assert.equal((await ask(a, other)).status, 201);
});
