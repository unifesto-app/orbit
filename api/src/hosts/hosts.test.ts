import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { sign } from "hono/jwt";
import sharp from "sharp";
import { testApp } from "../testkit.ts";
import { runDeletions } from "../auth/deletion.ts";
import { seatCheck } from "../bookings.ts";
import { auditLog, bookings, events, follows, hosts, payments, payouts, refunds, staffGrants, stationClaims, stations, teamRoles, ticketTypes, users, venues } from "../db/schema.ts";

let t: Awaited<ReturnType<typeof testApp>>;
// A second connection that holds a row lock, to make two requests meet in a chosen order.
let lock: ReturnType<typeof postgres>;
before(async () => {
  t = await testApp();
  lock = postgres(t.url, { max: 1, onnotice: () => {} });
});
after(async () => {
  await lock.end();
  await t.close();
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Runs `first`, then `second`, while the host's row is locked, so `second` reaches the database after `first` has queued.
const meet = async (hostId: string, first: () => Promise<any>, second: () => Promise<any>) => {
  let p1: Promise<any>, p2: Promise<any>;
  await lock.begin(async (sql: any) => {
    await sql`select 1 from hosts where id = ${hostId} for update`;
    p1 = first();
    await sleep(400);
    p2 = second();
    await sleep(400);
  });
  return [await p1!, await p2!];
};

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(3_000_000 + ++n * 11).padStart(9, "0")}`;
const e164 = (p: string) => `+91${p}`;
const HOUR = 3600_000, DAY = 24 * HOUR;

const join = async (p = phone()) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(e164(p)), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const start = async (u: P, name = "Punchline Collective") => (await as(u)("POST", "/hosts", { name, kind: "comedy-group", city: "Hyderabad" })).body as { id: string; slug: string };
const makeOwner = async (u: P) => {
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, u.me.id));
};
const give = async (u: P, ...features: string[]) => {
  for (const feature of features as (keyof typeof t.roles)[])
    await t.db.insert(staffGrants).values({ userId: u.me.id, roleId: t.roles[feature], addedBy: u.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
};
const staff = async (...features: string[]) => {
  const s = await join();
  await give(s, ...features);
  return s;
};
const addAdmin = async (owner: P, hostId: string, who: P) => {
  const inv = await as(owner)("POST", `/hosts/${hostId}/team`, { to: who.p });
  assert.equal((await as(who)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  assert.equal((await as(owner)("POST", `/hosts/${hostId}/team/${inv.body.id}/confirm`)).status, 200);
  return inv.body.id as string;
};
// One host's rows of an action: tests share a database.
const audits = async (action: string, hostId: string) => (await t.db.select().from(auditLog)).filter((a) => a.action === action && a.targetHost === hostId);
const row = async (id: string) => (await t.db.select().from(hosts).where(eq(hosts.id, id)))[0]!;
const R = { reason: "checked the page" };
// A verify body: the host's name as staff would have just read it.
const vb = async (id: string) => ({ ...R, name: (await row(id)).name });

test("an Admin edits the host; renaming removes verification", async () => {
  const a = await join(), b = await join(), out = await join(), st = await staff("hosts");
  const h = await start(a);
  await addAdmin(a, h.id, b);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).status, 200);
  const e = await as(b)("PATCH", `/hosts/${h.id}`, { about: "Stand-up nights", website: "https://punchline.in", city: "Pune" });
  assert.equal(e.status, 200);
  assert.equal(e.body.about, "Stand-up nights");
  assert.equal(e.body.verified, true); // not renamed
  assert.equal(e.body.owner, false);
  const r = await as(a)("PATCH", `/hosts/${h.id}`, { name: " Punchline Comedy " });
  assert.equal(r.body.name, "Punchline Comedy");
  assert.equal(r.body.verified, false);
  assert.equal((await row(h.id)).verifiedBy, null);
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, {})).status, 400);
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { website: "http://x.in" })).status, 400);
  assert.equal((await as(out)("PATCH", `/hosts/${h.id}`, { about: "x" })).status, 404);
  assert.equal((await as(out)("GET", `/hosts/${h.id}`)).status, 404);
  assert.equal((await as(b)("GET", `/hosts/${h.id}`)).body.status, "live");
});

// Links that aren't one track, video or post (APP24).
const NOT_CLIPS = ["", "http://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "https://evil.com/open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "https://open.spotify.com.evil.com/track/4uLU6hMCjMI75M1A2tKUQC", "javascript:alert(1)", "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"];

test("a host's clip: its Admins', kept as the plain link, and public on an act's page alone", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  const pub = async () => (await t.call("GET", `/public/hosts/${h.slug}`)).body.clip;
  const set = (u: P, clip: unknown) => as(u)("PATCH", `/hosts/${h.id}`, { clip });
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { kind: "performer" })).body.clip, null);
  assert.equal(await pub(), null);
  const url = "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC";
  assert.equal((await set(out, url)).status, 404);
  assert.equal((await t.call("PATCH", `/hosts/${h.id}`, { clip: url })).status, 401);
  assert.equal((await set(a, `${url}?si=abc&utm_source=x`)).body.clip, url);
  assert.equal(await pub(), url);
  for (const bad of NOT_CLIPS) assert.equal((await set(a, bad)).status, 400, bad);
  // On another kind it's kept for the team, not shown.
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { kind: "company" })).body.clip, url);
  assert.equal(await pub(), null);
  await as(a)("PATCH", `/hosts/${h.id}`, { kind: "jam-circle" });
  assert.equal(await pub(), url);
  assert.equal((await set(a, null)).body.clip, null);
  assert.equal(await pub(), null);
});

test("a suspended host reads only", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  const e = await as(a)("PATCH", `/hosts/${h.id}`, { about: "x" });
  assert.equal(e.status, 409);
  assert.equal(e.body.error, "hostClosed");
  const g = await as(a)("GET", `/hosts/${h.id}`);
  assert.equal(g.body.suspendReason, R.reason);
  assert.deepEqual((await as(a)("GET", "/me")).body.teams.map((x: any) => x.status), ["paused"]); // closed, not archived
});

test("a new link keeps the old one, and nobody else can take it", async () => {
  const a = await join(), b = await join();
  const h = await start(a), other = await start(b, "Other Crew");
  const old = h.slug;
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { slug: "punchline" })).body.slug, "punchline");
  const viaOld = await t.call("GET", `/public/hosts/${old}`);
  assert.equal(viaOld.status, 200);
  assert.equal(viaOld.body.slug, "punchline"); // the client redirects
  assert.equal((await t.call("GET", "/public/hosts/punchline")).body.id, h.id);
  for (const slug of [old, "punchline"]) {
    const r = await as(b)("PATCH", `/hosts/${other.id}`, { slug });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, "linkTaken");
  }
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { slug: old })).body.slug, old); // its own old link is free to return to
  assert.equal((await t.call("GET", "/public/hosts/punchline")).body.slug, old);
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { slug: "Bad Slug" })).status, 400);
});

test("only the owner pauses, resumes, archives and restores", async () => {
  const a = await join(), b = await join(), st = await staff("hosts");
  const h = await start(a);
  await addAdmin(a, h.id, b);
  assert.equal((await as(b)("POST", `/hosts/${h.id}/pause`)).status, 404); // an Admin, not the owner
  assert.equal((await as(a)("POST", `/hosts/${h.id}/resume`)).body.error, "notNow");
  assert.equal((await as(a)("POST", `/hosts/${h.id}/pause`)).body.status, "paused");
  assert.ok(t.notices.some((x) => x.kind === "hostStatus" && (x.to as any).userId === b.me.id && (x.data as any).status === "paused"));
  assert.ok(!t.notices.some((x) => x.kind === "hostStatus" && (x.to as any).userId === a.me.id));
  assert.equal((await as(a)("POST", `/hosts/${h.id}/pause`)).status, 409);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/resume`)).body.status, "live");
  assert.equal((await as(a)("POST", `/hosts/${h.id}/archive`)).body.status, "archived");
  assert.equal((await as(b)("GET", `/hosts/${h.id}`)).status, 404); // archived is closed to all but the owner
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).status, 200);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/restore`)).body.status, "live");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  for (const action of ["pause", "resume", "archive", "restore"]) assert.equal((await as(a)("POST", `/hosts/${h.id}/${action}`)).status, 409, action);
});

test("follow, unfollow and my follows", async () => {
  const a = await join(), f = await join(), st = await staff("hosts");
  const h1 = await start(a, "First"), h2 = await start(a, "Second"), h3 = await start(a, "Third");
  assert.equal((await as(f)("POST", `/hosts/${h1.id}/follow`)).body.following, true);
  assert.equal((await as(f)("POST", `/hosts/${h1.id}/follow`)).status, 200); // idempotent
  t.tick(1000);
  await as(f)("POST", `/hosts/${h2.id}/follow`);
  t.tick(1000);
  await as(f)("POST", `/hosts/${h3.id}/follow`);
  assert.deepEqual((await as(f)("GET", "/me/follows")).body.map((x: any) => x.name), ["Third", "Second", "First"]);
  assert.deepEqual(Object.keys((await as(f)("GET", "/me/follows")).body[0]).sort(), ["city", "id", "logo", "name", "notify", "slug", "verified"]);
  assert.equal((await as(f)("GET", "/me/follows")).body[0].notify, "all");
  assert.equal((await as(f)("PUT", `/me/follows/${h3.id}/notify`, { notify: "off" })).status, 204);
  assert.deepEqual((await as(f)("GET", "/me/follows")).body.map((x: any) => x.notify), ["off", "all", "all"]);
  await as(a)("PATCH", `/hosts/${h1.id}`, { visibility: "private" });
  await as(a)("POST", `/hosts/${h2.id}/pause`);
  await as(st)("POST", `/galaxy/hosts/${h3.id}/suspend`, R);
  assert.deepEqual((await as(f)("GET", "/me/follows")).body, []); // hidden...
  assert.equal((await t.db.select().from(follows).where(eq(follows.userId, f.me.id))).length, 3); // ...never deleted
  for (const h of [h1, h2, h3]) assert.equal((await as(f)("POST", `/hosts/${h.id}/follow`)).status, 404);
  assert.equal((await as(f)("DELETE", `/hosts/${h1.id}/follow`)).status, 204);
  assert.equal((await as(f)("DELETE", `/hosts/nope/follow`)).status, 204);
  assert.equal((await as(f)("POST", `/hosts/nope/follow`)).status, 404);
  assert.equal((await t.call("POST", `/hosts/${h1.id}/follow`)).status, 401);
});

test("the public read: private and paused hosts aren't there; the count shows from 10", async () => {
  const a = await join(), g = await join();
  const h = await start(a, "Open Mic");
  await as(a)("PATCH", `/hosts/${h.id}`, { about: "Mic nights" });
  const pub = await t.call("GET", `/public/hosts/${h.slug}`);
  assert.equal(pub.status, 200);
  assert.deepEqual(Object.keys(pub.body).sort(), ["about", "banner", "city", "clip", "clubs", "following", "followers", "id", "kind", "logo", "loves", "name", "parent", "slug", "verified", "website"].sort());
  assert.equal(pub.body.following, null);
  assert.equal(pub.body.followers, null);
  assert.equal((await as(g)("GET", `/public/hosts/${h.slug}`)).body.following, false);
  await as(g)("POST", `/hosts/${h.id}/follow`);
  assert.equal((await as(g)("GET", `/public/hosts/${h.slug}`)).body.following, true);
  assert.equal((await t.call("GET", `/public/hosts/${h.slug}`, undefined, "garbage")).status, 401);
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).body.followers, 1); // exact for the team
  for (let i = 0; i < 8; i++) await as(await join())("POST", `/hosts/${h.id}/follow`);
  assert.equal((await t.call("GET", `/public/hosts/${h.slug}`)).body.followers, null); // 9
  await as(await join())("POST", `/hosts/${h.id}/follow`);
  assert.equal((await t.call("GET", `/public/hosts/${h.slug}`)).body.followers, 10);
  await as(a)("POST", `/hosts/${h.id}/pause`);
  assert.equal((await t.call("GET", `/public/hosts/${h.slug}`)).status, 404);
  await as(a)("POST", `/hosts/${h.id}/resume`);
  await as(a)("PATCH", `/hosts/${h.id}`, { visibility: "private" });
  assert.equal((await t.call("GET", `/public/hosts/${h.slug}`)).status, 404);
  assert.equal((await t.call("GET", `/public/hosts/nowhere`)).status, 404);
});

test("clubs and parent appear on the public read only when public and live", async () => {
  const a = await join(), st = await staff("hosts");
  const p = await start(a, "Parent"), c1 = await start(a, "Club One"), c2 = await start(a, "Club Two");
  for (const c of [c1, c2]) assert.equal((await as(st)("PUT", `/galaxy/hosts/${c.id}/parent`, { parentId: p.id, ...R })).status, 200);
  assert.deepEqual((await t.call("GET", `/public/hosts/${p.slug}`)).body.clubs.map((x: any) => x.name), ["Club One", "Club Two"]);
  assert.equal((await t.call("GET", `/public/hosts/${c1.slug}`)).body.parent.name, "Parent");
  await as(a)("PATCH", `/hosts/${c2.id}`, { visibility: "private" });
  await as(a)("POST", `/hosts/${p.id}/pause`);
  assert.equal((await t.call("GET", `/public/hosts/${c1.slug}`)).body.parent, null);
  await as(a)("POST", `/hosts/${p.id}/resume`);
  assert.deepEqual((await t.call("GET", `/public/hosts/${p.slug}`)).body.clubs.map((x: any) => x.name), ["Club One"]);
});

test("Galaxy hosts are for holders of Hosts alone", async () => {
  const a = await join(), nobody = await join(), people = await staff("people");
  const h = await start(a);
  for (const u of [nobody, people]) {
    assert.equal((await as(u)("GET", "/galaxy/hosts?q=punchline")).status, 404);
    assert.equal((await as(u)("GET", `/galaxy/hosts/${h.id}`)).status, 404);
    assert.equal((await as(u)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).status, 404);
  }
});

test("Galaxy search and the staff page", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a, "Zebra 100%_Crew");
  assert.equal((await as(st)("GET", "/galaxy/hosts?q=z")).status, 400);
  assert.equal((await as(st)("GET", "/galaxy/hosts")).body[0].id, h.id); // no search: the newest first
  assert.deepEqual((await as(st)("GET", "/galaxy/hosts?q=zebra 100%_")).body.map((x: any) => x.id), [h.id]);
  assert.equal((await as(st)("GET", "/galaxy/hosts?q=zebra%25")).body.length, 0); // % isn't a wildcard
  await as(a)("PATCH", `/hosts/${h.id}`, { slug: "zebra-crew" });
  assert.deepEqual((await as(st)("GET", `/galaxy/hosts?q=${h.slug}`)).body.map((x: any) => x.id), [h.id]); // an old slug, exactly
  const p = await as(st)("GET", `/galaxy/hosts/${h.id}`);
  assert.equal(p.status, 200);
  assert.deepEqual(p.body.team, [{ userId: a.me.id, name: "Riya Kapoor", role: "admin", owner: true }]);
  assert.match(p.body.owner.phone, /^\+91 ••••••\d{4}$/);
  assert.equal(p.body.verified, null);
  const logged = await audits("hosts.view", h.id);
  assert.equal(logged.length, 1);
  assert.equal(logged[0]!.targetHost, h.id);
  assert.equal((await as(st)("GET", "/galaxy/hosts/not-an-id")).status, 404);
});

test("verify and unverify, audited and announced", async () => {
  const a = await join(), b = await join(), st = await staff("hosts", "people");
  const h = await start(a);
  await addAdmin(a, h.id, b);
  assert.equal((await as(st)("DELETE", `/galaxy/hosts/${h.id}/verify`, R)).body.error, "notVerified");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, { reason: "x" })).status, 400);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).body.error, "already");
  const h1 = await row(h.id);
  assert.equal(h1.verifiedBy, st.me.id);
  const [v] = await audits("hosts.verify", h.id);
  assert.equal(v!.targetHost, h.id);
  assert.equal(v!.reason, R.reason);
  assert.equal((await audits("hosts.verify", h.id)).length, 1); // the refused one wrote nothing
  for (const u of [a, b]) assert.ok(t.notices.some((x) => x.kind === "hostVerified" && (x.to as any).userId === u.me.id));
  assert.ok(t.notices.some((x) => x.kind === "staffRiskyAction" && (x.to as any).userId === st.me.id && (x.data as any).action === "hosts.verify"));
  assert.equal((await as(st)("DELETE", `/galaxy/hosts/${h.id}/verify`, { reason: "wrong page" })).status, 200);
  assert.equal((await row(h.id)).verifiedAt, null);
  assert.equal((await audits("hosts.unverify", h.id)).length, 1);
  assert.ok(t.notices.some((x) => x.kind === "hostUnverified" && (x.to as any).userId === b.me.id && (x.data as any).reason === "wrong page"));
});

test("staff suspend and lift; a paused host goes back to paused", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a);
  const [bad] = [await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)];
  assert.equal(bad.body.error, "notSuspended");
  await as(a)("POST", `/hosts/${h.id}/pause`);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, { reason: "fake events" })).status, 200);
  const s = await row(h.id);
  assert.equal(s.status, "suspended");
  assert.equal(s.suspendedWith, null);
  assert.equal(s.liftTo, "paused");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).body.error, "already");
  assert.ok(t.notices.some((x) => x.kind === "hostSuspended" && (x.to as any).userId === a.me.id && (x.data as any).reason === "fake events"));
  const [aud] = await audits("hosts.suspend", h.id);
  assert.equal(aud!.targetHost, h.id);
  assert.equal(aud!.reason, "fake events");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).body.status, "paused");
  const l = await row(h.id);
  assert.equal(l.suspendReason, null);
  assert.equal(l.liftTo, null);
  assert.ok(t.notices.some((x) => x.kind === "hostLifted" && (x.to as any).userId === a.me.id));
  assert.equal((await audits("hosts.lift", h.id)).length, 1);
  await as(a)("POST", `/hosts/${h.id}/resume`);
  await as(a)("POST", `/hosts/${h.id}/archive`);
  // Staff suspend an archived host too; the owner can't restore it, and a lift puts it back archived.
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  assert.equal((await row(h.id)).liftTo, "archived");
  assert.equal((await as(a)("POST", `/hosts/${h.id}/restore`)).body.error, "notNow");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).body.status, "archived");
  assert.equal((await row(h.id)).status, "archived");
});

test("a staff suspension survives the account-tied lift; an account-tied hold can be taken over", async () => {
  const a = await join(), b = await join(), st = await staff("hosts", "people");
  const h = await start(a), h2 = await start(b, "Held One");
  assert.equal((await as(st)("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "chargeback", until: null })).status, 200);
  assert.equal((await row(h.id)).status, "suspended"); // held for want of an Admin
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).body.error, "notSuspended"); // account-tied, not staff's
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200); // taken over
  assert.equal((await row(h.id)).suspendedWith, null);
  assert.equal((await as(st)("POST", `/galaxy/people/${a.me.id}/lift`, R)).status, 200);
  assert.equal((await row(h.id)).status, "suspended"); // stays
  // Lifting while the only Admin is still suspended puts it straight back on hold.
  assert.equal((await as(st)("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "again", until: null })).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).body.status, "suspended");
  const held = await row(h.id);
  assert.equal(held.suspendedWith, a.me.id);
  assert.equal(held.suspendReason, null);
  assert.equal((await as(st)("POST", `/galaxy/people/${a.me.id}/lift`, R)).status, 200);
  assert.equal((await row(h.id)).status, "live"); // now the account-tied lift works
  assert.equal((await row(h2.id)).status, "live");
});

test("parent: one level deep", async () => {
  const a = await join(), st = await staff("hosts");
  const [p, c, g, x] = [await start(a, "P"), await start(a, "C"), await start(a, "G"), await start(a, "X")];
  const put = (id: string, parentId: string | null) => as(st)("PUT", `/galaxy/hosts/${id}/parent`, { parentId, ...R });
  assert.equal((await put(c.id, p.id)).status, 200);
  assert.equal((await row(c.id)).parentId, p.id);
  assert.equal((await audits("hosts.parent", c.id)).length, 1);
  assert.ok(t.notices.some((n) => n.kind === "hostParentSet" && (n.data as any).parentName === "P"));
  assert.equal((await put(g.id, c.id)).body.error, "tooDeep"); // the parent is a club
  assert.equal((await put(p.id, x.id)).body.error, "tooDeep"); // the host has clubs
  assert.equal((await put(x.id, x.id)).body.error, "self");
  assert.equal((await put(x.id, "00000000-0000-4000-8000-000000000000")).body.error, "notFound");
  await as(a)("POST", `/hosts/${g.id}/archive`);
  assert.equal((await put(x.id, g.id)).body.error, "notFound"); // archived
  assert.equal((await audits("hosts.parent", c.id)).length, 1); // refusals write nothing
  assert.equal((await put(c.id, null)).status, 200);
  assert.equal((await row(c.id)).parentId, null);
  assert.equal((await put(g.id, p.id)).status, 200);
});

test("staff never act on a host they're on, invited to, or left in the last 30 days", async () => {
  const a = await join(), st = await staff("hosts");
  const other = await start(await join(), "Elsewhere");
  const h = await start(a);
  const acts = async () => [
    (await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).status,
    (await as(st)("DELETE", `/galaxy/hosts/${h.id}/verify`, R)).status,
    (await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status,
    (await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status,
    (await as(st)("PUT", `/galaxy/hosts/${h.id}/parent`, { parentId: other.id, ...R })).status,
    (await as(st)("PUT", `/galaxy/hosts/${other.id}/parent`, { parentId: h.id, ...R })).status, // the parent counts too
  ];
  const all = async (code: number) => assert.deepEqual(await acts(), Array(6).fill(code));
  // Invited by their phone, not yet accepted: the host alone controls that, so it blocks nothing.
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: st.p });
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).body.error, "notSuspended");
  // Accepted: theirs now, even before the adder confirms.
  await as(st)("POST", `/invites/${inv.body.id}/accept`);
  await all(403);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).body.error, "ownHost");
  assert.equal((await as(st)("GET", `/galaxy/hosts/${h.id}`)).status, 200); // viewing is fine
  assert.equal((await audits("hosts.verify", h.id)).length, 0);
  await as(a)("POST", `/hosts/${h.id}/team/${inv.body.id}/confirm`); // on the team
  await all(403);
  // Left 29 days ago: still refused. 31 days ago: allowed.
  await as(st)("POST", `/hosts/${h.id}/leave`);
  t.tick(29 * DAY);
  await all(403);
  t.tick(2 * DAY);
  const [ok] = await acts();
  assert.equal(ok, 200);
});

test("deleting an account removes its follows", async () => {
  const a = await join(), f = await join();
  const h = await start(a);
  await as(f)("POST", `/hosts/${h.id}/follow`);
  assert.ok((await as(f)("GET", "/me/deletion")).body.deleted.includes("Hosts you follow"));
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, f.me.id));
  assert.equal(await runDeletions(t.db, async () => {}, t.now()), 1);
  assert.equal((await t.db.select().from(follows).where(eq(follows.userId, f.me.id))).length, 0);
  assert.equal((await t.db.select().from(follows)).filter((x) => x.hostId === h.id).length, 0);
});

test("slugs of hosts started now are recorded", async () => {
  const h = await start(await join());
  const r = await t.call("GET", `/public/hosts/${h.slug}`);
  assert.equal(r.body.id, h.id);
});

test("an archived host is closed to a non-owner Admin on read and edit; the owner restores it", async () => {
  const a = await join(), b = await join();
  const h = await start(a);
  await addAdmin(a, h.id, b);
  const seen = async (u: Awaited<ReturnType<typeof join>>) => (await as(u)("GET", "/me")).body.teams.map((x: any) => x.status);
  assert.deepEqual([await seen(a), await seen(b)], [["live"], ["live"]]);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/pause`)).status, 200);
  assert.deepEqual([await seen(a), await seen(b)], [["paused"], ["paused"]]);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/archive`)).status, 200);
  assert.deepEqual([await seen(a), await seen(b)], [["archived"], []]); // the owner keeps it, to restore
  assert.equal((await as(b)("GET", `/hosts/${h.id}`)).status, 404);
  assert.equal((await as(b)("PATCH", `/hosts/${h.id}`, { about: "x" })).status, 404);
  // Staff suspending it doesn't open it to the team again, on reads or in the mode switcher.
  const st = await staff("hosts");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  assert.equal((await as(b)("GET", `/hosts/${h.id}`)).status, 404);
  assert.deepEqual((await as(b)("GET", "/me")).body.teams, []);
  assert.deepEqual(await seen(a), ["archived"]);
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).body.status, "archived");
  assert.equal((await as(a)("POST", `/hosts/${h.id}/restore`)).status, 200);
  assert.deepEqual([await seen(a), await seen(b)], [["live"], ["live"]]);
  assert.equal((await as(b)("PATCH", `/hosts/${h.id}`, { about: "x" })).status, 200);
});

test("the public read with an expired or garbage token is 401, never 500", async () => {
  const a = await join();
  const h = await start(a);
  // Expiry runs on the real clock, so forge a token the server signed for itself, already expired.
  const claims = JSON.parse(Buffer.from(a.access.split(".")[1]!, "base64url").toString());
  const expired = await sign({ ...claims, use: "access", iat: 1, exp: 2 }, "test-secret-that-is-at-least-32-characters", "HS256");
  assert.equal((await t.call("GET", `/public/hosts/${h.slug}`, undefined, expired)).status, 401);
  for (const bad of ["", "a.b.c", "Bearer", "x".repeat(500)]) assert.equal((await t.call("GET", `/public/hosts/${h.slug}`, undefined, bad)).status < 500, true, bad);
});

test("a link that differs by case or has a hyphen at either end is refused", async () => {
  const a = await join(), b = await join();
  const h = await start(a);
  await as(a)("PATCH", `/hosts/${h.id}`, { slug: "punchline-x" });
  for (const slug of ["Punchline-Y", "-punchline-y", "punchline-y-", "punchline--y"]) assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { slug })).status, 400, slug);
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { slug: "PUNCHLINE-X" })).status, 400);
});

test("a rename that only changes whitespace keeps the verification", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a, "Plain Name");
  await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id));
  const r = await as(a)("PATCH", `/hosts/${h.id}`, { name: "  Plain Name " });
  assert.equal(r.status, 200);
  assert.equal(r.body.verified, true);
  assert.notEqual((await row(h.id)).verifiedAt, null);
});

test("unfollowing an archived host still works", async () => {
  const a = await join(), f = await join();
  const h = await start(a);
  await as(f)("POST", `/hosts/${h.id}/follow`);
  await as(a)("POST", `/hosts/${h.id}/archive`);
  assert.equal((await as(f)("DELETE", `/hosts/${h.id}/follow`)).status, 204);
  assert.equal((await t.db.select().from(follows).where(eq(follows.userId, f.me.id))).length, 0);
});

test("staff with only People get 404 on every Galaxy host route", async () => {
  const a = await join(), people = await staff("people");
  const h = await start(a), o = await start(a, "Other");
  const id = `/galaxy/hosts/${h.id}`;
  const calls: [string, string, unknown?][] = [
    ["GET", "/galaxy/hosts?q=punchline"], ["GET", id], ["POST", `${id}/verify`, R], ["DELETE", `${id}/verify`, R],
    ["POST", `${id}/suspend`, R], ["POST", `${id}/lift`, R], ["PUT", `${id}/parent`, { parentId: o.id, ...R }],
  ];
  for (const [m, p, b] of calls) assert.equal((await as(people)(m, p, b)).status, 404, `${m} ${p}`);
  assert.equal((await row(h.id)).status, "live");
  assert.equal((await row(o.id)).parentId, null);
});

test("two parents set at once leave at most one link", async () => {
  const a = await join(), st = await staff("hosts");
  const x = await start(a, "Xray"), y = await start(a, "Yankee");
  const put = (id: string, parentId: string) => as(st)("PUT", `/galaxy/hosts/${id}/parent`, { parentId, ...R });
  const rs = await Promise.all([put(x.id, y.id), put(y.id, x.id)]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  const links = [(await row(x.id)).parentId, (await row(y.id)).parentId].filter(Boolean);
  assert.equal(links.length, 1);
});

test("a refused staff action writes no audit row", async () => {
  const a = await join(), st = await staff("hosts");
  const o = await join();
  const h = await start(a), other = await start(o, "Away");
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status, 409);
  assert.equal((await as(st)("DELETE", `/galaxy/hosts/${h.id}/verify`, R)).status, 409);
  await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id));
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, await vb(h.id))).status, 409);
  await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 409);
  assert.equal((await as(st)("PUT", `/galaxy/hosts/${h.id}/parent`, { parentId: h.id, ...R })).status, 400);
  for (const [action, n] of [["hosts.verify", 1], ["hosts.unverify", 0], ["hosts.suspend", 1], ["hosts.lift", 0], ["hosts.parent", 0]] as const)
    assert.equal((await audits(action, h.id)).length, n, action);
  // staff who sit on the host: refused, nothing written
  const inv = await as(o)("POST", `/hosts/${other.id}/team`, { to: st.p });
  await as(st)("POST", `/invites/${inv.body.id}/accept`);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${other.id}/suspend`, R)).status, 403);
  assert.equal((await as(st)("PUT", `/galaxy/hosts/${other.id}/parent`, { parentId: null, ...R })).status, 403);
  for (const action of ["hosts.suspend", "hosts.parent"]) assert.equal((await audits(action, other.id)).length, 0, action);
});

