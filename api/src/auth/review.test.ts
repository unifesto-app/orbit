import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { ROLE_PAGES } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { activity, activityDays, hosts, legalAcceptances, staffGrants, stations, teamRoles, users, venues } from "../db/schema.ts";
import { activeCounts, sweepActivity } from "../analytics.ts";
import { reviewFrom, reviewPhone } from "./review.ts";
import { resetReview, seedReview } from "./review-seed.ts";
import { runDeletions } from "./deletion.ts";
import { startSession } from "./sessions.ts";

// App Store and Play reviewers' sign-in (auth/review.ts, PM X20).

const CODE = "481203";
const [ORBIT, LAUNCH, STATION, HQ] = ["orbit-review@example.com", "launch-review@example.com", "station-review@example.com", "hq-review@example.com"];
const review = reviewFrom(CODE, ` ${ORBIT}, ${LAUNCH.toUpperCase()},${STATION}, ${HQ}`)!;
const device = { name: "iPhone", client: "app" as const };

// Everything logged while `f` runs, to check no code or review email is ever in it.
const logged: string[] = [];
const keep = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
const orig = { log: console.log, error: console.error, warn: console.warn };
before(() => Object.assign(console, { log: keep, error: keep, warn: keep }));
after(() => {
  Object.assign(console, orig);
  for (const line of logged) for (const secret of [CODE, ORBIT, LAUNCH, STATION, HQ]) assert.ok(!line.includes(secret), `logged: ${line}`);
});

let t: Awaited<ReturnType<typeof testApp>>;
// Closed to everyone (OPEN_TO set, nobody on it): the review emails still get in.
before(async () => {
  t = await testApp({ codes: { openTo: new Set(), dailyCap: Infinity }, review });
  await seedReview(t.db, review, t.now());
});
after(() => t?.close());

const send = (to: string) => {
  t.tick(30_000);
  return t.call("POST", "/auth/code", { to });
};
const verify = (to: string, code: string) => t.call("POST", "/auth/code/verify", { to, code, device });
const signIn = async (to: string) => {
  const s = await send(to);
  assert.deepEqual(s.body, { retryIn: 30 }); // the same answer as any send, with no code in it
  const v = await verify(to, CODE);
  assert.equal(v.body.step, "signedIn", JSON.stringify(v.body)); // no phone step, no About you
  return v.body;
};

test("reviewFrom: off unless both are set, and refuses a weak code or a bad list", () => {
  assert.equal(reviewFrom(undefined, undefined), null);
  assert.equal(reviewFrom(" ", ""), null);
  assert.throws(() => reviewFrom(CODE, undefined));
  assert.throws(() => reviewFrom(undefined, ORBIT));
  for (const weak of ["111111", "121212", "12345", "1234567", "abcdef"]) assert.throws(() => reviewFrom(weak, ORBIT), weak);
  assert.throws(() => reviewFrom(CODE, "not-an-email"));
  assert.throws(() => reviewFrom(CODE, "a@x.in, b@x.in, A@x.in"), /twice/); // one email can't be two apps' reviewer
  assert.throws(() => reviewFrom(CODE, "a@x.in,b@x.in,c@x.in,d@x.in,e@x.in"), /Orbit's, Event Partner's, Play Partner's, HQ's/);
  assert.deepEqual(review.accounts.map((a) => [a.app, a.email]), [["orbit", ORBIT], ["launch", LAUNCH], ["station", STATION], ["hq", HQ]]);
});

test("each review account signs straight in with the fixed code, and nothing is sent", async () => {
  const o = await signIn(ORBIT);
  assert.equal(o.me.email, ORBIT);
  assert.deepEqual(o.me.teams, []);

  const l = await signIn(LAUNCH);
  assert.equal(l.me.teams.length, 1);
  assert.equal(l.me.teams[0].admin, true); // what Event Partner looks for

  const s = await signIn(STATION);
  assert.equal(s.me.teams.length, 1);
  assert.equal(s.me.teams[0].kind, "venue"); // what Play Partner looks for
  assert.ok(s.me.teams[0].admin);
  const st = await t.call("GET", `/venues/${s.me.teams[0].hostId}`, undefined, s.access);
  assert.equal(st.status, 200, JSON.stringify(st.body));
  assert.equal(st.body.stations.length, 1);

  assert.equal(t.sent.length, 0);
});

