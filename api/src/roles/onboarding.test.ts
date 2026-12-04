import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { StaffFeature } from "@orbit/contract";
import { runDeletions } from "../auth/deletion.ts";
import { testApp } from "../testkit.ts";
import { auditLog, documents, signatures, staffGrants, staffInvites, staffRoles, users } from "../db/schema.ts";

// Staff onboarding (Galaxy staff plan, PR 8): invite by phone or email, accept, sign the papers, roles start.

// The opening gate is a list here, as on production before launch: everyone who signs up is added to it first, so only
// the invited contacts in these tests are outside it.
const gate = new Set<string>();
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ codes: { openTo: gate, dailyCap: Infinity } })));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
const DAY = 24 * 3600_000;
let n = 0;
const digits = () => `8${String(7_300_000 + ++n * 13).padStart(9, "0")}`;

type P = { access: string; me: { id: string }; phone: string };
const signUp = async (p: string, name: string): Promise<P> => {
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { ...(s.body as { access: string; me: { id: string } }), phone: `+91${p}` };
};
const join = (name = "Riya Kapoor") => {
  const p = digits();
  gate.add(`+91${p}`);
  return signUp(p, name);
};
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const me = async (u: P) => (await as(u)("GET", "/me")).body;
const holder = async (features: StaffFeature[], name = "Meera Rao") => {
  const s = await join(name);
  for (const f of features)
    await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[f], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
const makeOwner = async (u: P) => {
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, u.me.id));
};
let slugs = 0;
const published = async (by: P, body = "I, {{name}}, will keep Orbit's work private, as {{role}}.", title = "Non-disclosure agreement", audience = "staff") => {
  const slug = `paper-${++slugs}`;
  assert.equal((await as(by)("POST", "/galaxy/documents", { slug, audience, title, body })).status, 201);
  const pub = await as(by)("POST", `/galaxy/documents/${slug}/publish`, { resign: false });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  return pub.body as { id: string; slug: string };
};
const invite = (by: P, to: string, roleIds: string[], docs: string[] = [], role = "Support lead") =>
  as(by)("POST", "/galaxy/staff/invites", { to, roleIds, papers: docs.map((documentId) => ({ documentId, fields: { role } })), reason: "Joining the support desk" });