test("day-30 deletion drops the host's follower count", async () => {
  const a = await join(), f = await join();
  const h = await start(a);
  await as(f)("POST", `/hosts/${h.id}/follow`);
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).body.followers, 1);
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, f.me.id));
  await runDeletions(t.db, async () => {}, t.now());
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).body.followers, 0);
});

test("a host whose link is 'team' has a public page", async () => {
  const a = await join();
  const h = await start(a);
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { slug: "team" })).status, 200);
  assert.equal((await t.call("GET", "/public/hosts/team")).body.id, h.id);
  assert.equal((await as(a)("GET", "/public/hosts/team")).body.id, h.id);
  assert.equal((await as(a)("GET", `/hosts/${h.id}/team`)).status, 200); // the team route is untouched
});

test("a withdrawn or lapsed invite never blocks staff; one they accepted and left does not either", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a);
  const inv = await as(a)("POST", `/hosts/${h.id}/team`, { to: st.p });
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/team/${inv.body.id}`)).status, 204);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status, 200);
  // Lapses after 14 days, and the host's Admins never confirmed it.
  t.tick(DAY); // one invite a day to an address
  const inv2 = await as(a)("POST", `/hosts/${h.id}/team`, { to: st.p });
  t.tick(15 * DAY);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status, 200);
  // Accepted, then withdrawn before it started: it never was a seat.
  const inv3 = await as(a)("POST", `/hosts/${h.id}/team`, { to: st.p });
  await as(st)("POST", `/invites/${inv3.body.id}/accept`);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).body.error, "ownHost");
  await as(a)("DELETE", `/hosts/${h.id}/team/${inv3.body.id}`);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status, 200);
  // Accepted but never confirmed: it blocks while it waits, and stops when it lapses (they can't leave it).
  t.tick(DAY); // one invite a day to an address
  const inv4 = await as(a)("POST", `/hosts/${h.id}/team`, { to: st.p });
  await as(st)("POST", `/invites/${inv4.body.id}/accept`);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).body.error, "ownHost");
  t.tick(15 * DAY);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  void inv2;
});

test("an archived host that staff suspend stays ended: no deletion blocker, never a parent", async () => {
  const a = await join(), b = await join(), st = await staff("hosts");
  const h = await start(a), club = await start(b);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/archive`)).status, 200);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  const del = (await as(a)("GET", "/me/deletion")).body;
  assert.equal(JSON.stringify(del).includes(h.id), false); // the owner can still leave
  const r = await as(st)("PUT", `/galaxy/hosts/${club.id}/parent`, { parentId: h.id, ...R });
  assert.equal(r.status, 404);
  assert.equal(r.body.error, "notFound");
});

