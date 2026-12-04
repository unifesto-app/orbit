import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { StaffFeature } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { auditLog, documents, signatures, staffGrants, users } from "../db/schema.ts";
import { currentOn } from "./routes.ts";

// Document signing (PR 7): templates, asking, signing with a typed name and a phone code, the PDF and its downloads.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
const DAY = 24 * 3600_000;
let n = 0;
const digits = () => `8${String(7_100_000 + ++n * 17).padStart(9, "0")}`;

type P = { access: string; me: { id: string }; phone: string };
const join = async (name = "Riya Kapoor"): Promise<P> => {
  const p = digits();
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  return { ...(s.body as { access: string; me: { id: string } }), phone: `+91${p}` };
};
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const holder = async (feature: StaffFeature, name = "Meera Rao") => {
  const s = await join(name);
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[feature], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
let slugs = 0;
const BODY = "I, {{name}}, will keep Orbit's work private from {{date}}, as {{role}}.";
// A staff document published as version 1.
const published = async (by: P, body = BODY, resign = false) => {
  const slug = `nda-${++slugs}`;
  const made = await as(by)("POST", "/galaxy/documents", { slug, audience: "staff", title: "Non-disclosure agreement", body });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const pub = await as(by)("POST", `/galaxy/documents/${slug}/publish`, { resign });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  return pub.body as { id: string; slug: string; version: number };
};
// A new version of a document, published.
const republish = async (by: P, slug: string, resign: boolean, body = `${BODY} Version ${slugs++}.`) => {
  assert.equal((await as(by)("PUT", `/galaxy/documents/${slug}`, { title: "Non-disclosure agreement", body })).status, 200);
  const pub = await as(by)("POST", `/galaxy/documents/${slug}/publish`, { resign });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  return pub.body as { id: string; version: number };
};
const ask = async (by: P, documentId: string, who: P, extra: object = { fields: { role: "Intern" } }) => {
  const r = await as(by)("POST", "/galaxy/signatures", { documentId, userId: who.me.id, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
};
const code = async (u: P, id: string) => {
  t.tick(31_000);
  const r = await as(u)("POST", `/me/papers/${id}/code`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return t.lastCode(u.phone)!;
};
const sign = async (u: P, id: string, name = "Riya Kapoor") => {
  const r = await as(u)("POST", `/me/papers/${id}`, { name, code: await code(u, id) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const download = async (path: string, u: P) => {
  const res = await t.app.request(path, { headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" } });
  return { status: res.status, headers: res.headers, text: Buffer.from(await res.arrayBuffer()).toString("latin1") };
};
const audits = (action: string) => t.db.select().from(auditLog).where(eq(auditLog.action, action));
const signedKeys = () => t.media.files.keys().filter((k) => k.startsWith("signed/"));

test("templates: a draft is saved, publish fixes it for good, and the next save starts the next version", async () => {
  const s = await holder("staff");
  const made = await as(s)("POST", "/galaxy/documents", { slug: "offer-letter", audience: "staff", title: "Offer letter", body: "Draft one\r\nline two" });
  assert.equal(made.status, 201);
  assert.equal(made.body.version, 1);
  assert.equal(made.body.publishedAt, null);
  assert.equal(made.body.body, "Draft one\nline two"); // CRLF kept as LF
  assert.equal((await as(s)("POST", "/galaxy/documents", { slug: "offer-letter", audience: "staff", title: "Again", body: "x" })).status, 409);
  assert.equal((await as(s)("POST", "/galaxy/documents", { slug: "Offer Letter", audience: "staff", title: "x", body: "x" })).status, 400);

  const saved = await as(s)("PUT", "/galaxy/documents/offer-letter", { title: "Offer letter", body: "Version one text" });
  assert.equal(saved.body.id, made.body.id); // the same draft
  const pub = await as(s)("POST", "/galaxy/documents/offer-letter/publish", { resign: false });
  assert.equal(pub.status, 200);
  assert.ok(pub.body.publishedAt);
  const again = await as(s)("POST", "/galaxy/documents/offer-letter/publish", { resign: true });
  assert.equal(again.status, 409);
  assert.match(again.body.message, /no draft/);

  // A save after publishing never touches version 1: it starts version 2.
  const next = await as(s)("PUT", "/galaxy/documents/offer-letter", { title: "Offer letter, revised", body: "Version two text" });
  assert.equal(next.body.version, 2);
  assert.notEqual(next.body.id, made.body.id);
  const [v1] = await t.db.select().from(documents).where(eq(documents.id, made.body.id));
  assert.equal(v1!.body, "Version one text");
  assert.equal(v1!.title, "Offer letter");
  const detail = await as(s)("GET", "/galaxy/documents/offer-letter");
  assert.deepEqual(detail.body.versions.map((v: { version: number; publishedAt: string | null }) => [v.version, !!v.publishedAt]), [[2, false], [1, true]]);
  const list = await as(s)("GET", "/galaxy/documents");
  assert.deepEqual(list.body.documents.find((d: { slug: string }) => d.slug === "offer-letter"), {
    slug: "offer-letter", audience: "staff", title: "Offer letter, revised", published: 1, publishedId: made.body.id, draft: true, waiting: 0, signed: 0,
  });
  assert.equal((await audits("documents.publish")).filter((a) => (a.data as { slug: string }).slug === "offer-letter").length, 1);
  assert.equal((await audits("documents.save")).filter((a) => (a.data as { slug: string }).slug === "offer-letter").length, 2);
  assert.equal((await as(s)("PUT", "/galaxy/documents/nope", { title: "x", body: "x" })).status, 404);
});

test("publish refuses a character outside WinAnsi, saying which, and a blank Orbit can't fill; pasted punctuation is fine", async () => {
  const s = await holder("staff");
  await as(s)("POST", "/galaxy/documents", { slug: "rules", audience: "staff", title: "House rules", body: "The fee is ₹500." });
  const rupee = await as(s)("POST", "/galaxy/documents/rules/publish", { resign: false });
  assert.equal(rupee.status, 409);
  assert.match(rupee.body.message, /"₹" \(U\+20B9\)/);
  await as(s)("PUT", "/galaxy/documents/rules", { title: "House rules", body: "Hello {{email}}" });
  assert.match((await as(s)("POST", "/galaxy/documents/rules/publish", { resign: false })).body.message, /\{\{email\}\} isn't a blank/);
  await as(s)("PUT", "/galaxy/documents/rules", { title: "House rules", body: "For {{host}}" });
  assert.match((await as(s)("POST", "/galaxy/documents/rules/publish", { resign: false })).body.message, /host documents only/);
  await as(s)("PUT", "/galaxy/documents/rules", { title: "House rules", body: "Hello {{name}" });
  assert.match((await as(s)("POST", "/galaxy/documents/rules/publish", { resign: false })).body.message, /missing a brace/);
  await as(s)("PUT", "/galaxy/documents/rules", { title: "House rules — 2026", body: "It’s “agreed” — {{name}}, café… €5 ™ •" });
  const ok = await as(s)("POST", "/galaxy/documents/rules/publish", { resign: false });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.body, "It’s “agreed” — {{name}}, café… €5 ™ •"); // kept as typed
});

test("staff papers need Staff and host papers need Hosts; anyone else finds nothing", async () => {
  const s = await holder("staff");
  const h = await holder("hosts");
  const q = await holder("queues");
  const doc = await published(s);
  assert.equal((await as(q)("GET", "/galaxy/documents")).status, 404);
  assert.equal((await as(q)("POST", "/galaxy/documents", { slug: "q-doc", audience: "staff", title: "x", body: "x" })).status, 404);

  const refused = await as(h)("POST", "/galaxy/documents", { slug: "h-staff", audience: "staff", title: "x", body: "x" });
  assert.equal(refused.status, 403);
  assert.equal((await as(h)("GET", `/galaxy/documents/${doc.slug}`)).status, 404);
  assert.equal((await as(h)("PUT", `/galaxy/documents/${doc.slug}`, { title: "x", body: "x" })).status, 404);
  assert.equal((await as(h)("POST", `/galaxy/documents/${doc.slug}/publish`, { resign: true })).status, 404);
  assert.equal((await as(h)("POST", "/galaxy/signatures", { documentId: doc.id, userId: h.me.id })).status, 404);
  assert.equal((await as(h)("POST", "/galaxy/documents", { slug: "host-terms", audience: "host", title: "Host terms", body: "{{host}}" })).status, 201);
  assert.ok(!(await as(h)("GET", "/galaxy/documents")).body.documents.some((d: { audience: string }) => d.audience === "staff"));
  assert.ok(!(await as(s)("GET", "/galaxy/documents")).body.documents.some((d: { audience: string }) => d.audience === "host"));
});

test("asking: a filled copy of the latest published version, once, and host papers from the host's owner", async () => {
  const s = await holder("staff");
  const p = await join("Riya Kapoor");
  const doc = await published(s);
  const id = await ask(s, doc.id, p);
  const [row] = await t.db.select().from(signatures).where(eq(signatures.id, id));
  assert.match(row!.body, /^I, Riya Kapoor, will keep Orbit's work private from \d{1,2} [A-Z][a-z]+ 20\d\d, as Intern\.$/);
  assert.equal(row!.bodySha256, createHash("sha256").update(row!.body).digest("hex"));
  assert.equal((await audits("signatures.request")).filter((a) => a.targetUser === p.me.id).length, 1);

  const again = await as(s)("POST", "/galaxy/signatures", { documentId: doc.id, userId: p.me.id, fields: { role: "Intern" } });
  assert.equal(again.body.error, "asked");
  assert.equal((await as(s)("POST", "/galaxy/signatures", { documentId: doc.id, userId: p.me.id })).body.error, "blank"); // {{role}}
  assert.equal((await as(s)("POST", "/galaxy/signatures", { documentId: doc.id, userId: crypto.randomUUID(), fields: { role: "x" } })).body.error, "noPerson");
  const telugu = await as(s)("POST", "/galaxy/signatures", { documentId: doc.id, userId: p.me.id, fields: { role: "Intern", name: "రియా" } });
  assert.equal(telugu.body.error, "unsupported");
  assert.match(telugu.body.message, /U\+0C30/);

  // A newer version is out: the old one can't be asked for.
  const v2 = await republish(s, doc.slug, false);
  assert.equal((await as(s)("POST", "/galaxy/signatures", { documentId: doc.id, userId: p.me.id, fields: { role: "Lead" } })).body.error, "newer");
  await ask(s, v2.id, p, { fields: { role: "Lead" } });
  // A draft can't be asked for.
  const draft = await as(s)("PUT", `/galaxy/documents/${doc.slug}`, { title: "x", body: "draft" });
  assert.equal((await as(s)("POST", "/galaxy/signatures", { documentId: draft.body.id, userId: p.me.id })).body.error, "notPublished");

  // Host papers: for a host, from its owner only.
  const h = await holder("hosts");
  const owner = await join("Asha Owner");
  const host = (await as(owner)("POST", "/hosts", { name: "Jam Circle Sign", kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
  await as(h)("POST", "/galaxy/documents", { slug: "host-agreement", audience: "host", title: "Host agreement", body: "{{host}} agrees, by {{name}}." });
  const ha = (await as(h)("POST", "/galaxy/documents/host-agreement/publish", { resign: false })).body as { id: string };
  assert.equal((await as(h)("POST", "/galaxy/signatures", { documentId: ha.id, userId: p.me.id, hostId: host.id })).body.error, "wrongHost");
  assert.equal((await as(h)("POST", "/galaxy/signatures", { documentId: ha.id, userId: owner.me.id })).body.error, "wrongHost");
  const hid = await ask(h, ha.id, owner, { hostId: host.id });
  const [hrow] = await t.db.select().from(signatures).where(eq(signatures.id, hid));
  assert.equal(hrow!.body, "Jam Circle Sign agrees, by Asha Owner.");
  assert.equal(hrow!.hostId, host.id);
  assert.equal((await as(s)("POST", "/galaxy/signatures", { documentId: v2.id, userId: p.me.id, hostId: host.id, fields: { role: "x" } })).body.error, "wrongHost");
});

test("only the named signer sees a paper, gets its code or signs it", async () => {
  const s = await holder("staff");
  const p = await join(), other = await join("Someone Else");
  const id = await ask(s, (await published(s)).id, p);

  assert.deepEqual((await as(other)("GET", "/me/papers")).body.papers, []);
  assert.equal((await as(other)("GET", `/me/papers/${id}`)).status, 404);
  assert.equal((await as(s)("GET", `/me/papers/${id}`)).status, 404); // the asker too
  t.tick(31_000);
  assert.equal((await as(other)("POST", `/me/papers/${id}/code`)).status, 404);
  assert.equal(t.sent.filter((x) => x.to.kind === "phone" && x.to.e164 === other.phone).length, 1); // the sign-up code only
  const c = await code(p, id);
  assert.equal((await as(other)("POST", `/me/papers/${id}`, { name: "Someone Else", code: c })).status, 404);
  assert.equal((await t.call("GET", "/me/papers")).status, 401);

  const mine = await as(p)("GET", "/me/papers");
  assert.deepEqual(mine.body.papers.map((x: { id: string; signedAt: string | null }) => [x.id, x.signedAt]), [[id, null]]);
  assert.equal((await as(p)("POST", `/me/papers/${id}`, { name: "Riya Kapoor", code: c })).status, 200);
});

test("codes: wrong, expired and reused are refused; sign-in and sign codes never stand in for each other", async () => {
  const s = await holder("staff");
  const p = await join();
  const doc = await published(s);
  const a = await ask(s, doc.id, p);

  const c1 = await code(p, a);
  const wrong = await as(p)("POST", `/me/papers/${a}`, { name: "Riya Kapoor", code: c1 === "000000" ? "000001" : "000000" });
  assert.equal(wrong.body.error, "wrongCode");
  t.tick(11 * 60_000);
  assert.equal((await as(p)("POST", `/me/papers/${a}`, { name: "Riya Kapoor", code: c1 })).body.error, "codeExpired");

  // A sign-in code can't sign, and the try leaves it good for signing in.
  t.tick(31_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p.phone.slice(3) })).status, 200);
  const signIn = t.lastCode(p.phone)!;
  assert.equal((await as(p)("POST", `/me/papers/${a}`, { name: "Riya Kapoor", code: signIn })).body.error, "codeExpired");
  const used = await t.call("POST", "/auth/code/verify", { to: p.phone.slice(3), code: signIn, device });
  assert.equal(used.status, 200); // the code held; this device is new to the account, so "Is this you?" comes next
  assert.equal(used.body.step, "confirm");

  // A sign code can't sign in, and the try leaves it good for signing.
  const c2 = await code(p, a);
  const signInTry = await t.call("POST", "/auth/code/verify", { to: p.phone.slice(3), code: c2, device });
  assert.equal(signInTry.status, 400);
  assert.equal(signInTry.body.error, "codeExpired");
  assert.equal((await as(p)("POST", `/me/papers/${a}`, { name: "Riya Kapoor", code: c2 })).status, 200);

  // Used once: it signs nothing else, not even another paper of the same person.
  const b = await ask(s, (await published(s)).id, p);
  assert.equal((await as(p)("POST", `/me/papers/${b}`, { name: "Riya Kapoor", code: c2 })).body.error, "codeExpired");
  assert.equal((await as(p)("POST", `/me/papers/${a}`, { name: "Riya Kapoor", code: c2 })).body.error, "signed");
  assert.equal((await as(p)("POST", `/me/papers/${a}/code`)).body.error, "signed");
  // A name a signed copy can't hold is refused before the code is used.
  const cb = await code(p, b);
  assert.match((await as(p)("POST", `/me/papers/${b}`, { name: "రియా", code: cb })).body.message, /U\+0C30/);
  assert.equal((await as(p)("POST", `/me/papers/${b}`, { name: "Riya Kapoor", code: cb })).status, 200);
});

test("no verified phone: no code and no signing, and the error says so", async () => {
  const s = await holder("staff");
  const p = await join();
  const id = await ask(s, (await published(s)).id, p);
  await t.db.update(users).set({ phoneVerifiedAt: null }).where(eq(users.id, p.me.id));
  t.tick(31_000);
  const r = await as(p)("POST", `/me/papers/${id}/code`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "noPhone");
  assert.match(r.body.message, /verified phone number/);
  assert.equal((await as(p)("POST", `/me/papers/${id}`, { name: "Riya Kapoor", code: "123456" })).body.error, "noPhone");
  assert.equal(t.sent.filter((x) => x.to.kind === "phone" && x.to.e164 === p.phone).length, 1); // the sign-up code only
});

test("signed: the row, a private PDF, the audit line, and downloads for the signer and, logged, the permission", async () => {
  const s = await holder("staff");
  const h = await holder("hosts");
  const p = await join(), other = await join("Someone Else");
  const doc = await published(s, "I, {{name}}, agree it’s “private” — as {{role}}…");
  const id = await ask(s, doc.id, p);
  const paper = await sign(p, id, "Riya K. O’Kapoor");
  assert.equal(paper.typedName, "Riya K. O’Kapoor");
  assert.ok(paper.signedAt);

  const [row] = await t.db.select().from(signatures).where(eq(signatures.id, id));
  assert.equal(row!.phone, p.phone);
  assert.equal(row!.ip, "203.0.113.7");
  assert.match(row!.pdfKey!, new RegExp(`^signed/${p.me.id}/[\\w-]{22}\\.pdf$`));
  assert.ok(t.media.files.keys().includes(row!.pdfKey!));
  const [line] = (await audits("signatures.sign")).filter((a) => (a.data as { id: string }).id === id);
  assert.equal(line!.actorId, p.me.id);
  assert.equal((line!.data as { bodySha256: string }).bodySha256, row!.bodySha256);
  // Never served by /media.
  assert.equal((await t.app.request(`/media/${row!.pdfKey}`)).status, 404);

  const own = await download(`/me/papers/${id}/pdf`, p);
  assert.equal(own.status, 200);
  assert.equal(own.headers.get("content-type"), "application/pdf");
  assert.equal(own.headers.get("cache-control"), "private, no-store");
  assert.equal(own.headers.get("content-disposition"), `attachment; filename="${doc.slug}-v1-signed.pdf"`);
  assert.ok(own.text.startsWith("%PDF-"));
  // The text as WinAnsi bytes (read here as Latin-1, so 0x92 is "\x92"), and its hash over the UTF-8 text as shown.
  assert.ok(own.text.includes("(Typed name:    Riya K. O\x92Kapoor) Tj"));
  assert.ok(own.text.includes("(I, Riya Kapoor, agree it\x92s \x93private\x94 \x97 as Intern\x85) Tj"));
  assert.equal(row!.bodySha256, createHash("sha256").update("I, Riya Kapoor, agree it’s “private” — as Intern…", "utf8").digest("hex"));
  assert.ok(own.text.includes("(Version 1) Tj"));
  assert.ok(own.text.includes(`Text SHA-256:  ${row!.bodySha256}`));
  assert.equal((await download(`/me/papers/${id}/pdf`, other)).status, 404);

  // Galaxy: refused without Staff, and nothing logged; with it, the file and an audit line.
  const before = (await audits("signatures.pdf")).length;
  assert.equal((await download(`/galaxy/signatures/${id}/pdf`, h)).status, 404);
  assert.equal((await download(`/galaxy/signatures/${id}/pdf`, p)).status, 404);
  assert.equal((await audits("signatures.pdf")).length, before);
  const staffCopy = await download(`/galaxy/signatures/${id}/pdf`, s);
  assert.equal(staffCopy.status, 200);
  assert.equal(staffCopy.text, own.text);
  const logged = await t.db.select().from(auditLog).where(and(eq(auditLog.action, "signatures.pdf"), eq(auditLog.actorId, s.me.id)));
  assert.deepEqual(logged.map((a) => [a.targetUser, (a.data as { id: string }).id]), [[p.me.id, id]]);

  // Signed papers are kept: no void.
  assert.equal((await as(s)("POST", `/galaxy/signatures/${id}/void`, { reason: "Asked by mistake" })).body.error, "signed");
  const detail = await as(s)("GET", `/galaxy/documents/${doc.slug}`);
  assert.equal(detail.body.signatures[0].typedName, "Riya K. O’Kapoor");
  assert.equal(detail.body.signatures[0].user.name, "Riya Kapoor");
  assert.equal((await as(s)("GET", "/galaxy/documents")).body.documents.find((d: { slug: string }) => d.slug === doc.slug).signed, 1);
});

test("void: an open request is withdrawn with a reason, and the signer no longer sees it", async () => {
  const s = await holder("staff");
  const p = await join();
  const doc = await published(s);
  const id = await ask(s, doc.id, p);
  assert.equal((await as(s)("POST", `/galaxy/signatures/${id}/void`, { reason: "x" })).status, 400); // a reason is 3 or more
  assert.equal((await as(s)("POST", `/galaxy/signatures/${id}/void`, { reason: "Wrong role on it" })).status, 204);
  assert.deepEqual((await as(p)("GET", "/me/papers")).body.papers, []);
  t.tick(31_000);
  assert.equal((await as(p)("POST", `/me/papers/${id}/code`)).status, 404);
  assert.equal((await as(s)("POST", `/galaxy/signatures/${id}/void`, { reason: "Again please" })).status, 404);
  const [line] = (await audits("signatures.void")).filter((a) => (a.data as { id: string }).id === id);
  assert.equal(line!.reason, "Wrong role on it");
  await ask(s, doc.id, p); // asked again, afresh
});

test("resign: a wording fix keeps signers current, a resign version asks again (currentOn)", async () => {
  const s = await holder("staff");
  const p = await join(), q = await join("Not Signed");
  const doc = await published(s);
  assert.equal(await currentOn(t.db, doc.slug, p.me.id), false);
  await sign(p, await ask(s, doc.id, p));
  assert.equal(await currentOn(t.db, doc.slug, p.me.id), true);
  assert.equal(await currentOn(t.db, doc.slug, q.me.id), false);

  await republish(s, doc.slug, false); // version 2, a wording fix
  assert.equal(await currentOn(t.db, doc.slug, p.me.id), true);
  const v3 = await republish(s, doc.slug, true); // version 3: everyone signs again
  assert.equal(await currentOn(t.db, doc.slug, p.me.id), false);
  await sign(p, await ask(s, v3.id, p));
  assert.equal(await currentOn(t.db, doc.slug, p.me.id), true);
  await republish(s, doc.slug, false); // version 4, a wording fix after it
  assert.equal(await currentOn(t.db, doc.slug, p.me.id), true);

  // For a host: only a signature for that host counts.
  const h = await holder("hosts");
  const owner = await join("Asha Owner");
  const host = (await as(owner)("POST", "/hosts", { name: "Jam Circle Current", kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
  const other = (await as(owner)("POST", "/hosts", { name: "Jam Circle Other", kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
  await as(h)("POST", "/galaxy/documents", { slug: "host-current", audience: "host", title: "Host agreement", body: "{{host}}" });
  const ha = (await as(h)("POST", "/galaxy/documents/host-current/publish", { resign: false })).body as { id: string };
  await sign(owner, await ask(h, ha.id, owner, { hostId: host.id }), "Asha Owner");
  assert.equal(await currentOn(t.db, "host-current", owner.me.id, host.id), true);
  assert.equal(await currentOn(t.db, "host-current", owner.me.id, other.id), false);
});

test("a failed write removes the uploaded PDF, and the code it used is spent", async () => {
  const s = await holder("staff");
  const p = await join();
  const id = await ask(s, (await published(s)).id, p);
  const before = signedKeys();
  await t.db.execute(sql`create function fail_sign() returns trigger language plpgsql as $$ begin raise exception 'write failed'; end $$`);
  await t.db.execute(sql`create trigger fail_sign before update on signatures for each row when (new.signed_at is not null) execute function fail_sign()`);
  const c = await code(p, id);
  const r = await as(p)("POST", `/me/papers/${id}`, { name: "Riya Kapoor", code: c });
  await t.db.execute(sql`drop trigger fail_sign on signatures; drop function fail_sign()`);
  assert.equal(r.status, 500);
  assert.deepEqual(signedKeys(), before);
  const [row] = await t.db.select().from(signatures).where(eq(signatures.id, id));
  assert.equal(row!.signedAt, null);
  assert.equal((await as(p)("POST", `/me/papers/${id}`, { name: "Riya Kapoor", code: c })).body.error, "codeExpired");
  await sign(p, id);
  assert.equal(signedKeys().length, before.length + 1);
});