const invited = async (...a: Parameters<typeof invite>) => {
  const r = await invite(...a);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
};
const mine = async (u: P) => (await as(u)("GET", "/me/staff-invite")).body;
const accept = (u: P, id: string) => as(u)("POST", `/me/staff-invite/${id}/accept`);
const sign = async (u: P, id: string) => {
  t.tick(31_000);
  const sent = await as(u)("POST", `/me/papers/${id}/code`);
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const r = await as(u)("POST", `/me/papers/${id}`, { name: "Riya Kapoor", code: t.lastCode(u.phone) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const listed = async (by: P, id: string) => ((await as(by)("GET", "/galaxy/staff/invites")).body as { id: string; state: string; signed: number }[]).find((i) => i.id === id)!;
const audits = (action: string) => t.db.select().from(auditLog).where(eq(auditLog.action, action));
const grantsOf = (u: P) => t.db.select().from(staffGrants).where(eq(staffGrants.userId, u.me.id));
// Till a statement on the test database waits for a lock (one held by the test), or 3 s.
const lockWait = async () => {
  const waits = async () => (await t.db.execute(sql`select 1 from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`)).length > 0;
  for (let i = 0; i < 300 && !(await waits()); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(await waits());
};

test("the owner's invite: no access before the last signature, access at it", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const nda = await published(o);
  const offer = await published(o, "Welcome, {{name}}.", "Offer letter");
  const p = await join("Riya Kapoor");
  const other = await join("Someone Else");
  const id = await invited(o, p.phone.slice(3), [t.roles.people, t.roles.queues], [nda.id, offer.id]);
  assert.ok(!t.notices.some((x) => x.kind === "staffInvite")); // a phone isn't sent anything: the inviter shares the link

  // Another account neither sees it nor can answer it.
  assert.equal(await mine(other), null);
  assert.equal((await accept(other, id)).status, 404);
  assert.equal((await as(other)("POST", `/me/staff-invite/${id}/decline`)).status, 404);

  const before = await mine(p);
  assert.deepEqual([before.state, before.roles.sort(), before.invitedBy], ["invited", ["People", "Queues"], "Asha Owner"]);
  assert.deepEqual(before.papers.map((x: { id: string | null; title: string }) => [x.id, x.title]).sort(), [[null, "Non-disclosure agreement"], [null, "Offer letter"]]);
  const ok = await accept(p, id);
  assert.deepEqual([ok.status, ok.body.state], [200, "accepted"]);
  assert.equal((await accept(p, id)).status, 409); // once
  const papers = (await mine(p)).papers as { id: string; title: string }[];
  assert.equal(papers.length, 2);
  const nd = (await as(p)("GET", `/me/papers/${papers.find((x) => x.title === "Non-disclosure agreement")!.id}`)).body;
  assert.equal(nd.body, "I, Riya Kapoor, will keep Orbit's work private, as Support lead.");

  await sign(p, papers[0]!.id);
  assert.equal((await me(p)).staff, null); // one to go
  assert.equal((await grantsOf(p)).length, 0);
  assert.equal((await mine(p)).state, "accepted");
  await sign(p, papers[1]!.id);
  assert.deepEqual((await me(p)).staff, { owner: false, features: ["people", "queues"], confirmed: true });
  assert.equal((await mine(p)).state, "active");
  assert.deepEqual([(await listed(o, id)).state, (await listed(o, id)).signed], ["active", 2]);
  const grants = await grantsOf(p);
  assert.ok(grants.every((g) => g.addedBy === o.me.id && g.startsAt !== null));

  // Every step is in the audit log; the grants' email went to everyone with Staff.
  for (const action of ["staff.invite", "staff.invite.accept", "staff.invite.start"])
    assert.equal((await audits(action)).filter((a) => (a.data as { inviteId: string }).inviteId === id).length, 1, action);
  assert.equal((await audits("signatures.request")).filter((a) => a.targetUser === p.me.id && a.actorId === o.me.id).length, 2);
  assert.ok(t.notices.some((x) => x.kind === "staffGrantAdded" && (x.data as { userId: string }).userId === p.me.id && (x.data as { startsAt: string | null }).startsAt));
  assert.equal((await as(p)("POST", `/me/staff-invite/${id}/decline`)).status, 409); // signed: it's done
});

test("anyone else's invite waits for a second holder of Staff, never the inviter", async () => {
  const a = await holder(["staff"], "Arjun");
  const b = await holder(["staff"], "Bina");
  const doc = await published(a);
  const p = await join();
  const id = await invited(a, p.phone, [t.roles.money], [doc.id]);
  assert.equal((await accept(p, id)).status, 200);
  await sign(p, (await mine(p)).papers[0].id);
  assert.equal((await me(p)).staff, null);
  assert.equal((await mine(p)).state, "waiting");
  assert.equal((await listed(b, id)).state, "waiting");
  const [g] = await grantsOf(p);
  assert.deepEqual([g!.roleId, g!.addedBy, g!.startsAt], [t.roles.money, a.me.id, null]);

  const why = { reason: "Checked it's her" };
  assert.equal((await as(a)("POST", `/galaxy/staff/grants/${g!.id}/confirm`, why)).status, 403); // the inviter
  assert.equal((await as(p)("POST", `/galaxy/staff/grants/${g!.id}/confirm`, why)).status, 404); // the person
  assert.equal((await me(p)).staff, null);
  assert.equal((await as(b)("POST", `/galaxy/staff/grants/${g!.id}/confirm`, why)).status, 200);
  assert.deepEqual((await me(p)).staff.features, ["money"]);
  assert.equal((await mine(p)).state, "active");
});

test("an invite with no papers starts at Accept; someone not on Orbit, outside the opening gate, gets a code to join", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const stranger = digits(); // not in the gate
  assert.equal((await t.call("POST", "/auth/code", { to: stranger })).status, 403);
  const id = await invited(o, stranger, [t.roles.hosts]);
  const p = await signUp(stranger, "Kiran Das");
  assert.equal((await mine(p)).state, "invited");
  const ok = await accept(p, id);
  assert.deepEqual([ok.status, ok.body.state], [200, "active"]);
  assert.deepEqual((await me(p)).staff.features, ["hosts"]);
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: stranger })).status, 200); // still, once on staff

  // A withdrawn invite's contact is outside the gate again; a lapsed one's too.
  const gone = digits();
  const w = await invited(o, gone, [t.roles.hosts]);
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: gone })).status, 200);
  assert.equal((await as(o)("POST", `/galaxy/staff/invites/${w}/withdraw`, { reason: "Wrong number" })).status, 204);
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: gone })).status, 403);
  const late = digits();
  await invited(o, late, [t.roles.hosts]);
  t.tick(14 * DAY);
  assert.equal((await t.call("POST", "/auth/code", { to: late })).status, 403);
});