test("a person suspension racing a host suspension leaves the staff suspension alone", async () => {
  const a = await join(), st = await staff("hosts", "people");
  const h = await start(a);
  const [r1, r2] = await meet(
    h.id,
    () => as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, { reason: "fake events" }),
    () => as(st)("POST", `/galaxy/people/${a.me.id}/suspend`, { reason: "chargeback", until: null }),
  );
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.deepEqual(r2.body.hosts, []); // not held by the account: staff got there first
  const s = await row(h.id);
  assert.equal(s.suspendedWith, null);
  assert.equal(s.suspendReason, "fake events");
  assert.deepEqual((await audits("hosts.suspend", h.id)).length, 1);
  assert.equal((await as(st)("POST", `/galaxy/people/${a.me.id}/lift`, R)).status, 200);
  assert.equal((await row(h.id)).status, "suspended"); // the account coming back doesn't lift it
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status, 200);
});

test("a PATCH racing a staff suspension is refused, and changes nothing", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a);
  const [r1, r2] = await meet(
    h.id,
    () => as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R),
    () => as(a)("PATCH", `/hosts/${h.id}`, { about: "edited after suspension", visibility: "private" }),
  );
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 409);
  assert.equal(r2.body.error, "hostClosed");
  const s = await row(h.id);
  assert.equal(s.about, null);
  assert.equal(s.visibility, "public");
});

