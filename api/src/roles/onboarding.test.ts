import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { FEATURE_PAGES, type StaffFeature } from "@orbit/contract";
import { runDeletions } from "../auth/deletion.ts";
import { testApp } from "../testkit.ts";
import { auditLog, documents, signatures, staffGrants, staffInvites, staffRoles, users } from "../db/schema.ts";

// Staff onboarding (Galaxy staff plan, PR 8): invite by phone or email, accept, sign the papers, roles start.

// The opening gate is a list here, as on production before launch: everyone who signs up is added to it first, so only
// the invited contacts in these tests are outside it.
const gate = new Set<string>();
const codes: { openTo: Set<string> | null; dailyCap: number } = { openTo: gate, dailyCap: Infinity }; // openTo null: open to all
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ codes })));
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
// Without `docs`, one new paper the inviter publishes (every invite has at least one).
const invite = async (by: P, to: string, roleIds: string[], docs?: string[], role = "Support lead") =>
  as(by)("POST", "/galaxy/staff/invites", {
    to,
    roleIds,
    papers: (docs ?? [(await published(by)).id]).map((documentId) => ({ documentId, fields: { role } })),
    reason: "Joining the support desk",
  });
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
// Accept (if not yet), then sign every paper.
const onboard = async (u: P, id: string) => {
  if ((await mine(u)).state === "invited") assert.equal((await accept(u, id)).status, 200);
  for (const p of (await mine(u)).papers as { id: string; signedAt: string | null }[]) if (!p.signedAt) await sign(u, p.id);
};
const listed = async (by: P, id: string) => ((await as(by)("GET", "/galaxy/staff/invites")).body as { id: string; state: string; signed: number; contact: string }[]).find((i) => i.id === id)!;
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
  assert.deepEqual((await me(p)).staff, { owner: false, pages: ["analytics", "website", "users", "support", "reports", "rooms", "careers"], features: ["people", "queues"], confirmed: true });
  assert.equal((await mine(p)).state, "active");
  assert.deepEqual([(await listed(o, id)).state, (await listed(o, id)).signed], ["active", 2]);
  const grants = await grantsOf(p);
  assert.ok(grants.every((g) => g.addedBy === o.me.id && g.startsAt !== null));

  // Every step is in the audit log; the grants' email went to everyone with Staff.
  for (const action of ["staff.invite", "staff.invite.accept", "staff.invite.start"])
    assert.equal((await audits(action)).filter((a) => (a.data as { inviteId: string }).inviteId === id).length, 1, action);
  const [start] = (await audits("staff.invite.start")).filter((a) => (a.data as { inviteId: string }).inviteId === id);
  const given = (start!.data as { roles: { name: string; permissions: string[] }[] }).roles.map((r) => [r.name, r.permissions]);
  assert.deepEqual(given.sort(), [["People", [...FEATURE_PAGES.people]], ["Queues", [...FEATURE_PAGES.queues]]]); // as a grant's audit line has them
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