test("a new version published while a paper is open: it's asked again for the invite, and signing that one starts it", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const nda = await published(o);
  const offer = await published(o, "Welcome, {{name}}, as {{role}}.", "Offer letter");
  const p = await join();
  const id = await invited(o, p.phone, [t.roles.people], [nda.id, offer.id]);
  assert.equal((await accept(p, id)).status, 200);
  const first = (await mine(p)).papers as { id: string; title: string }[];
  await sign(p, first.find((x) => x.title === "Non-disclosure agreement")!.id);
  const old = first.find((x) => x.title === "Offer letter")!.id;

  assert.equal((await as(o)("PUT", `/galaxy/documents/${offer.slug}`, { title: "Offer letter", body: "Welcome aboard, {{name}}, as {{role}}." })).status, 200);
  assert.equal((await as(o)("POST", `/galaxy/documents/${offer.slug}/publish`, { resign: true })).status, 200);
  const now = (await mine(p)).papers as { id: string; title: string; signedAt: string | null }[];
  assert.equal(now.length, 2); // the voided one is gone, its replacement in its place
  const again = now.find((x) => !x.signedAt)!;
  assert.notEqual(again.id, old);
  assert.equal((await as(p)("GET", `/me/papers/${old}`)).status, 404);
  const paper = (await as(p)("GET", `/me/papers/${again.id}`)).body;
  assert.deepEqual([paper.version, paper.body], [2, "Welcome aboard, Riya Kapoor, as Support lead."]); // same fields
  assert.equal((await me(p)).staff, null); // the voided request counts for nothing
  assert.equal((await mine(p)).state, "accepted");

  await sign(p, again.id);
  assert.deepEqual((await me(p)).staff.features, ["people"]);
  assert.equal((await mine(p)).state, "active");
  assert.deepEqual([(await listed(o, id)).signed, (await listed(o, id)).state], [2, "active"]);
});

test("Accept and a publish at the same moment: the paper ends up on the new version either way", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const doc = await published(o, "Welcome, {{name}}, as {{role}}.", "Offer letter");
  let latest = doc.id;
  for (let i = 0; i < 5; i++) {
    const p = await join();
    const id = await invited(o, p.phone, [t.roles.people], [latest]);
    assert.equal((await as(o)("PUT", `/galaxy/documents/${doc.slug}`, { title: "Offer letter", body: `Welcome, {{name}}, as {{role}}. Edit ${i}.` })).status, 200);
    const [a, pub] = await Promise.all([accept(p, id), as(o)("POST", `/galaxy/documents/${doc.slug}/publish`, { resign: false })]);
    assert.deepEqual([a.status, pub.status], [200, 200]);
    latest = pub.body.id;
    const open = ((await mine(p)).papers as { id: string }[])[0]!;
    assert.equal((await as(p)("GET", `/me/papers/${open.id}`)).body.version, pub.body.version);
    await sign(p, open.id);
    assert.equal((await mine(p)).state, "active");
  }

  // The same, in a set order: a publish holds every version (as it locks them, newest first) while Accept runs. Accept
  // waits for it, then asks the version it published.
  const p = await join();
  const id = await invited(o, p.phone, [t.roles.people], [latest]);
  assert.equal((await as(o)("PUT", `/galaxy/documents/${doc.slug}`, { title: "Offer letter", body: "Welcome, {{name}}, as {{role}}. Last edit." })).status, 200);
  let a!: ReturnType<typeof accept>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(documents).where(eq(documents.slug, doc.slug)).orderBy(desc(documents.version)).for("update");
    a = accept(p, id);
    await lockWait();
    await tx.update(documents).set({ publishedAt: new Date(t.now()), publishedBy: o.me.id }).where(and(eq(documents.slug, doc.slug), isNull(documents.publishedAt)));
  });
  assert.equal((await a).status, 200);
  const open = ((await mine(p)).papers as { id: string }[])[0]!;
  assert.equal((await as(p)("GET", `/me/papers/${open.id}`)).body.version, 7);
});