test("a PATCH from someone removed from the team is refused", async () => {
  const a = await join(), b = await join();
  const h = await start(a);
  const seat = await addAdmin(a, h.id, b);
  const [r1, r2] = await meet(
    h.id,
    () => as(a)("DELETE", `/hosts/${h.id}/team/${seat}`), // not blocked by the row lock, so this only shows the seat check
    () => as(b)("PATCH", `/hosts/${h.id}`, { about: "still here?" }),
  );
  assert.equal(r1.status, 204);
  assert.equal(r2.status, 404);
  assert.equal((await row(h.id)).about, null);
});

test("verifying needs the name staff saw", async () => {
  const a = await join(), st = await staff("hosts");
  const h = await start(a, "Hyderabad Comedy Club");
  const seen = (await as(st)("GET", `/galaxy/hosts/${h.id}`)).body.name;
  await as(a)("PATCH", `/hosts/${h.id}`, { name: "HDFC Bank Events" });
  const r = await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, { ...R, name: seen });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "changed");
  assert.equal((await row(h.id)).verifiedAt, null);
  assert.equal((await audits("hosts.verify", h.id)).length, 0);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, R)).status, 400); // no name at all
  // A rename that lands while the verify waits for the row.
  const [r1, r2] = await meet(
    h.id,
    () => as(a)("PATCH", `/hosts/${h.id}`, { name: "Third Name" }),
    () => as(st)("POST", `/galaxy/hosts/${h.id}/verify`, { ...R, name: "HDFC Bank Events" }),
  );
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 409);
  assert.equal((await row(h.id)).verifiedAt, null);
  const ok = await as(st)("POST", `/galaxy/hosts/${h.id}/verify`, { ...R, name: "Third Name" });
  assert.equal(ok.status, 200);
  assert.deepEqual((await audits("hosts.verify", h.id))[0]!.data, { name: "Third Name" });
});