test("HQ's review account: its own phone and name, the terms, no host, and staff only as a demo", async () => {
  const h = await signIn(HQ);
  assert.equal(h.me.phone, "+910000000004");
  assert.equal(reviewPhone("hq"), "+910000000004");
  assert.equal(h.me.name, "App Review HQ");
  assert.equal(h.me.dob, "1990-01-01");
  assert.deepEqual(h.me.teams, []);
  assert.deepEqual(h.me.staff, { owner: false, pages: [...ROLE_PAGES], features: ["people", "hosts", "queues", "money", "platform", "staff"], confirmed: true, demo: true });
  const [u] = await t.db.select().from(users).where(eq(users.id, h.me.id));
  assert.equal(u!.review, "hq");
  assert.equal(u!.platformOwner, false);
  assert.equal((await t.call("GET", "/galaxy/activity", undefined, h.access)).status, 403); // the owner's page: no sample, so "demo"
  assert.equal((await t.db.select().from(legalAcceptances).where(eq(legalAcceptances.userId, h.me.id))).filter((l) => l.document === "terms").length, 1);
  assert.deepEqual(await t.db.select().from(hosts).where(eq(hosts.ownerId, h.me.id)), []);
  assert.deepEqual(await t.db.select().from(staffGrants).where(eq(staffGrants.userId, h.me.id)), []);
  // Orbit's reviewer is no demo staff.
  assert.equal((await signIn(ORBIT)).me.staff, null);
});

test("the demo host and venue are private: no public page, no public slots", async () => {
  const rows = await t.db.select().from(hosts);
  assert.equal(rows.length, 7); // Event Partner's, Play Partner's, the demo room's (review-room.ts) and the four of review-events.ts
  for (const h of rows) {
    assert.equal(h.visibility, "private");
    assert.equal((await t.call("GET", `/public/hosts/${h.slug}`)).status, 404);
  }
  for (const venue of rows.filter((h) => h.kind === "venue")) assert.equal((await t.call("GET", `/public/venues/${venue.id}/slots`)).status, 404);
});

test("a reviewer can't make a host public, and a host they start is private", async () => {
  const l = await signIn(LAUNCH);
  const id = l.me.teams[0].hostId;
  const r = await t.call("PATCH", `/hosts/${id}`, { visibility: "public" }, l.access);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "reviewPrivate");
  assert.equal((await t.call("PATCH", `/hosts/${id}`, { about: "Still a demo" }, l.access)).status, 200);
  const made = await t.call("POST", "/hosts", { name: "Reviewer's club", kind: "college-club", city: "Hyderabad" }, l.access);
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const [h] = await t.db.select().from(hosts).where(eq(hosts.name, "Reviewer's club"));
  assert.equal(h!.visibility, "private");
});

test("seeding again changes nothing", async () => {
  const before = { users: (await t.db.select().from(users)).length, hosts: (await t.db.select().from(hosts)).length };
  await seedReview(t.db, review, t.now());
  await seedReview(t.db, review, t.now());
  assert.equal((await t.db.select().from(users)).length, before.users);
  assert.equal((await t.db.select().from(hosts)).length, before.hosts);
  assert.equal((await t.db.select().from(venues)).length, 2); // Play Partner's, and Demo Turf
  assert.equal((await t.db.select().from(stations)).length, 3);
  assert.equal((await signIn(ORBIT)).me.email, ORBIT);
});

test("a wrong code counts toward the limits, as any other", async () => {
  await send(ORBIT);
  for (let i = 0; i < 5; i++) assert.equal((await verify(ORBIT, "000000")).body.error, "wrongCode");
  assert.equal((await verify(ORBIT, CODE)).body.error, "tooMany");
  t.tick(15 * 60_000);
  await signIn(ORBIT);
});