test("a publish while its invite ends: the paper is only voided, never asked again for it", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const doc = await published(o, "Welcome, {{name}}, as {{role}}.", "Offer letter");
  const publish = async (i: number) => {
    assert.equal((await as(o)("PUT", `/galaxy/documents/${doc.slug}`, { title: "Offer letter", body: `Welcome, {{name}}, as {{role}}. Edit ${i}.` })).status, 200);
    return as(o)("POST", `/galaxy/documents/${doc.slug}/publish`, { resign: false });
  };
  const open = async (u: P) => ((await as(u)("GET", "/me/papers")).body.papers as unknown[]).length;
  const why = async (paper: string) => (await audits("signatures.void")).find((a) => (a.data as { id: string }).id === paper)?.reason;
  const ended = "not asked again: Their staff invite has ended.";

  // Withdrawn while the publish holds its paper: the withdraw skipped that paper (endInvite) and holds the invite, so
  // the publish waits for it, then finds it ended.
  const p = await join();
  const id = await invited(o, p.phone, [t.roles.people], [doc.id]);
  assert.equal((await accept(p, id)).status, 200);
  const old = (await mine(p)).papers[0].id;
  let pub!: ReturnType<typeof publish>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(staffInvites).where(eq(staffInvites.id, id)).for("update");
    pub = publish(1);
    await lockWait();
    await tx.update(staffInvites).set({ endedAt: new Date(t.now()), endedBy: o.me.id, endReason: "withdrawn" }).where(eq(staffInvites.id, id));
  });
  const v2 = await pub;
  assert.equal(v2.status, 200);
  assert.equal(await open(p), 0);
  assert.equal(await why(old), `Replaced by version 2, ${ended}`);

  // Lapsed with its paper open.
  const q = await join();
  const late = await invited(o, q.phone, [t.roles.people], [v2.body.id]);
  assert.equal((await accept(q, late)).status, 200);
  const paper = (await mine(q)).papers[0].id;
  t.tick(14 * DAY);
  assert.equal((await publish(2)).status, 200);
  assert.equal(await open(q), 0);
  assert.equal(await why(paper), `Replaced by version 3, ${ended}`);
});

test("an account set to be deleted can't accept an invite or sign its papers, until it's kept", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const doc = await published(o);
  const p = await join();
  const q = await join();
  const id = await invited(o, p.phone, [t.roles.people]);
  const other = await invited(o, q.phone, [t.roles.people], [doc.id]);
  assert.equal((await accept(q, other)).status, 200);
  const paper = (await mine(q)).papers[0].id;
  const leaving = (due: Date | null) => t.db.update(users).set({ deletionRequestedAt: due, deletionDueAt: due }).where(inArray(users.id, [p.me.id, q.me.id]));
  await leaving(new Date(t.now() + 30 * DAY));

  const r = await accept(p, id);
  assert.deepEqual([r.status, r.body.error], [409, "leaving"]);
  t.tick(31_000);
  assert.equal((await as(q)("POST", `/me/papers/${paper}/code`)).status, 200);
  const s = await as(q)("POST", `/me/papers/${paper}`, { name: "Riya Kapoor", code: t.lastCode(q.phone) });
  assert.deepEqual([s.status, s.body.error], [409, "leaving"]);
  assert.equal((await mine(q)).state, "accepted");

  await leaving(null);
  assert.equal((await accept(p, id)).status, 200);
  await sign(q, paper);
  assert.deepEqual([(await mine(p)).state, (await mine(q)).state], ["active", "active"]);
});