test("the platform owner acts on their own host", async () => {
  const boss = await join();
  await makeOwner(boss);
  const h = await start(boss, "Owner's Own");
  assert.equal((await as(boss)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  assert.equal((await as(boss)("POST", `/galaxy/hosts/${h.id}/lift`, R)).status, 200);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, boss.me.id));
});

test("staff on a parent's team can't detach or move its club", async () => {
  const st = await staff("hosts"), st2 = await staff("hosts"), a = await join();
  const p = await start(st, "Staff Parent"), c = await start(a, "Club"), q = await start(a, "Other Parent");
  assert.equal((await as(st2)("PUT", `/galaxy/hosts/${c.id}/parent`, { parentId: p.id, ...R })).status, 200);
  for (const parentId of [null, q.id]) {
    const r = await as(st)("PUT", `/galaxy/hosts/${c.id}/parent`, { parentId, ...R });
    assert.equal(r.status, 403);
    assert.equal(r.body.error, "ownHost");
  }
  assert.equal((await row(c.id)).parentId, p.id);
});

test("galaxy teams lists a host's starter as an owner Admin; hosts staff only; junk page is page 1", async () => {
  const a = await join(), st = await staff("hosts"), plain = await staff("people");
  const h = await start(a, "Teams Listing Collective");
  assert.equal((await as(plain)("GET", "/galaxy/teams")).status, 404);
  const r = await as(st)("GET", "/galaxy/teams");
  assert.equal(r.status, 200);
  assert.equal(r.body.page, 1);
  assert.equal(r.body.pageSize, 50);
  const seat = r.body.seats.find((s: any) => s.hostId === h.id);
  assert.equal(seat.userId, a.me.id);
  assert.equal(seat.role, "admin");
  assert.equal(seat.owner, true);
  assert.equal(seat.host, "Teams Listing Collective");
  assert.ok(r.body.total >= 1);
  assert.equal((await as(st)("GET", "/galaxy/teams?page=junk")).body.page, 1);
});