test("someone not on Orbit, outside the opening gate, gets a code while invited and while on staff, and not after", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const code = async (to: string) => {
    t.tick(31_000);
    return (await t.call("POST", "/auth/code", { to })).status;
  };
  const stranger = digits(); // not in the gate
  assert.equal(await code(stranger), 403);
  const id = await invited(o, stranger, [t.roles.hosts]);
  assert.equal(await code(stranger), 200);
  const p = await signUp(stranger, "Kiran Das");
  assert.equal((await mine(p)).state, "invited");
  const ok = await accept(p, id);
  assert.deepEqual([ok.status, ok.body.state], [200, "accepted"]); // papers first, always
  assert.equal((await me(p)).staff, null);
  await onboard(p, id);
  assert.deepEqual((await me(p)).staff.features, ["hosts"]);
  assert.equal(await code(stranger), 200); // still, once on staff

  // Their number changes: the gate follows the account, not the invite.
  const moved = digits();
  await t.db.update(users).set({ phone: `+91${moved}` }).where(eq(users.id, p.me.id));
  assert.deepEqual([await code(stranger), await code(moved)], [403, 200]);
  // Their access ends: it closes.
  const [g] = await grantsOf(p);
  assert.equal((await as(o)("DELETE", `/galaxy/staff/grants/${g!.id}`, { reason: "Left Orbit" })).status, 204);
  assert.equal(await code(moved), 403);
  assert.equal((await listed(o, id)).state, "ended");

  // A waiting add cancelled before it started (they were never staff): closed too.
  const a = await holder(["staff"], "Arjun");
  const w = digits();
  const wid = await invited(a, w, [t.roles.hosts]);
  const q = await signUp(w, "Wait Person");
  await onboard(q, wid);
  assert.deepEqual([(await mine(q)).state, await code(w)], ["waiting", 200]);
  const [qg] = await grantsOf(q);
  assert.equal((await as(o)("DELETE", `/galaxy/staff/grants/${qg!.id}`, { reason: "Not hiring after all" })).status, 204);
  assert.equal(await code(w), 403);
  assert.equal((await listed(o, wid)).state, "ended");

  // Every role it gives retired before the last signature: nothing starts, the invite ends, and it's closed.
  const role = await as(o)("POST", "/galaxy/staff/roles", { name: "Night desk", permissions: ["support"], reason: "For the night shift" });
  assert.equal(role.status, 201, JSON.stringify(role.body));
  const r = digits();
  const rid = await invited(o, r, [role.body.id]);
  const s = await signUp(r, "Retired Role");
  assert.equal((await accept(s, rid)).status, 200);
  assert.equal((await as(o)("PATCH", `/galaxy/staff/roles/${role.body.id}`, { retire: true, reason: "No night shift" })).status, 200);
  await sign(s, (await mine(s)).papers[0].id);
  assert.deepEqual([(await me(s)).staff, (await grantsOf(s)).length, (await listed(o, rid)).state], [null, 0, "withdrawn"]);
  const [v] = (await audits("staff.invite.void")).filter((x) => (x.data as { inviteId: string }).inviteId === rid);
  assert.equal((v!.data as { why: string }).why, "noRoles");
  assert.equal((await audits("staff.invite.start")).filter((x) => (x.data as { inviteId: string }).inviteId === rid).length, 0);
  assert.equal(await code(r), 403);

  // A withdrawn invite's contact is outside the gate again; a lapsed one's too.
  const gone = digits();
  const wd = await invited(o, gone, [t.roles.hosts]);
  assert.equal(await code(gone), 200);
  assert.equal((await as(o)("POST", `/galaxy/staff/invites/${wd}/withdraw`, { reason: "Wrong number" })).status, 204);
  assert.equal(await code(gone), 403);
  const late = digits();
  await invited(o, late, [t.roles.hosts]);
  t.tick(14 * DAY);
  assert.equal(await code(late), 403);
});

test("a version everyone signs again, published between two signatures: access waits for it", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const nda = await published(o);
  const offer = await published(o, "Welcome, {{name}}.", "Offer letter");
  const p = await join();
  const id = await invited(o, p.phone, [t.roles.people], [nda.id, offer.id]);
  assert.equal((await accept(p, id)).status, 200);
  const first = (await mine(p)).papers as { id: string; title: string }[];
  await sign(p, first.find((x) => x.title === "Non-disclosure agreement")!.id);
  assert.equal((await as(o)("PUT", `/galaxy/documents/${nda.slug}`, { title: "Non-disclosure agreement", body: "I, {{name}}, keep it all private, as {{role}}." })).status, 200);
  assert.equal((await as(o)("POST", `/galaxy/documents/${nda.slug}/publish`, { resign: true })).status, 200);

  await sign(p, first.find((x) => x.title === "Offer letter")!.id);
  assert.deepEqual([(await me(p)).staff, (await mine(p)).state], [null, "accepted"]); // version 2 of the NDA to go
  const again = ((await mine(p)).papers as { id: string; signedAt: string | null }[]).filter((x) => !x.signedAt);
  assert.equal(again.length, 1);
  assert.deepEqual((await as(p)("GET", `/me/papers/${again[0]!.id}`)).body.version, 2);
  await sign(p, again[0]!.id);
  assert.deepEqual([(await me(p)).staff.features, (await mine(p)).state], [["people"], "active"]);
});