test("an email invite: one email with Galaxy's link; only a verified email is matched", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const email = "riya.onboard@example.com";
  const id = await invited(o, "Riya.Onboard@Example.com", [t.roles.queues]);
  assert.deepEqual(
    t.notices.filter((x) => x.kind === "staffInvite").map((x) => x.to),
    [{ contact: email }],
  );
  await t.deliver();
  const sent = t.mails.filter((m) => m.to === email);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!.text, /https:\/\/galaxy\.heyorbit\.in\/onboarding/);
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: email })).status, 200); // past the gate

  const p = await join();
  assert.equal(await mine(p), null);
  await t.db.update(users).set({ email }).where(eq(users.id, p.me.id)); // on the account, not proven
  assert.equal(await mine(p), null);
  assert.equal((await accept(p, id)).status, 404);
  await t.db.update(users).set({ emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, p.me.id));
  assert.equal((await mine(p)).id, id);
  assert.equal((await accept(p, id)).status, 200);
  assert.deepEqual((await me(p)).staff.features, ["queues"]);
});

test("a phone is matched only when verified", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const p = await join();
  await t.db.update(users).set({ phoneVerifiedAt: null }).where(eq(users.id, p.me.id));
  const id = await invited(o, p.phone, [t.roles.queues]);
  assert.equal(await mine(p), null);
  assert.equal((await accept(p, id)).status, 404);
});

test("it lapses 14 days after it went: Accept is refused, and a paper signed late starts nothing", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const doc = await published(o);
  const p = await join();
  const q = await join();
  const id = await invited(o, p.phone, [t.roles.people], [doc.id]);
  const late = await invited(o, q.phone, [t.roles.people]);
  assert.equal((await accept(p, id)).status, 200);
  const paper = (await mine(p)).papers[0].id;
  t.tick(14 * DAY);
  assert.equal(await mine(p), null);
  assert.equal((await listed(o, id)).state, "lapsed");
  const r = await accept(q, late);
  assert.deepEqual([r.status, r.body.error], [409, "inviteLapsed"]);

  await sign(p, paper); // the paper still signs: it's kept, but starts nothing
  assert.equal((await me(p)).staff, null);
  assert.equal((await grantsOf(p)).length, 0);
  assert.equal((await audits("staff.invite.start")).filter((a) => (a.data as { inviteId: string }).inviteId === id).length, 0);

  // A new invite to the same contact takes the lapsed one's place.
  const again = await invited(o, p.phone, [t.roles.people]);
  assert.notEqual(again, id);
  const [old] = await t.db.select().from(staffInvites).where(eq(staffInvites.id, id));
  assert.equal(old!.endReason, "lapsed");
});