// ---------- What stands in the way of a pause or archive (B2) ----------

const inH = (ms: number) => new Date(t.now() + ms);
// A published event with a free ticket type, `from` and `to` from now.
const anEvent = async (hostId: string, by: P, from: number, to: number, title = "Open mic") => {
  const [e] = await t.db.insert(events).values({ hostId, slug: `e-${randomUUID()}`, title, status: "published", startsAt: inH(from), endsAt: inH(to), publishedAt: inH(-DAY), createdBy: by.me.id }).returning();
  const [tt] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General" }).returning();
  return { id: e!.id, tt: tt!.id };
};
const aBooking = (e: { id: string; tt: string }, who: P, quantity = 1, status: "confirmed" | "cancelled" = "confirmed") =>
  t.db.insert(bookings).values({ userId: who.me.id, eventId: e.id, ticketTypeId: e.tt, quantity, status, qr: randomUUID(), code: randomUUID() });
// A Venue's station, and a claim on it `from` and `to` from now.
const aStation = async (hostId: string, name = "Gaming PC") => {
  await t.db.insert(venues).values({ hostId, address: "1 Road", area: "Madhapur", lat: 17.44, lng: 78.39, deskPhone: "+919999999999", week: Array(7).fill([9, 23]) }).onConflictDoNothing();
  return (await t.db.insert(stations).values({ hostId, name, unit: "PC", tile: "gaming", count: 10, whole: false, step: 60, pricePaise: 10_000 }).returning())[0]!.id;
};
const aClaim = (stationId: string, from: number, to: number, status: "held" | "paid" | "checked_in" | "refunded", count = 1, kind: "booking" | "walkin" = "booking") =>
  t.db.insert(stationClaims).values({ stationId, kind, status, count, startsAt: inH(from), endsAt: inH(to), holdEndsAt: status === "held" ? inH(10 * 60_000) : null });
const aRefund = async (hostId: string, e: { id: string; tt: string }, who: P, status: "requested" | "sent" | "failed" | "processed") => {
  const [p] = await t.db.insert(payments).values({
    kind: "ticket", userId: who.me.id, hostId, eventId: e.id, ticketTypeId: e.tt, quantity: 1, unitPricePaise: 10_000, plan: "5+0", buyerFeeBps: 500, buyerFeePaise: 500,
    commissionBps: 0, commissionPaise: 0, feeIncluded: false, amountPaise: 10_500, razorpayOrderId: `order_${randomUUID()}`, status: "refundPending", createdAt: inH(0), updatedAt: inH(0),
  }).returning();
  await t.db.insert(refunds).values({ paymentId: p!.id, razorpayPaymentId: `pay_${randomUUID()}`, amountPaise: 10_500, reason: "r", kind: "staff", status, createdAt: inH(0), updatedAt: inH(0) });
};
const aPayout = (hostId: string, by: P, amountPaise: number, status: "requested" | "paid" | "cancelled" = "requested") =>
  t.db.insert(payouts).values({ hostId, amountPaise, status, utr: status === "paid" ? `UTR${randomUUID().slice(0, 10).toUpperCase()}` : null, by: by.me.id, at: inH(0), createdAt: inH(0) });