test("Accept is refused for the inviter, the owner, an app review account, and when the inviter lost Staff", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const a = await holder(["staff"], "Arjun");
  const status = async (u: P, id: string) => {
    const r = await accept(u, id);
    return [r.status, r.body.error];
  };
  // The inviter, who has since taken the number it went to.
  const num = digits();
  const self = await invited(a, num, [t.roles.people]);
  await t.db.update(users).set({ phone: `+91${num}` }).where(eq(users.id, a.me.id));
  assert.deepEqual(await status(a, self), [403, "self"]);
  // Someone who became the platform owner.
  const p = await join();
  const toOwner = await invited(a, p.phone, [t.roles.people]);
  await makeOwner(p);
  assert.deepEqual(await status(p, toOwner), [403, "owner"]);
  await makeOwner(o);
  // An app review account.
  const r = await join();
  const toReview = await invited(a, r.phone, [t.roles.people]);
  await t.db.update(users).set({ review: "launch" }).where(eq(users.id, r.me.id));
  assert.deepEqual(await status(r, toReview), [409, "reviewAccount"]);
  // An inviter who lost Staff.
  const q = await join();
  const gone = await invited(a, q.phone, [t.roles.people]);
  await t.db.update(staffGrants).set({ endedAt: new Date(t.now()) }).where(eq(staffGrants.userId, a.me.id));
  assert.deepEqual(await status(q, gone), [409, "inviteGone"]);
});

test("a role edited between the invite and the start: it starts as it is then", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const role = await as(o)("POST", "/galaxy/staff/roles", { name: "Payout desk", permissions: ["payments"], reason: "For payouts" });
  assert.equal(role.status, 201, JSON.stringify(role.body));
  const p = await join();
  const id = await invited(o, p.phone, [role.body.id]);
  assert.equal((await accept(p, id)).status, 200);
  assert.equal((await as(o)("PATCH", `/galaxy/staff/roles/${role.body.id}`, { name: "Payout desk", permissions: ["payments", "support"], reason: "Refunds too" })).status, 200);
  await sign(p, (await mine(p)).papers[0].id);
  assert.deepEqual((await me(p)).staff.features.sort(), ["money", "queues"]);
  const [start] = (await audits("staff.invite.start")).filter((x) => (x.data as { inviteId: string }).inviteId === id);
  assert.deepEqual((start!.data as { roles: { permissions: string[] }[] }).roles[0]!.permissions.sort(), ["payments", "support"]);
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
  await onboard(p, id);
  await sign(q, paper);
  assert.deepEqual([(await mine(p)).state, (await mine(q)).state], ["active", "active"]);
});

test("with the gate open, an email invite goes out before the account: they sign up with it, add a mobile, and onboard", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const email = "new.staff@example.com";
  codes.openTo = null;
  try {
    const id = await invited(o, email, [t.roles.queues]);
    await t.deliver();
    assert.match(t.mails.filter((m) => m.to === email).at(-1)!.text, /add your mobile number/);
    // Galaxy's sign-up from the invite's link: the email's code, then a mobile number and its code, then About you.
    t.tick(31_000);
    assert.equal((await t.call("POST", "/auth/code", { to: email })).status, 200);
    const v = await t.call("POST", "/auth/code/verify", { to: email, code: t.lastCode(email), device });
    assert.equal(v.body.step, "phone");
    const p = digits();
    t.tick(31_000);
    assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
    const v2 = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device, signup: v.body.signup });
    assert.equal(v2.body.step, "aboutYou");
    const s = await t.call("POST", "/auth/signup", { signup: v2.body.signup, name: "Adithi Rao", dob: "2001-02-03", device });
    assert.equal(s.body.step, "signedIn");
    const u: P = { ...(s.body as { access: string; me: { id: string } }), phone: `+91${p}` };
    assert.equal((await mine(u)).id, id);
    await onboard(u, id);
    assert.deepEqual((await me(u)).staff.features, ["queues"]);
  } finally {
    codes.openTo = gate;
  }
});