test("withdrawing and declining take its unsigned papers; a paper of an ended invite starts nothing", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const b = await holder(["staff"], "Bina");
  const doc = await published(o);
  const p = await join();
  const id = await invited(o, p.phone, [t.roles.people], [doc.id]);
  assert.equal((await accept(p, id)).status, 200);
  const paper = (await mine(p)).papers[0].id;
  assert.equal((await as(p)("POST", `/galaxy/staff/invites/${id}/withdraw`, { reason: "Not me" })).status, 404); // no Staff
  assert.equal((await as(b)("POST", `/galaxy/staff/invites/${id}/withdraw`, { reason: "Hired elsewhere" })).status, 204);
  assert.equal(await mine(p), null);
  assert.equal((await as(p)("GET", "/me/papers")).body.papers.length, 0);
  assert.equal((await as(p)("POST", `/me/papers/${paper}/code`)).status, 404);
  const [w] = (await audits("staff.invite.withdraw")).filter((a) => (a.data as { inviteId: string }).inviteId === id);
  assert.deepEqual([w!.actorId, w!.reason, (w!.data as { voided: string[] }).voided], [b.me.id, "Hired elsewhere", [paper]]);
  assert.equal((await as(b)("POST", `/galaxy/staff/invites/${id}/withdraw`, { reason: "Again" })).status, 409);
  assert.equal((await listed(o, id)).state, "withdrawn");

  // Declined by the person, before or after Accept.
  const second = await invited(o, p.phone, [t.roles.people]);
  assert.equal((await as(p)("POST", `/me/staff-invite/${second}/decline`)).status, 204);
  assert.equal((await listed(o, second)).state, "declined");
  assert.equal((await accept(p, second)).status, 409);
  assert.equal((await audits("staff.invite.decline")).filter((a) => a.actorId === p.me.id).length, 1);

  // An inviter who lost Staff after Accept: the last signature ends the invite instead of starting it.
  const a = await holder(["staff"], "Arjun");
  const third = await invited(a, p.phone, [t.roles.people], [doc.id]);
  assert.equal((await accept(p, third)).status, 200);
  await t.db.update(staffGrants).set({ endedAt: new Date(t.now()) }).where(eq(staffGrants.userId, a.me.id));
  await sign(p, (await mine(p)).papers[0].id);
  assert.equal((await grantsOf(p)).length, 0);
  assert.equal((await listed(o, third)).state, "withdrawn");
  assert.equal((await audits("staff.invite.void")).filter((x) => (x.data as { inviteId: string }).inviteId === third).length, 1);
});

test("the last signature and a withdraw at the same moment: one wins, whole, and neither deadlocks", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const doc = await published(o);
  for (let i = 0; i < 5; i++) {
    const p = await join();
    const id = await invited(o, p.phone, [t.roles.people], [doc.id]);
    assert.equal((await accept(p, id)).status, 200);
    const paper = (await mine(p)).papers[0].id;
    t.tick(31_000);
    assert.equal((await as(p)("POST", `/me/papers/${paper}/code`)).status, 200);
    const [signed, withdrawn] = await Promise.all([
      as(p)("POST", `/me/papers/${paper}`, { name: "Riya Kapoor", code: t.lastCode(p.phone) }),
      as(o)("POST", `/galaxy/staff/invites/${id}/withdraw`, { reason: "Changed our mind" }),
    ]);
    const state = (await listed(o, id)).state;
    const grants = (await grantsOf(p)).length;
    if (withdrawn.status === 204) assert.deepEqual([state, grants], ["withdrawn", 0], `${signed.status}`); // signed or not, nothing started
    else assert.deepEqual([withdrawn.status, signed.status, state, grants], [409, 200, "active", 1]);
  }
});

test("a deleted account's staff invites end, and keep no contact; its unsigned papers go", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const doc = await published(o);
  const p = await join();
  const q = await join();
  const id = await invited(o, p.phone, [t.roles.people]);
  const took = await invited(o, q.phone, [t.roles.people], [doc.id]);
  assert.equal((await accept(q, took)).status, 200);
  for (const u of [p, q]) assert.equal((await as(u)("POST", "/me/deletion")).status, 200);
  t.tick(30 * DAY + 60_000);
  await runDeletions(t.db, t.notify, t.now());
  const rows = await t.db.select().from(staffInvites).where(inArray(staffInvites.id, [id, took]));
  assert.deepEqual(rows.map((r) => [r.contact, r.endReason]), [["deleted", "deleted"], ["deleted", "deleted"]]);
  assert.equal((await listed(o, id)).state, "deleted");
  assert.equal((await t.db.select().from(signatures).where(eq(signatures.inviteId, took))).length, 0);
});