test("the fixed code is used up once, like any code", async () => {
  await send(ORBIT);
  assert.equal((await verify(ORBIT, CODE)).body.step, "signedIn");
  assert.equal((await verify(ORBIT, CODE)).body.error, "codeExpired");
});

test("a review account's ways in and the account itself can't be changed", async () => {
  for (const email of [ORBIT, HQ]) {
    const o = await signIn(email);
    const as = (m: string, path: string, body?: unknown) => t.call(m, path, body, o.access);
    for (const [m, path, body] of [
      ["PUT", "/me/phone", { phone: "9876543210", code: "123456" }],
      ["PUT", "/me/email", { email: "mine@example.com", code: "123456" }],
      ["DELETE", "/me/email"],
      ["POST", "/me/passkeys/options"],
      ["POST", "/me/google", {}],
      ["POST", "/me/apple", {}],
      ["POST", "/me/ways", { token: "x" }],
      ["POST", "/me/passkeys", {}],
      ["DELETE", "/me/google"],
    ] as [string, string, unknown?][]) {
      const r = await as(m, path, body);
      assert.equal(r.body?.error, "reviewAccount", `${email} ${m} ${path}: ${JSON.stringify(r.body)}`);
    }
  }
});

test("Delete account asks as for anyone, but never runs, and the next start drops it", async () => {
  for (const email of [ORBIT, HQ]) {
    const o = await signIn(email);
    assert.equal((await t.call("POST", "/me/deletion", {}, o.access)).status, 200);
    assert.ok((await t.db.select().from(users).where(eq(users.email, email)))[0]!.deletionDueAt);
    t.tick(31 * 86_400_000);
    await runDeletions(t.db, t.notify, t.now());
    const [u] = await t.db.select().from(users).where(eq(users.email, email));
    assert.equal(u!.deletedAt, null);
    assert.equal(u!.name, (await signIn(email)).me.name); // not scrubbed
    await seedReview(t.db, review, t.now());
    assert.equal((await t.db.select().from(users).where(eq(users.email, email)))[0]!.deletionDueAt, null);
    await signIn(email);
  }
});

test("every start signs the review accounts out, so a new code shuts out the old one", async () => {
  const o = await signIn(ORBIT);
  assert.equal((await t.call("GET", "/me", undefined, o.access)).status, 200);
  await resetReview(t.db, t.now());
  assert.equal((await t.call("GET", "/me", undefined, o.access)).status, 401);
});

test("a review account can't join a real host's team", async () => {
  const o = await signIn(ORBIT);
  const at = new Date(t.now());
  const [real] = await t.db.insert(users).values({ name: "Host", phone: "+919822222222", phoneVerifiedAt: at, dob: "1990-01-01" }).returning();
  const [h] = await t.db.insert(hosts).values({ name: "Real host", slug: "real-host-x1", kind: "other", city: "Hyderabad", ownerId: real!.id, createdBy: real!.id }).returning();
  const [seat] = await t.db.insert(teamRoles).values({ hostId: h!.id, role: "admin", contact: ORBIT, addedBy: real!.id, addedAt: at }).returning();
  const r = await t.call("POST", `/invites/${seat!.id}/accept`, {}, o.access);
  assert.equal(r.body.error, "reviewAccount");
});