test("with the gate open, an email invite to someone whose number is on Orbit: Galaxy adds the email, and the invite is theirs", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const p = await join("Riya Kapoor"); // an app account by phone, no email
  const email = "riya.app@example.com";
  codes.openTo = null;
  try {
    const id = await invited(o, email, [t.roles.queues]);
    t.tick(31_000);
    assert.equal((await t.call("POST", "/auth/code", { to: email })).status, 200);
    const v = await t.call("POST", "/auth/code/verify", { to: email, code: t.lastCode(email), device });
    assert.equal(v.body.step, "phone");
    t.tick(31_000);
    assert.equal((await t.call("POST", "/auth/code", { to: p.phone })).status, 200);
    const v2 = await t.call("POST", "/auth/code/verify", { to: p.phone, code: t.lastCode(p.phone), device, signup: v.body.signup });
    assert.equal(v2.body.step, "confirm"); // a browser this account hasn't used
    const s = await t.call("POST", "/auth/confirm", { ticket: v2.body.ticket, me: true, device });
    assert.deepEqual([s.body.step, s.body.me.id, s.body.addEmail.email], ["signedIn", p.me.id, email]);
    const u: P = { access: s.body.access, me: s.body.me, phone: p.phone };
    assert.equal(await mine(u), null); // not theirs till the email is on the account
    assert.equal((await as(u)("POST", "/me/email", { token: s.body.addEmail.token })).status, 200); // what Galaxy does next
    assert.equal((await mine(u)).id, id);
  } finally {
    codes.openTo = gate;
  }
});

test("an email invite under a list gate: only to an account with it verified; one email with Galaxy's link; matched while verified", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  // Nobody on Orbit has it: refused while the gate is a list, which would turn away the phone they sign up with.
  const none = await invite(o, "nobody.yet@example.com", [t.roles.queues]);
  assert.deepEqual([none.status, none.body.error, none.body.message], [409, "noAccount", "No Orbit account has this email yet. Invite their phone number."]);
  const email = "riya.onboard@example.com";
  const p = await join();
  await t.db.update(users).set({ email }).where(eq(users.id, p.me.id)); // on the account, not proven
  assert.equal((await invite(o, email, [t.roles.queues])).body.error, "noAccount");
  const proven = (at: Date | null) => t.db.update(users).set({ emailVerifiedAt: at }).where(eq(users.id, p.me.id));
  await proven(new Date(t.now()));

  const id = await invited(o, "Riya.Onboard@Example.com", [t.roles.queues]);
  assert.equal(t.notices.filter((x) => x.kind === "staffInvite" && (x.to as { contact?: string }).contact === email).length, 1);
  await t.deliver();
  const sent = t.mails.filter((m) => m.to === email);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!.text, /https:\/\/hq\.heyorbit\.in\/onboarding/);
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: email })).status, 200); // past the gate
  assert.equal((await mine(p)).id, id);
  await proven(null); // changed, say, and not proven yet
  assert.equal(await mine(p), null);
  assert.equal((await accept(p, id)).status, 404);
  await proven(new Date(t.now()));
  await onboard(p, id);
  assert.deepEqual((await me(p)).staff.features, ["queues"]);
});

test("an earlier signature never stands in for an invite paper still open", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const nda = await published(o);
  const offer = await published(o, "Welcome, {{name}}.", "Offer letter");
  const p = await join();
  const direct = await as(o)("POST", "/galaxy/signatures", { documentId: nda.id, userId: p.me.id, fields: { role: "Intern" } });
  assert.equal(direct.status, 201, JSON.stringify(direct.body));
  await sign(p, direct.body.id);
  const id = await invited(o, p.phone, [t.roles.people], [nda.id, offer.id]);
  assert.equal((await accept(p, id)).status, 200);
  const papers = ((await mine(p)).papers as { id: string; title: string }[]).filter((x) => x.id !== direct.body.id);
  assert.equal(papers.length, 2);
  await sign(p, papers.find((x) => x.title === "Offer letter")!.id);
  assert.deepEqual([(await me(p)).staff, (await mine(p)).state], [null, "accepted"]); // the invite's NDA is still open
  await sign(p, papers.find((x) => x.title === "Non-disclosure agreement")!.id);
  assert.deepEqual([(await me(p)).staff.features, (await mine(p)).state], [["people"], "active"]);
});