test("who may be invited, with what", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const a = await holder(["staff"], "Arjun");
  const q = await holder(["people"], "Pia");
  const doc = await published(o);
  const p = await join();
  const code = async (r: Promise<{ status: number; body: { error: string } }>) => {
    const x = await r;
    return [x.status, x.body.error];
  };

  assert.deepEqual(await code(invite(a, a.phone, [t.roles.people])), [403, "self"]);
  assert.deepEqual(await code(invite(a, o.phone, [t.roles.people])), [403, "owner"]);
  assert.deepEqual(await code(invite(q, p.phone, [t.roles.people])), [404, "notFound"]); // People isn't Staff
  const r = await join();
  await t.db.update(users).set({ review: "orbit" }).where(eq(users.id, r.me.id));
  assert.deepEqual(await code(invite(a, r.phone, [t.roles.people])), [409, "reviewAccount"]);
  assert.deepEqual(await code(invite(a, "+14155550100", [t.roles.people])), [400, "abroad"]);
  assert.equal((await invite(a, p.phone, [])).status, 400); // at least one role

  // Every role it gives held already: refused; one more than they hold: fine.
  await t.db.insert(staffGrants).values({ userId: p.me.id, roleId: t.roles.people, addedBy: o.me.id, addedAt: new Date(t.now()), startsAt: new Date(t.now()) });
  assert.deepEqual(await code(invite(a, p.phone, [t.roles.people])), [409, "hasRoles"]);
  const [retired] = await t.db.insert(staffRoles).values({ name: "Old desk", permissions: ["money"], endedAt: new Date(t.now()) }).returning();
  assert.deepEqual(await code(invite(a, p.phone, [t.roles.people, retired!.id])), [404, "noRole"]);

  // Papers: published staff documents, their latest version, blanks filled.
  assert.equal((await as(o)("POST", "/galaxy/documents", { slug: "draft-only", audience: "staff", title: "Draft", body: "Not yet" })).status, 201);
  const draft = (await t.db.select().from(staffInvites)).length; // nothing made by the refusals below
  const drafts = (await as(o)("GET", "/galaxy/documents")).body.documents.find((d: { slug: string }) => d.slug === "draft-only");
  assert.equal(drafts.publishedId, null);
  const hostDoc = await published(o, "For {{host}}.", "Host agreement", "host");
  assert.deepEqual(await code(invite(a, p.phone, [t.roles.people, t.roles.money], [hostDoc.id])), [409, "notPublished"]);
  assert.equal((await as(o)("PUT", `/galaxy/documents/${doc.slug}`, { title: "Non-disclosure agreement", body: "Version 2, {{name}}, {{role}}." })).status, 200);
  assert.equal((await as(o)("POST", `/galaxy/documents/${doc.slug}/publish`, { resign: true })).status, 200);
  assert.deepEqual(await code(invite(a, p.phone, [t.roles.people, t.roles.money], [doc.id])), [409, "newer"]);
  const latest = (await as(o)("GET", "/galaxy/documents")).body.documents.find((d: { slug: string }) => d.slug === doc.slug).publishedId;
  assert.deepEqual(await code(invite(a, p.phone, [t.roles.people, t.roles.money], [latest], "")), [400, "invalid"]); // an empty role
  const noRole = await as(a)("POST", "/galaxy/staff/invites", { to: p.phone, roleIds: [t.roles.money], papers: [{ documentId: latest }], reason: "Joining" });
  assert.deepEqual([noRole.status, noRole.body.error], [400, "blank"]);
  assert.equal((await t.db.select().from(staffInvites)).length, draft);

  const id = await invited(a, p.phone, [t.roles.people, t.roles.money], [latest]);
  assert.deepEqual(await code(invite(o, p.phone, [t.roles.money])), [409, "invited"]); // one open invite per contact

  // Q4: someone on staff isn't held back by papers; their roles stand while the new one waits on its paper.
  assert.equal((await accept(p, id)).status, 200);
  assert.deepEqual((await me(p)).staff.features, ["people"]);
  const [g] = await t.db.select().from(staffGrants).where(and(eq(staffGrants.userId, p.me.id), eq(staffGrants.roleId, t.roles.money)));
  assert.equal(g, undefined);
});