test("a real Admin on a reviewer's host can't make it public either", async () => {
  const l = await signIn(LAUNCH);
  const id = l.me.teams[0].hostId;
  const at = new Date(t.now());
  const [real] = await t.db.insert(users).values({ name: "Real", phone: "+919811111111", phoneVerifiedAt: at, dob: "1990-01-01" }).returning();
  await t.db.insert(teamRoles).values({ hostId: id, role: "admin", contact: real!.phone!, userId: real!.id, addedBy: l.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  // Signed in as them (this app's gate is closed to real numbers).
  const s = await startSession(t.db, t.secret, real!.id, { ...device, id: "d1" } as any, t.now(), "phone", null);
  const r = await t.call("PATCH", `/hosts/${id}`, { visibility: "public" }, s.access);
  assert.equal(r.body.error, "reviewPrivate");
});

test("reordering the emails moves each account to its new email", async () => {
  const swapped = reviewFrom(CODE, `${LAUNCH},${ORBIT}`)!;
  await seedReview(t.db, swapped, t.now());
  const byApp = Object.fromEntries((await t.db.select().from(users)).filter((u) => u.review && u.email).map((u) => [u.review, u.email])); // the demo guests have none
  assert.deepEqual(byApp, { orbit: LAUNCH, launch: ORBIT, station: STATION, hq: HQ });
  await seedReview(t.db, review, t.now());
});

test("an archived demo host is replaced at the next seed", async () => {
  const l = await signIn(LAUNCH);
  await t.db.update(hosts).set({ status: "archived" }).where(eq(hosts.ownerId, l.me.id));
  await seedReview(t.db, review, t.now());
  const live = (await t.db.select().from(hosts).where(eq(hosts.ownerId, l.me.id))).filter((h) => h.status === "live");
  assert.equal(live.length, 1);
  assert.equal(live[0]!.visibility, "private");
});

test("Event Partner's reviewer signs the host agreement with the fixed code, and nothing is sent", async () => {
  // Staff with Hosts publish it (signed in as them: this app's gate is closed to real numbers).
  const at = new Date(t.now());
  const [staff] = await t.db.insert(users).values({ name: "Staff", phone: "+919833333333", phoneVerifiedAt: at, dob: "1990-01-01" }).returning();
  await t.db.insert(staffGrants).values({ userId: staff!.id, roleId: t.roles.hosts, addedBy: staff!.id, addedAt: new Date(t.now() - 2 * 86_400_000), startsAt: new Date(t.now() - 86_400_000) });
  const s = await startSession(t.db, t.secret, staff!.id, { ...device, id: "d9" } as any, t.now(), "phone", null);
  assert.equal((await t.call("POST", "/galaxy/documents", { slug: "host-agreement", audience: "host", title: "Host agreement", body: "{{host}} agrees." }, s.access)).status, 201);
  assert.equal((await t.call("POST", "/galaxy/documents/host-agreement/publish", { resign: false }, s.access)).status, 200);

  const l = await signIn(LAUNCH);
  const id = l.me.teams[0].hostId;
  const paper = (await t.call("GET", `/hosts/${id}/agreement`, undefined, l.access)).body.paper;
  const sent = t.sent.length;
  t.tick(30_000);
  assert.equal((await t.call("POST", `/me/papers/${paper.id}/code`, undefined, l.access)).status, 200);
  assert.equal(t.sent.length, sent);
  const r = await t.call("POST", `/me/papers/${paper.id}`, { name: "App Review Events", code: CODE }, l.access);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await t.call("GET", `/hosts/${id}/agreement`, undefined, l.access)).body.current, true);
});

// Runs after the test above, so a host agreement is published.
test("a real owner's paper never takes the fixed code: a real one goes, and the fixed one is refused", async () => {
  const at = new Date(t.now());
  const [real] = await t.db.insert(users).values({ name: "Real Owner", phone: "+919844444444", phoneVerifiedAt: at, dob: "1990-01-01" }).returning();
  const s = await startSession(t.db, t.secret, real!.id, { ...device, id: "d10" } as any, t.now(), "phone", null);
  const host = (await t.call("POST", "/hosts", { name: "Real Jam", kind: "comedy-group", city: "Hyderabad" }, s.access)).body as { id: string };
  const paper = (await t.call("GET", `/hosts/${host.id}/agreement`, undefined, s.access)).body.paper;
  const sent = t.sent.length;
  t.tick(30_000);
  assert.equal((await t.call("POST", `/me/papers/${paper.id}/code`, undefined, s.access)).status, 200);
  assert.equal(t.sent.length, sent + 1);
  assert.notEqual(t.sent.at(-1)!.code, CODE); // a fresh code; one in a million it's the same six digits
  const r = await t.call("POST", `/me/papers/${paper.id}`, { name: "Real Owner", code: CODE }, s.access);
  assert.equal(r.body.error, "wrongCode");
});