test("a paper that can't be asked on a new version (a blank its fields don't fill) ends its invite, said why", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const nda = await published(o, "I, {{name}}, keep it private.");
  const offer = await published(o, "Welcome, {{name}}.", "Offer letter");
  const fieldsless = (to: string, docs: string[]) =>
    as(o)("POST", "/galaxy/staff/invites", { to, roleIds: [t.roles.people], papers: docs.map((documentId) => ({ documentId, fields: {} })), reason: "Joining" });
  const publish = async (slug: string, body: string, resign: boolean) => {
    assert.equal((await as(o)("PUT", `/galaxy/documents/${slug}`, { title: "Paper", body })).status, 200);
    const r = await as(o)("POST", `/galaxy/documents/${slug}/publish`, { resign });
    assert.equal(r.status, 200);
    return r.body as { id: string; version: number };
  };
  const voided = async (id: string) => (await audits("staff.invite.void")).find((a) => (a.data as { inviteId: string }).inviteId === id);

  // Signed, then a version everyone signs again that adds {{role}}: the invite ends, its open Offer goes with it.
  const p = await join();
  const r1 = await fieldsless(p.phone, [nda.id, offer.id]);
  assert.equal(r1.status, 201, JSON.stringify(r1.body));
  assert.equal((await accept(p, r1.body.id)).status, 200);
  const first = (await mine(p)).papers as { id: string; title: string }[];
  await sign(p, first.find((x) => x.title !== "Offer letter")!.id);
  const v2 = await publish(nda.slug, "I, {{name}}, keep it private, as {{role}}.", true);
  assert.equal((await listed(o, r1.body.id)).state, "withdrawn");
  assert.deepEqual((await as(p)("GET", "/me/papers")).body.papers.filter((x: { signedAt: string | null }) => !x.signedAt), []);
  const v = await voided(r1.body.id);
  assert.deepEqual([v!.actorId, v!.reason, (v!.data as { why: string }).why], [o.me.id, "Fill in {{role}}.", "paperChanged"]);

  // Open, and any new version that adds {{role}}: the same.
  const q = await join();
  const r2 = await fieldsless(q.phone, [v2.id]);
  assert.equal(r2.status, 400); // asked with no role, while it has {{role}}: refused at the invite
  const r3 = await fieldsless(q.phone, [offer.id]);
  assert.equal(r3.status, 201, JSON.stringify(r3.body));
  assert.equal((await accept(q, r3.body.id)).status, 200);
  await publish(offer.slug, "Welcome, {{name}}, as {{role}}.", false);
  assert.equal((await listed(o, r3.body.id)).state, "withdrawn");
  assert.equal(((await voided(r3.body.id))!.data as { why: string }).why, "paperChanged");
});