test("pause and archive wait for each thing in the way, alone; resume never does", async () => {
  const a = await join(), buyer = await join();
  const busy = async (hostId: string) => {
    for (const action of ["pause", "archive"]) {
      const r = await as(a)("POST", `/hosts/${hostId}/${action}`);
      assert.equal(r.status, 409, action);
      assert.equal(r.body.error, "busy");
      assert.equal(r.body.busy, true);
    }
    assert.equal((await row(hostId)).status, "live");
  };
  // An event with a booking, until it ends.
  const h1 = await start(a, "Event Host");
  const e = await anEvent(h1.id, a, HOUR, 3 * HOUR);
  await aBooking(e, buyer, 2);
  await busy(h1.id);
  t.tick(3 * HOUR + 1000);
  assert.equal((await as(a)("POST", `/hosts/${h1.id}/pause`)).body.status, "paused");
  assert.equal((await as(a)("POST", `/hosts/${h1.id}/resume`)).body.status, "live");
  // A venue's paid slot booking ahead; then it's checked in and still on; holds, walk-ins and refunded ones never count.
  const h2 = await start(a, "Venue Host");
  const st = await aStation(h2.id);
  await aClaim(st, HOUR, 2 * HOUR, "paid");
  await busy(h2.id);
  await t.db.update(stationClaims).set({ status: "checked_in" }).where(eq(stationClaims.stationId, st));
  t.tick(HOUR + 1000);
  await busy(h2.id);
  t.tick(HOUR);
  await aClaim(st, HOUR, 2 * HOUR, "held");
  await aClaim(st, HOUR, 2 * HOUR, "refunded");
  await aClaim(st, -HOUR, 2 * HOUR, "checked_in", 1, "walkin");
  assert.equal((await as(a)("POST", `/hosts/${h2.id}/pause`)).status, 200);
  // A refund not yet processed.
  const h3 = await start(a, "Refund Host");
  const e3 = await anEvent(h3.id, a, -2 * DAY, -DAY);
  await aRefund(h3.id, e3, buyer, "failed");
  await busy(h3.id);
  await t.db.update(refunds).set({ status: "processed" }).where(inArray(refunds.paymentId, t.db.select({ id: payments.id }).from(payments).where(eq(payments.hostId, h3.id))));
  assert.equal((await as(a)("POST", `/hosts/${h3.id}/archive`)).status, 200);
  // A payout asked for.
  const h4 = await start(a, "Payout Host");
  await aPayout(h4.id, a, 5000);
  await busy(h4.id);
  await t.db.update(payouts).set({ status: "cancelled" }).where(eq(payouts.hostId, h4.id));
  assert.equal((await as(a)("POST", `/hosts/${h4.id}/pause`)).status, 200);
  // Nothing at all, or only a cancelled booking.
  const h5 = await start(a, "Quiet Host");
  await aBooking(await anEvent(h5.id, a, HOUR, 2 * HOUR), buyer, 1, "cancelled");
  assert.equal((await as(a)("POST", `/hosts/${h5.id}/archive`)).status, 200);
});

test("what's in the way: the three soonest of both kinds, the rest counted, the last end, refunds and payouts", async () => {
  const a = await join(), b = await join(), c = await join();
  const h = await start(a, "Busy Host");
  const late = await anEvent(h.id, a, 2 * DAY, 2 * DAY + 3 * HOUR, "Late show");
  await aBooking(late, b, 2);
  await aBooking(late, c, 1);
  const soon = await anEvent(h.id, a, 5 * HOUR, 6 * HOUR, "Early show");
  await aBooking(soon, b, 1);
  await aBooking(await anEvent(h.id, a, HOUR, 2 * HOUR, "Nobody came"), b, 1, "cancelled");
  const st = await aStation(h.id, "PS5");
  await aClaim(st, HOUR, 2 * HOUR, "paid", 2);
  await aClaim(st, 3 * DAY, 3 * DAY + HOUR, "paid", 1);
  await aRefund(h.id, late, b, "requested");
  await aRefund(h.id, late, c, "sent");
  await aRefund(h.id, late, c, "processed");
  await aPayout(h.id, a, 30_000);
  await aPayout(h.id, a, 50_000);
  await aPayout(h.id, a, 70_000, "paid");
  const [slot] = await t.db.select().from(stationClaims).where(eq(stationClaims.stationId, st)).orderBy(stationClaims.startsAt);
  const want = {
    busy: true,
    bookings: [
      { kind: "slot", id: slot!.id, name: "PS5", startsAt: inH(HOUR).toISOString(), endsAt: inH(2 * HOUR).toISOString(), booked: 2 },
      { kind: "event", id: soon.id, name: "Early show", startsAt: inH(5 * HOUR).toISOString(), endsAt: inH(6 * HOUR).toISOString(), booked: 1 },
      { kind: "event", id: late.id, name: "Late show", startsAt: inH(2 * DAY).toISOString(), endsAt: inH(2 * DAY + 3 * HOUR).toISOString(), booked: 3 },
    ],
    more: 1,
    lastEndsAt: inH(3 * DAY + HOUR).toISOString(),
    refunds: 2,
    payout: { amountPaise: 80_000, count: 2 },
  };
  const g = await as(a)("GET", `/hosts/${h.id}/closing`);
  assert.equal(g.status, 200);
  assert.deepEqual(g.body, want);
  const p = await as(a)("POST", `/hosts/${h.id}/pause`);
  const { error, message, ...rest } = p.body;
  assert.equal(error, "busy");
  assert.ok(message);
  assert.deepEqual(rest, want);
});

test("GET /closing is the owner's alone", async () => {
  const a = await join(), b = await join(), out = await join();
  const h = await start(a);
  await addAdmin(a, h.id, b);
  const g = await as(a)("GET", `/hosts/${h.id}/closing`);
  assert.equal(g.status, 200);
  assert.deepEqual(g.body, { busy: false, bookings: [], more: 0, lastEndsAt: null, refunds: 0, payout: null });
  assert.equal((await as(b)("GET", `/hosts/${h.id}/closing`)).status, 404); // an Admin, not the owner
  assert.equal((await as(out)("GET", `/hosts/${h.id}/closing`)).status, 404);
  assert.equal((await as(a)("GET", `/hosts/not-a-uuid/closing`)).status, 404);
});

test("a booking mid-flight when the owner pauses is waited for and counted", async () => {
  const a = await join(), buyer = await join();
  const h = await start(a);
  const e = await anEvent(h.id, a, DAY, DAY + HOUR);
  let paused: Promise<any>;
  await t.db.transaction(async (tx) => {
    const ok = await seatCheck(tx, { userId: buyer.me.id, eventId: e.id, ticketTypeId: e.tt, quantity: 1, paid: false }, t.now());
    assert.ok(!("error" in ok));
    await tx.insert(bookings).values({ userId: buyer.me.id, eventId: e.id, ticketTypeId: e.tt, quantity: 1, qr: randomUUID(), code: randomUUID() });
    paused = as(a)("POST", `/hosts/${h.id}/pause`);
    await sleep(400); // the pause is waiting on the host's row
  });
  const r = await paused!;
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "busy");
  assert.equal((await row(h.id)).status, "live");
});