test("a real email never takes the fixed code, and its own code still goes", async () => {
  const t2 = await testAppReview(); // open, so a real email gets codes
  try {
    for (const to of ["someone@example.com", "9876543210"]) {
      t2.tick(30_000);
      assert.equal((await t2.call("POST", "/auth/code", { to })).status, 200);
      const sent = t2.sent.at(-1)!;
      assert.equal(sent.to.kind === "phone" ? sent.to.e164 : sent.to.email, to.includes("@") ? to : `+91${to}`);
      if (sent.code !== CODE) assert.equal((await t2.call("POST", "/auth/code/verify", { to, code: CODE, device })).body.error, "wrongCode");
    }
  } finally {
    await t2.close();
  }
});

test("a review email on a real person's account is left out: a real code, never the fixed one", async () => {
  const t2 = await testAppReview();
  try {
    const at = new Date(t2.now());
    await t2.db.insert(users).values({ name: "Real Person", phone: "+919876543210", phoneVerifiedAt: at, email: ORBIT, emailVerifiedAt: at, dob: "1995-01-01" });
    await seedReview(t2.db, review, t2.now());
    assert.equal((await t2.db.select().from(users).where(eq(users.email, ORBIT)))[0]!.phone, "+919876543210"); // untouched
    t2.tick(30_000);
    assert.equal((await t2.call("POST", "/auth/code", { to: ORBIT })).status, 200);
    assert.equal(t2.sent.length, 1); // a real code went to them
    if (t2.lastCode(ORBIT) !== CODE) assert.equal((await t2.call("POST", "/auth/code/verify", { to: ORBIT, code: CODE, device })).body.error, "wrongCode");
  } finally {
    await t2.close();
  }
});

test("seeds at once on an empty database make each account once", async () => {
  const t2 = await testAppReview();
  try {
    await Promise.all([1, 2, 3].map(() => seedReview(t2.db, review, t2.now())));
    assert.equal((await t2.db.select().from(users)).filter((u) => u.review).length, 9); // and the 5 demo guests
    assert.equal((await t2.db.select().from(hosts)).length, 7);
  } finally {
    await t2.close();
  }
});

test("a row that already holds a review phone is never adopted", async () => {
  const t2 = await testAppReview();
  try {
    const at = new Date(t2.now());
    await t2.db.insert(users).values({ name: "Legacy Person", phone: "+910000000001", phoneVerifiedAt: at, email: "legacy@example.com" });
    await assert.rejects(seedReview(t2.db, review, t2.now())); // the server logs it and starts with review off
    const [u] = await t2.db.select().from(users).where(eq(users.phone, "+910000000001"));
    assert.equal(u!.email, "legacy@example.com");
    assert.equal(u!.review, null);
  } finally {
    await t2.close();
  }
});