test("two invites that reached one account before it had both contacts: only one is accepted", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const p = await join();
  const email = "two.ways@example.com";
  await t.db.update(users).set({ email, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, p.me.id));
  const byEmail = await invited(o, email, [t.roles.people]);
  const num = digits(); // nobody's number yet
  const byPhone = await invited(o, num, [t.roles.queues]);
  await t.db.update(users).set({ phone: `+91${num}` }).where(eq(users.id, p.me.id)); // now theirs
  assert.equal((await accept(p, byEmail)).status, 200);
  const r = await accept(p, byPhone);
  assert.deepEqual([r.status, r.body.error], [409, "invited"]);
  // Declined, the other one can be.
  assert.equal((await as(p)("POST", `/me/staff-invite/${byEmail}/decline`)).status, 204);
  assert.equal((await accept(p, byPhone)).status, 200);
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
  assert.equal((await as(p)("GET", "/me/papers")).body.papers.length, 0); // nor in My papers, so Galaxy's sign-in stays shut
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
  // Not voided on its own: its invite would wait for it for good.
  const lone = await as(b)("POST", `/galaxy/signatures/${paper}/void`, { reason: "Wrong paper" });
  assert.deepEqual([lone.status, lone.body.error], [409, "invitePaper"]);
  assert.equal((await listed(o, id)).contact, p.phone); // in full while it's open
  assert.equal((await as(p)("POST", `/galaxy/staff/invites/${id}/withdraw`, { reason: "Not me" })).status, 404); // no Staff
  assert.equal((await as(b)("POST", `/galaxy/staff/invites/${id}/withdraw`, { reason: "Hired elsewhere" })).status, 204);
  assert.equal((await listed(o, id)).contact, `+91 ••••••${p.phone.slice(-4)}`); // masked once it isn't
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
  assert.deepEqual(rows.map((r) => [r.contact, r.endReason, r.reason, r.papers.map((x) => x.fields)]), [
    ["deleted", "deleted", "", [{}]],
    ["deleted", "deleted", "", [{}]],
  ]); // nor what was typed about them
  assert.ok(rows.every((r) => r.papers[0]!.documentId));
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
  assert.deepEqual(await code(invite(q, p.phone, [t.roles.people], [doc.id])), [404, "notFound"]); // People isn't Staff
  const r = await join();
  await t.db.update(users).set({ review: "orbit" }).where(eq(users.id, r.me.id));
  assert.deepEqual(await code(invite(a, r.phone, [t.roles.people])), [409, "reviewAccount"]);
  assert.deepEqual(await code(invite(a, "+14155550100", [t.roles.people])), [400, "abroad"]);
  assert.equal((await invite(a, p.phone, [])).status, 400); // at least one role
  assert.equal((await invite(a, p.phone, [t.roles.people], [])).status, 400); // and one paper (owner's Q4: new invites always sign first)

  // Every role it gives held already: refused; one more than they hold: fine.
  await t.db.insert(staffGrants).values({ userId: p.me.id, roleId: t.roles.people, addedBy: o.me.id, addedAt: new Date(t.now()), startsAt: new Date(t.now()) });
  assert.deepEqual(await code(invite(a, p.phone, [t.roles.people])), [409, "hasRoles"]);
  const [retired] = await t.db.insert(staffRoles).values({ name: "Old desk", permissions: ["payments"], endedAt: new Date(t.now()) }).returning();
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
  // And per account: not a second one to its email.
  await t.db.update(users).set({ email: "riya.second@example.com", emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, p.me.id));
  assert.deepEqual(await code(invite(o, "riya.second@example.com", [t.roles.money])), [409, "invited"]);

  // Q4: someone on staff isn't held back by papers; their roles stand while the new one waits on its paper.
  assert.equal((await accept(p, id)).status, 200);
  assert.deepEqual((await me(p)).staff.features, ["people"]);
  const [g] = await t.db.select().from(staffGrants).where(and(eq(staffGrants.userId, p.me.id), eq(staffGrants.roleId, t.roles.money)));
  assert.equal(g, undefined);
});

test("an invite paper voided and not asked again never lets an earlier signature start access", async () => {
  // The NDA signed earlier through a direct ask; the invite asks it again with an Offer. The last signature (the Offer)
  // is in flight across the lapse while an NDA wording fix is published: the invite's NDA is voided and, the invite
  // lapsed by then, not asked again. The Offer still commits, and nothing starts.
  const o = await join("Asha Owner");
  await makeOwner(o);
  const nda = await published(o);
  const offer = await published(o, "Welcome, {{name}}.", "Offer letter");
  const p = await join();
  const direct = await as(o)("POST", "/galaxy/signatures", { documentId: nda.id, userId: p.me.id, fields: { role: "Intern" } });
  assert.equal(direct.status, 201);
  await sign(p, direct.body.id);
  const id = await invited(o, p.phone, [t.roles.people], [nda.id, offer.id]);
  assert.equal((await accept(p, id)).status, 200);
  const offerPaper = ((await mine(p)).papers as { id: string; title: string }[]).find((x) => x.title === "Offer letter")!.id;
  assert.equal((await as(o)("PUT", `/galaxy/documents/${nda.slug}`, { title: "Non-disclosure agreement", body: "I, {{name}}, will keep Orbit's work private, as {{role}}. Typo fixed." })).status, 200);
  const [inv] = await t.db.select().from(staffInvites).where(eq(staffInvites.id, id));
  t.tick(inv!.invitedAt.getTime() + 14 * DAY - t.now() - 5_000); // 5 s before it lapses
  assert.equal((await as(p)("POST", `/me/papers/${offerPaper}/code`)).status, 200);
  let signing!: ReturnType<typeof t.call>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(signatures).where(eq(signatures.id, offerPaper)).for("update");
    signing = as(p)("POST", `/me/papers/${offerPaper}`, { name: "Riya Kapoor", code: t.lastCode(p.phone) });
    await lockWait();
    t.tick(10_000); // lapsed now
    const pub = await as(o)("POST", `/galaxy/documents/${nda.slug}/publish`, { resign: false });
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
  });
  assert.equal((await signing).status, 200);
  const [after] = await t.db.select().from(staffInvites).where(eq(staffInvites.id, id));
  assert.equal(after!.signedAt, null);
  assert.equal((await grantsOf(p)).length, 0);
});