test("a booking arriving while the host is being paused is refused", async () => {
  const a = await join(), buyer = await join();
  const h = await start(a);
  const e = await anEvent(h.id, a, DAY, DAY + HOUR);
  let booked: Promise<any>;
  await lock.begin(async (sql: any) => {
    await sql`select 1 from hosts where id = ${h.id} for update`;
    await sql`update hosts set status = 'paused' where id = ${h.id}`;
    booked = as(buyer)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tt, quantity: 1 });
    await sleep(400); // the booking is waiting on the host's row
  });
  const r = await booked!;
  assert.equal(r.status, 404);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.eventId, e.id))).length, 0);
});

// ---------- Logo and banner (HQ-look B1) ----------

const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#1D372A" } }).png().toBuffer();
const put = async (u: P, hostId: string, what: "logo" | "banner", bytes: Uint8Array) => {
  const form = new FormData();
  form.set("image", new File([bytes as BlobPart], "i.png", { type: "image/png" }));
  const res = await t.app.request(`/hosts/${hostId}/${what}`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  return { status: res.status, body: (await res.json()) as any };
};
const stored = (link: string) => t.media.files.keys().includes(link.slice("https://api.test/media/".length));

test("logo: square saves and shows on the host page; another shape or not an image is refused", async () => {
  const a = await join();
  const h = await start(a);
  const r = await put(a, h.id, "logo", await png(600, 600));
  assert.equal(r.status, 200);
  assert.match(r.body.logo, new RegExp(`^https://api\\.test/media/hosts/${h.id}/[\\w-]{22}\\.webp$`));
  assert.ok(stored(r.body.logo));
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).body.logo, r.body.logo);
  const wide = await put(a, h.id, "logo", await png(1200, 900));
  assert.deepEqual([wide.status, wide.body.error], [400, "wrongShape"]);
  const junk = await put(a, h.id, "logo", new TextEncoder().encode("not a picture"));
  assert.deepEqual([junk.status, junk.body.error], [400, "notImage"]);
  assert.equal((await row(h.id)).logo, r.body.logo);
});

test("banner: 4:3 saves; another shape or too small is refused; over 5 MB is too big", async () => {
  const a = await join();
  const h = await start(a);
  const r = await put(a, h.id, "banner", await png(1200, 900));
  assert.equal(r.status, 200);
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).body.banner, r.body.banner);
  const sq = await put(a, h.id, "banner", await png(900, 900));
  assert.deepEqual([sq.status, sq.body.error], [400, "wrongShape"]);
  const small = await put(a, h.id, "banner", await png(400, 300));
  assert.deepEqual([small.status, small.body.error], [400, "tooSmall"]);
  const big = await put(a, h.id, "banner", new Uint8Array(5 * 1024 * 1024 + 1));
  assert.deepEqual([big.status, big.body.error], [413, "tooBig"]);
  assert.equal((await row(h.id)).banner, r.body.banner);
});

test("logo and banner: only an Admin of a host that can change", async () => {
  const a = await join(), crew = await join(), out = await join(), other = await join(), st = await staff("hosts");
  const h = await start(a);
  await start(other, "Other Collective"); // an Admin, of another host
  const at = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId: h.id, role: "crew", contact: `+91${crew.p}`, userId: crew.me.id, addedBy: a.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  const sq = await png(600, 600);
  for (const u of [crew, out, other]) {
    assert.equal((await put(u, h.id, "logo", sq)).status, 404);
    assert.equal((await as(u)("DELETE", `/hosts/${h.id}/banner`)).status, 404);
  }
  assert.equal((await put(a, "not-a-host", "logo", sq)).status, 404);
  assert.equal((await as(st)("POST", `/galaxy/hosts/${h.id}/suspend`, R)).status, 200);
  const r = await put(a, h.id, "logo", sq);
  assert.deepEqual([r.status, r.body.error], [409, "hostClosed"]);
  assert.equal((await as(a)("DELETE", `/hosts/${h.id}/logo`)).body.error, "hostClosed");
  const g = await start(a, "Archived Collective");
  await as(a)("POST", `/hosts/${g.id}/archive`);
  assert.equal((await put(a, g.id, "banner", await png(1200, 900))).body.error, "hostClosed");
  assert.equal(t.media.files.keys().filter((k) => k.startsWith(`hosts/${h.id}/`) || k.startsWith(`hosts/${g.id}/`)).length, 0); // nothing left behind
});

test("logo and banner: replacing deletes the old file; DELETE clears it, and again is fine", async () => {
  const a = await join();
  const h = await start(a);
  const one = (await put(a, h.id, "banner", await png(1200, 900))).body.banner;
  const two = (await put(a, h.id, "banner", await png(1600, 1200))).body.banner;
  assert.ok(!stored(one) && stored(two));
  const logo = (await put(a, h.id, "logo", await png(300, 300))).body.logo;
  assert.deepEqual((await as(a)("DELETE", `/hosts/${h.id}/banner`)).body, { banner: null });
  assert.ok(!stored(two));
  assert.equal((await row(h.id)).banner, null);
  assert.equal((await row(h.id)).logo, logo); // the other one stays
  const again = await as(a)("DELETE", `/hosts/${h.id}/banner`);
  assert.deepEqual([again.status, again.body], [200, { banner: null }]);
  assert.deepEqual((await as(a)("DELETE", `/hosts/${h.id}/logo`)).body, { logo: null });
  assert.ok(!stored(logo));
});

test("Galaxy hosts pages: true totals past the old caps, no overlap, the list and a search; without page the same arrays", async () => {
  const a = await join(), st = await staff("hosts"), people = await staff("people");
  const createdAt = new Date(t.now() + DAY); // the newest, all at one moment: the id breaks the tie
  await t.db.insert(hosts).values(Array.from({ length: 120 }, (_, i) => ({ name: `Bulk Hall ${i % 7}`, slug: `bulk-hall-${i}`, kind: "venue", city: "Hyderabad", ownerId: a.me.id, createdBy: a.me.id, createdAt })));
  const read = async (qs: string) => (await as(st)("GET", `/galaxy/hosts${qs}`)).body;
  const all = (await t.db.select({ id: hosts.id }).from(hosts)).length;
  for (const [qs, total, cap] of [["?", all, 50], ["?q=bulk%20hall&", 120, 20]] as const) {
    const seen: { id: string; name: string }[] = [];
    for (let page = 1; page <= Math.ceil(total / 50); page++) {
      const r = await read(`${qs}page=${page}`);
      assert.deepEqual([r.total, r.page, r.pageSize], [total, page, 50]);
      seen.push(...r.hosts);
    }
    assert.deepEqual([seen.length, new Set(seen.map((h) => h.id)).size], [total, total]);
    if (cap === 20) assert.deepEqual(seen.map((h) => h.name), seen.map((h) => h.name).sort()); // a search is A to Z
    assert.deepEqual(await read(qs.slice(0, -1)), seen.slice(0, cap));
  }
  assert.equal((await as(st)("GET", "/galaxy/hosts?q=b&page=1")).status, 400);
  assert.equal((await as(people)("GET", "/galaxy/hosts?page=1")).status, 404);
});