test("Galaxy tags a review account, and analytics leave them out", async () => {
  const t2 = await testAppReview();
  try {
    // A real person, made the platform owner, to read Galaxy.
    t2.tick(30_000);
    await t2.call("POST", "/auth/code", { to: "9876543210" });
    const v = await t2.call("POST", "/auth/code/verify", { to: "9876543210", code: t2.lastCode("+919876543210"), device });
    const s = await t2.call("POST", "/auth/signup", { signup: v.body.signup, name: "Owner", dob: "1990-01-01", device });
    await t2.db.update(users).set({ platformOwner: true }).where(eq(users.id, s.body.me.id));
    const as = (path: string) => t2.call("GET", path, undefined, s.body.access);
    const dash = async () => (await as("/galaxy/dashboard")).body.people.total;
    const stats = async () => (await as("/galaxy/analytics")).body;
    const [d0, a0] = [await dash(), await stats()];

    await seedReview(t2.db, review, t2.now());
    const ids = (await t2.db.select().from(users)).filter((u) => u.review).map((u) => u.id);
    assert.equal(ids.length, 9); // the 5 demo guests too
    for (const id of ids) await t2.db.insert(activity).values({ userId: id, day: new Date(t2.now() + 330 * 60_000).toISOString().slice(0, 10), platform: "ios" });

    assert.equal(await dash(), d0);
    const a1 = await stats();
    assert.deepEqual(a1.active, a0.active);
    assert.deepEqual(a1.follows, a0.follows);
    assert.deepEqual(a1.ages, a0.ages);
    const { prevWeek: _, ...active } = await activeCounts(t2.db, t2.now()); // Analytics leaves the Dashboard's prevWeek out
    assert.deepEqual(active, a0.active);

    // Past the 90 days the log keeps, none of theirs reaches the summed history.
    await t2.db.insert(activity).values({ userId: ids[0]!, day: "2020-01-01", platform: "ios" });
    await sweepActivity(t2.db, t2.now());
    assert.equal((await t2.db.select().from(activityDays)).length, 0);
    assert.deepEqual((await t2.db.select().from(activity)).filter((a) => ids.includes(a.userId)), []);

    // Staff access is never theirs.
    const g = await t2.call("POST", "/galaxy/staff/grants", { userId: ids[0], roleIds: [t2.roles.people], reason: "test" }, s.body.access);
    assert.equal(g.body.error, "reviewAccount");

    const page = await as(`/galaxy/people/${ids[0]}`);
    assert.equal(page.body.review, true);
    assert.equal((await as(`/galaxy/people/${s.body.me.id}`)).body.review, false);
  } finally {
    await t2.close();
  }
});

test("unset, review emails are ordinary emails: a real code is sent", async () => {
  const t2 = await testApp();
  try {
    await seedReview(t2.db, review, t2.now()); // even with accounts left from an earlier setting
    t2.tick(30_000);
    assert.equal((await t2.call("POST", "/auth/code", { to: ORBIT })).status, 200);
    assert.equal(t2.sent.length, 1);
    if (t2.lastCode(ORBIT) !== CODE) assert.equal((await t2.call("POST", "/auth/code/verify", { to: ORBIT, code: CODE, device })).body.error, "wrongCode");
  } finally {
    await t2.close();
  }
});

test("a review account needs no proof, as nothing is sent; every other email still does", async () => {
  const t2 = await testApp({ review, proof: { enforce: true, apple: { appIds: ["9AH3Z5C5DH.in.heyorbit.app"] } } });
  try {
    // A real person on a review email is no review account: their sends still need the proof.
    const at = new Date(t2.now());
    await t2.db.insert(users).values({ name: "Real Person", phone: "+919876543210", phoneVerifiedAt: at, email: LAUNCH, emailVerifiedAt: at, dob: "1995-01-01" });
    await seedReview(t2.db, review, t2.now());
    // Play's review devices fail Play Integrity: the reviewer still gets in with the fixed code.
    assert.equal((await t2.call("POST", "/auth/code", { to: STATION })).status, 200);
    assert.equal((await t2.call("POST", "/auth/code/verify", { to: STATION, code: CODE, device })).body.step, "signedIn");
    assert.equal(t2.sent.length, 0);
    for (const to of [LAUNCH, "someone@example.com"]) {
      const r = await t2.call("POST", "/auth/code", { to });
      assert.equal(r.status, 403, to);
      assert.equal(r.body.error, "unproven");
      // Nothing was kept, so the fixed code alone opens nothing.
      assert.equal((await t2.call("POST", "/auth/code/verify", { to, code: CODE, device })).body.error, "codeExpired");
    }
  } finally {
    await t2.close();
  }
});

// Its own database, open to everyone, with the review emails set. Each empties the database, so these run after `t`'s.
const testAppReview = () => testApp({ review });