test("two Accepts at once for one account: one wins", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  for (let i = 0; i < 6; i++) {
    const p = await join();
    const email = `both.at.once${i}@example.com`;
    await t.db.update(users).set({ email, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, p.me.id));
    const a = await invited(o, email, [t.roles.people]);
    const num = digits();
    const b = await invited(o, num, [t.roles.queues]);
    await t.db.update(users).set({ phone: `+91${num}` }).where(eq(users.id, p.me.id));
    const [x, y] = await Promise.all([accept(p, a), accept(p, b)]);
    assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  }
});

test("Onboarding shows the invite accepted and under way, not a newer one", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const p = await join();
  const email = "shown.first@example.com";
  await t.db.update(users).set({ email, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, p.me.id));
  const byEmail = await invited(o, email, [t.roles.people]);
  t.tick(1000);
  const num = digits();
  await invited(o, num, [t.roles.queues]);
  await t.db.update(users).set({ phone: `+91${num}` }).where(eq(users.id, p.me.id));
  assert.equal((await accept(p, byEmail)).status, 200);
  const shown = await mine(p);
  assert.equal(shown.id, byEmail);
  assert.equal(shown.state, "accepted");
});

// Roles get split and retired after someone joins (owner, 8 Dec 2026). A signed invite then shows the roles they hold now,
// and stays active while they hold any, whichever invite or grant gave it; never a retired role.
test("a signed invite shows the person's roles as they are now", async () => {
  const o = await join("Asha Owner");
  await makeOwner(o);
  const make = async (name: string, permissions: string[]) => {
    const r = await as(o)("POST", "/galaxy/staff/roles", { name, permissions, reason: "Roles by segment" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  const old = await make("Everything desk", ["users", "careers"]);
  const p = await join();
  const id = await invited(o, p.phone, [old]);
  await onboard(p, id);
  const shown = async () => {
    const i = (await as(o)("GET", "/galaxy/staff/invites")).body.find((x: { id: string }) => x.id === id);
    return [i.state, i.roles.map((r: { name: string }) => r.name)];
  };
  assert.deepEqual(await shown(), ["active", ["Everything desk"]]);

  // Split into two segments: given directly, the old role taken away and retired.
  const hiring = await make("Hiring desk", ["careers"]), accounts = await make("Accounts desk", ["users"]);
  assert.equal((await as(o)("POST", "/galaxy/staff/grants", { userId: p.me.id, roleIds: [hiring, accounts], reason: "Roles by segment" })).status, 201);
  const [g] = (await grantsOf(p)).filter((x) => x.roleId === old);
  assert.equal((await as(o)("DELETE", `/galaxy/staff/grants/${g!.id}`, { reason: "Roles by segment" })).status, 204);
  assert.equal((await as(o)("PATCH", `/galaxy/staff/roles/${old}`, { retire: true, reason: "Roles by segment" })).status, 200);
  assert.deepEqual(await shown(), ["active", ["Accounts desk", "Hiring desk"]]);
  assert.deepEqual([(await mine(p)).state, (await mine(p)).roles], ["active", ["Accounts desk", "Hiring desk"]]);

  // Nothing left: ended, with no roles.
  for (const x of await grantsOf(p)) if (!x.endedAt) assert.equal((await as(o)("DELETE", `/galaxy/staff/grants/${x.id}`, { reason: "Left Orbit" })).status, 204);
  assert.deepEqual(await shown(), ["ended", []]);
});
