import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, isNull } from "drizzle-orm";
import { testApp } from "../testkit.ts";
import type { StaffFeature } from "@orbit/contract";
import { hosts, signatures, staffGrants, teamRoles, users } from "../db/schema.ts";
import { agreementOf } from "./routes.ts";

// Orbit's host agreement (PR 9): GET /hosts/:id/agreement, the owner signing it, and the one thing it holds back, a
// host's payout ask. A payout that goes through once signed is in payments.test.ts.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
const DAY = 24 * 3600_000;
let n = 0;
const digits = () => `8${String(7_300_000 + ++n * 19).padStart(9, "0")}`;

type P = { access: string; me: { id: string }; phone: string };
const join = async (name: string): Promise<P> => {
  const p = digits();
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  return { ...(s.body as { access: string; me: { id: string } }), phone: `+91${p}` };
};
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const holder = async (...features: StaffFeature[]) => {
  const s = await join("Meera Rao");
  for (const f of features)
    await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[f], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
const newHost = async (owner: P, name: string) => (await as(owner)("POST", "/hosts", { name, kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
const paperFor = async (u: P, hostId: string) => (await as(u)("GET", `/hosts/${hostId}/agreement`)).body.paper as { id: string; body: string };
const payout = (u: P, hostId: string) => as(u)("POST", `/hosts/${hostId}/payouts`, { amountPaise: 100 });
const sign = async (u: P, id: string) => {
  t.tick(31_000);
  assert.equal((await as(u)("POST", `/me/papers/${id}/code`)).status, 200);
  const r = await as(u)("POST", `/me/papers/${id}`, { name: "Asha Owner", code: t.lastCode(u.phone) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};

test("no host agreement published: nothing waits on it", async () => {
  const owner = await join("Asha Owner");
  const host = (await as(owner)("POST", "/hosts", { name: "Jam Circle One", kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
  const r = await as(owner)("GET", `/hosts/${host.id}/agreement`);
  assert.deepEqual(r.body, { current: true, owner: true, version: null, signed: null, paper: null });
  const ask = await as(owner)("POST", `/hosts/${host.id}/payouts`, { amountPaise: 100 });
  assert.equal(ask.body.error, "accountNotVerified"); // askPayout's own refusal: past the agreement
});

test("host-agreement is a host document only: as a staff one it would hold nothing back", async () => {
  const s = await holder("staff", "hosts");
  const r = await as(s)("POST", "/galaxy/documents", { slug: "host-agreement", audience: "staff", title: "Host agreement", body: "x" });
  assert.deepEqual([r.status, r.body.error], [400, "hostOnly"]);
});

test("the owner signs, an Admin reads but can't sign; one paper per version; payouts wait; resign reopens, a wording fix doesn't", async () => {
  const staff = await join("Meera Rao");
  await t.db.insert(staffGrants).values({ userId: staff.me.id, roleId: t.roles.hosts, addedBy: staff.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const owner = await join("Asha Owner"), admin = await join("Ravi Admin"), stranger = await join("Someone Else");
  const host = (await as(owner)("POST", "/hosts", { name: "Jam Circle", kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
  const now = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId: host.id, role: "admin", contact: admin.phone, userId: admin.me.id, addedBy: owner.me.id, addedAt: now, acceptedAt: now, startedAt: now });
  const publish = async (resign: boolean, body: string) => {
    assert.equal((await as(staff)("PUT", "/galaxy/documents/host-agreement", { title: "Host agreement", body })).status, 200);
    assert.equal((await as(staff)("POST", "/galaxy/documents/host-agreement/publish", { resign })).status, 200);
  };
  assert.equal((await as(staff)("POST", "/galaxy/documents", { slug: "host-agreement", audience: "host", title: "Host agreement", body: "x" })).status, 201);
  await publish(false, "{{host}} agrees, by {{name}}.");
  const agreement = (u: P) => as(u)("GET", `/hosts/${host.id}/agreement`);
  const payout = (u: P) => as(u)("POST", `/hosts/${host.id}/payouts`, { amountPaise: 100 });
  const open = () => t.db.select().from(signatures).where(and(eq(signatures.hostId, host.id), isNull(signatures.signedAt)));

  // Not signed: no payout ask, by the owner or an Admin, and the message tells an older app to update.
  for (const u of [owner, admin]) {
    const no = await payout(u);
    assert.deepEqual([no.status, no.body.error], [409, "agreementNeeded"]);
    assert.match(no.body.message, /Update the app/);
  }
  assert.deepEqual((await as(staff)("GET", `/galaxy/hosts/${host.id}`)).body.agreement, { current: false, signed: null });

  // First reads at once make one paper for the owner, whoever reads.
  const reads = await Promise.all([agreement(admin), agreement(owner), agreement(owner)]);
  assert.deepEqual(reads.map((r) => r.status), [200, 200, 200]);
  assert.equal((await open()).length, 1);
  const paper = reads[1]!.body.paper;
  assert.deepEqual([paper.version, paper.body, paper.host.id], [1, "Jam Circle agrees, by Asha Owner.", host.id]);
  assert.equal(reads[0]!.body.paper.id, paper.id);
  assert.deepEqual([reads[0]!.body.owner, reads[1]!.body.owner, reads[1]!.body.current], [false, true, false]);
  assert.equal((await agreement(stranger)).status, 404);

  // Only the owner signs: the paper is theirs, so an Admin gets nothing.
  assert.equal((await as(admin)("POST", `/me/papers/${paper.id}/code`)).status, 404);
  assert.equal((await as(admin)("POST", `/me/papers/${paper.id}`, { name: "Ravi Admin", code: "123456" })).status, 404);

  // Not signed holds nothing else back.
  assert.equal((await as(admin)("PATCH", `/hosts/${host.id}`, { about: "Stand-up every Friday" })).status, 200);
  assert.equal((await as(owner)("PUT", `/hosts/${host.id}/payout-account`, { upi: "asha@okhdfc" })).status, 200);
  assert.equal((await as(owner)("GET", `/hosts/${host.id}/money`)).status, 200);

  await sign(owner, paper.id);
  const done = (await agreement(admin)).body;
  assert.deepEqual([done.current, done.paper, done.signed.version], [true, null, 1]);
  assert.equal((await payout(owner)).body.error, "accountNotVerified"); // past the agreement
  const g = (await as(staff)("GET", `/galaxy/hosts/${host.id}`)).body.agreement;
  assert.deepEqual([g.current, g.signed.version], [true, 1]);
  const pdf = await t.app.request(`/galaxy/signatures/${g.signed.id}/pdf`, { headers: { authorization: `Bearer ${staff.access}`, "x-forwarded-for": "203.0.113.7" } });
  assert.equal(pdf.status, 200);

  // A wording fix keeps the host current: no new paper.
  await publish(false, "{{host}} agrees, by {{name}}. Wording fixed.");
  assert.deepEqual([(await agreement(owner)).body.current, (await agreement(owner)).body.version], [true, 2]);
  assert.equal((await open()).length, 0);
  assert.equal((await payout(owner)).body.error, "accountNotVerified");

  // A version that asks everyone again: payouts wait till the owner signs it.
  await publish(true, "{{host}} agrees to the new terms, by {{name}}.");
  assert.equal((await payout(owner)).body.error, "agreementNeeded");
  const again = (await agreement(owner)).body;
  assert.deepEqual([again.current, again.version, again.signed.version, again.paper.version], [false, 3, 1, 3]);
  assert.equal((await as(staff)("GET", `/galaxy/hosts/${host.id}`)).body.agreement.current, false);
  await sign(owner, again.paper.id);
  assert.equal((await payout(owner)).body.error, "accountNotVerified");
  assert.equal((await open()).length, 0);
});

// Runs after the test above, so a host agreement is published.
test("an owner whose account is set to be deleted is told so, not 'try again'", async () => {
  const owner = await join("Asha Owner");
  const host = (await as(owner)("POST", "/hosts", { name: "Jam Circle Two", kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() + 30 * DAY) }).where(eq(users.id, owner.me.id));
  const r = await as(owner)("GET", `/hosts/${host.id}/agreement`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "ownerLeaving");
});

// These also run after the test above it, so a host agreement is published (version 3, which asks everyone to sign).

test("per host: signing for one of an owner's hosts leaves the other waiting", async () => {
  const owner = await join("Asha Owner");
  const one = await newHost(owner, "Jam Circle Three"), two = await newHost(owner, "Jam Circle Four");
  await sign(owner, (await paperFor(owner, one.id)).id);
  assert.equal((await payout(owner, one.id)).body.error, "accountNotVerified");
  assert.equal((await payout(owner, two.id)).body.error, "agreementNeeded");
  assert.equal((await as(owner)("GET", `/hosts/${two.id}/agreement`)).body.current, false);
});

test("per owner: a new owner signs anew; the last one's signature no longer counts", async () => {
  const owner = await join("Asha Owner"), next = await join("Kiran Next");
  const host = await newHost(owner, "Jam Circle Five");
  await sign(owner, (await paperFor(owner, host.id)).id);
  assert.equal((await agreementOf(t.db, { id: host.id, ownerId: owner.me.id })).current, true);
  await t.db.update(hosts).set({ ownerId: next.me.id }).where(eq(hosts.id, host.id)); // no route changes owners yet
  const a = (await as(owner)("GET", `/hosts/${host.id}/agreement`)).body; // still an Admin
  assert.deepEqual([a.current, a.owner, a.signed], [false, false, null]);
  assert.equal((await payout(owner, host.id)).body.error, "agreementNeeded");
});

test("a host name a signed copy can't hold: cantFill, then the paper staff send with it in Latin letters", async () => {
  const staff = await holder("hosts");
  const owner = await join("Asha Owner");
  const host = await newHost(owner, "Jam Circle Six");
  await t.db.update(hosts).set({ name: "హైదరాబాద్ జామ్" }).where(eq(hosts.id, host.id));
  const no = await as(owner)("GET", `/hosts/${host.id}/agreement`);
  assert.deepEqual([no.status, no.body.error], [409, "cantFill"]);
  assert.match(no.body.message, /Orbit support/);
  const latest = (await as(staff)("GET", "/galaxy/documents/host-agreement")).body.versions[0].id;
  const sent = await as(staff)("POST", "/galaxy/signatures", { documentId: latest, userId: owner.me.id, hostId: host.id, fields: { host: "Hyderabad Jam" } });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  const paper = await paperFor(owner, host.id);
  assert.deepEqual([paper.id, paper.body], [sent.body.id, "Hyderabad Jam agrees to the new terms, by Asha Owner."]);
  await sign(owner, paper.id);
  assert.equal((await as(owner)("GET", `/hosts/${host.id}/agreement`)).body.current, true);
});
