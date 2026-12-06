import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  DOC_AUDIENCES,
  DOC_FEATURE,
  type DocAudience,
  type DocDetail,
  type DocList,
  type DocVersion,
  HOST_AGREEMENT,
  type HostAgreement,
  type MyPapers,
  NewDocument,
  type Paper,
  PublishDocument,
  RequestSignature,
  SaveDocument,
  type SignFields,
  SignPaper,
  StaffReason,
} from "@orbit/contract";
import type { Deps } from "../auth/routes.ts";
import { checkCode, OPEN, RESEND_AFTER, sendCode } from "../auth/codes.ts";
import { isReview } from "../auth/review.ts";
import type { User } from "../auth/sessions.ts";
import type { Db } from "../db/index.ts";
import { auditLog, documents, hosts, signatures, staffInvites, users } from "../db/schema.ts";
import { fail, invalid, ipOf, isUuid, listPage, parse, signedIn, taken, type Tx } from "../http.ts";
import { tellWaiting } from "../broadcasts.ts";
import { endInvite, inviteStillOpen, onHost, papersDone, requireFeature, type StaffEnv, teamOf } from "../roles/access.ts";
import { holds, inviteOpen } from "../roles/rules.ts";
import { signedPdf } from "./pdf.ts";
import { askIssue, fill, isCurrent, istDay, notWinAnsi, publishIssue } from "./rules.ts";

// Document signing (Galaxy staff plan, PR 7; contract/src/sign.ts). Galaxy types templates, publishes numbered
// versions and asks people to sign a filled copy; the signer reads it, gets a code on their verified phone, and signs
// with their typed name. The signed PDF goes to the private bucket under signed/, never under /media, and is read only
// by its signer and, audit-logged, by holders of the feature that owns the document (DOC_FEATURE).

type Doc = typeof documents.$inferSelect;
type Sig = typeof signatures.$inferSelect;

// A sign code is kept under its own scope, per paper (auth/codes.ts): it never signs anyone in, a sign-in code never
// signs, and one paper's code never signs another.
const scopeOf = (id: string) => `sign:${id}:`;
const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const noPhone = (c: Context) =>
  fail(c, 409, "noPhone", "Signing needs a verified phone number on your account, for the code. Add one in the Orbit app, then try again.");
const notSetUp = (c: Context) => fail(c, 503, "notSetUp", "Signing isn't set up on this server yet.");
const ownHost = (c: Context) =>
  fail(c, 403, "ownHost", "Staff never act on a host they're on, invited to or left in the last 30 days. Ask another staff member with this access.");
const phoneOf = (u: User) => (u.phone && u.phoneVerifiedAt ? u.phone : null);

const versionOf = (d: Doc): DocVersion => ({
  id: d.id,
  slug: d.slug,
  audience: d.audience,
  title: d.title,
  version: d.version,
  body: d.body,
  resign: d.resign,
  publishedAt: d.publishedAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
});
const paperOf = (s: Sig, d: Doc, hostName: string | null): Paper => ({
  id: s.id,
  slug: d.slug,
  audience: d.audience,
  title: d.title,
  version: d.version,
  host: s.hostId ? { id: s.hostId, name: hostName ?? "" } : null,
  body: s.body,
  requestedAt: s.requestedAt.toISOString(),
  signedAt: s.signedAt?.toISOString() ?? null,
  typedName: s.typedName,
});

// Asking one person to sign the latest published version, filled in for them, with its audit line, in the caller's
// transaction: POST /galaxy/signatures, staff onboarding's invites (PR 8), and publishing, which asks again on the new
// version (`replaces`: the request it voided; `actor`: the publisher, for the audit line, while `by` stays the asker).
// `may`: whether the asker manages this audience. An error is [status, code, message].
export async function askToSign(
  tx: Tx,
  b: { documentId: string; userId: string; hostId?: string; fields?: SignFields; by: string; at: Date; inviteId?: string; replaces?: string; actor?: string },
  may: (a: DocAudience) => boolean,
): Promise<{ id: string } | { error: [400 | 404 | 409, string, string] }> {
  // Shared with other asks, but a publish (which locks every version of the slug) waits for this ask to land, so it
  // asks this request again; an ask that comes during a publish waits for it, then finds a newer version.
  const [doc] = await tx.select().from(documents).where(eq(documents.id, b.documentId)).for("share");
  if (!doc || !may(doc.audience)) return { error: [404, "notFound", "There's nothing here."] };
  if (!doc.publishedAt) return { error: [409, "notPublished", "Publish this version before asking anyone to sign it."] };
  const [newer] = await tx
    .select({ version: documents.version })
    .from(documents)
    .where(and(eq(documents.slug, doc.slug), isNotNull(documents.publishedAt)))
    .orderBy(desc(documents.version))
    .limit(1);
  if (newer!.version !== doc.version) return { error: [409, "newer", `Version ${newer!.version} is out. Ask them to sign that one.`] };
  const [person] = await tx.select().from(users).where(and(eq(users.id, b.userId), isNull(users.deletedAt)));
  if (!person) return { error: [404, "noPerson", "No account has that id. Copy it from their page in Users."] };
  // Nobody is asked while their account waits to be deleted: the paper would outlive it with their name on it.
  if (person.deletionDueAt) return { error: [409, "leaving", "Their account is set to be deleted. Ask again if they keep it."] };
  const [host] = b.hostId ? await tx.select().from(hosts).where(eq(hosts.id, b.hostId)) : [];
  const no = askIssue(doc.audience, b.userId, b.hostId, host ?? null);
  if (no) return { error: [400, "wrongHost", no] };
  const filled = fill(doc.body, { name: b.fields?.name ?? person.name ?? undefined, date: istDay(b.at.getTime()), role: b.fields?.role, host: b.fields?.host ?? host?.name });
  if ("missing" in filled)
    return { error: [400, "blank", filled.missing.includes("name") ? "They have no name on their account yet. Give the name to put on the paper." : `Fill in {{${filled.missing[0]}}}.`] };
  const bad = notWinAnsi(filled.body);
  if (bad) return { error: [400, "unsupported", `Filled in, the text has ${bad}, which a signed copy can't hold yet. Give the name, role or host's name in Latin letters.`] };
  // A staff invite's paper only while the invite is open: one withdrawn, declined or lapsed meanwhile takes no more.
  if (b.inviteId && !(await inviteStillOpen(tx, b.inviteId, b.at))) return { error: [409, "inviteEnded", "Their staff invite has ended."] };
  // One open request per person, version and host (the index signatures_one_open): one already there, or asked at the
  // same moment (this insert waits for it), and nothing is written.
  const [row] = await tx
    .insert(signatures)
    .values({ documentId: doc.id, userId: b.userId, hostId: b.hostId ?? null, inviteId: b.inviteId ?? null, fields: b.fields ?? {}, body: filled.body, bodySha256: sha256(filled.body), requestedBy: b.by, requestedAt: b.at })
    .onConflictDoNothing()
    .returning({ id: signatures.id });
  if (!row) return { error: [409, "asked", "They already have this version to sign."] };
  await tx.insert(auditLog).values({
    actorId: b.actor ?? b.by,
    action: "signatures.request",
    targetUser: b.userId,
    targetHost: b.hostId ?? null,
    data: { id: row.id, slug: doc.slug, version: doc.version, ...(b.replaces ? { replaces: b.replaces } : {}) },
    at: b.at,
  });
  return { id: row.id };
}

// Whether the person is current on a document (rules.ts, isCurrent), for that host when given: staff onboarding (PR 8)
// and the host agreement's gate (PR 9).
export async function currentOn(db: Db | Tx, slug: string, userId: string, hostId?: string) {
  const published = await db
    .select({ version: documents.version, resign: documents.resign })
    .from(documents)
    .where(and(eq(documents.slug, slug), isNotNull(documents.publishedAt)));
  const signed = await db
    .select({ version: documents.version })
    .from(signatures)
    .innerJoin(documents, eq(documents.id, signatures.documentId))
    .where(and(eq(documents.slug, slug), eq(signatures.userId, userId), hostId ? eq(signatures.hostId, hostId) : undefined, isNotNull(signatures.signedAt), isNull(signatures.voidedAt)));
  return isCurrent(published, signed.map((s) => s.version));
}

// Orbit's host agreement for a host (PR 9): its latest published version (null: none yet, so nothing waits on it), the
// owner's latest signature for this host, and whether that keeps the host current (isCurrent). A new owner signs anew.
export async function agreementOf(db: Db | Tx, host: { id: string; ownerId: string }) {
  // Every payout ask and banner reads this: the versions without their text.
  const published = await db
    .select({ id: documents.id, version: documents.version, resign: documents.resign })
    .from(documents)
    .where(and(eq(documents.slug, HOST_AGREEMENT), eq(documents.audience, "host"), isNotNull(documents.publishedAt)))
    .orderBy(desc(documents.version));
  if (!published.length) return { latest: null, signed: null, current: true };
  const [signed] = await db
    .select({ id: signatures.id, version: documents.version, signedAt: signatures.signedAt })
    .from(signatures)
    .innerJoin(documents, eq(documents.id, signatures.documentId))
    .where(and(eq(documents.slug, HOST_AGREEMENT), eq(signatures.userId, host.ownerId), eq(signatures.hostId, host.id), isNotNull(signatures.signedAt), isNull(signatures.voidedAt)))
    .orderBy(desc(documents.version))
    .limit(1);
  return { latest: published[0]!, signed: signed ?? null, current: isCurrent(published, signed ? [signed.version] : []) };
}

// A paper asked to be signed and still waiting: not signed, not voided. Documents' "waiting", and the Dashboard's.
export const UNSIGNED = sql`(${signatures.signedAt} is null and ${signatures.voidedAt} is null)`;

export function signRoutes({ db, store, send, notify, secret, now = Date.now, codes = OPEN, media, review }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const staff = [auth, requireFeature(db, now, "staff", "hosts")] as const;
  // A document's text is up to 50,000 characters, up to 4 bytes each.
  const cap = bodyLimit({ maxSize: 256 * 1024, onError: (c) => fail(c, 413, "tooLarge", "That's too much at once.") });
  const opens = (c: Context<StaffEnv>, a: DocAudience) => holds(c.var.actor, DOC_FEATURE[a]);
  const audit = (tx: Db | Tx, row: Omit<typeof auditLog.$inferInsert, "at">) => tx.insert(auditLog).values({ ...row, at: new Date(now()) });
  // Removing a file nothing will point at. A failure leaves it behind, logged.
  const drop = (key: string) => media!.files.remove(key).catch((e) => console.error(`[sign] couldn't delete ${key}`, e));
  // Whether the request's row points at the file, or can't be read to say it doesn't.
  const keeps = (id: string, key: string) =>
    db.select({ k: signatures.pdfKey }).from(signatures).where(eq(signatures.id, id)).then(([x]) => x?.k === key, () => true);
  const pdf = (c: Context, bytes: Uint8Array, d: Doc) =>
    c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${d.slug}-v${d.version}-signed.pdf"`, // the slug is a-z, 0-9 and hyphens
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    });

  // ---------- Galaxy: templates ----------

  // GET /galaxy/documents: every document the person's access opens, by its newest version.
  app.get("/galaxy/documents", ...staff, async (c) => {
    const mine = DOC_AUDIENCES.filter((a) => opens(c, a));
    const rows = await db
      .select({ id: documents.id, slug: documents.slug, audience: documents.audience, title: documents.title, version: documents.version, publishedAt: documents.publishedAt })
      .from(documents)
      .where(inArray(documents.audience, mine))
      .orderBy(asc(documents.slug), desc(documents.version));
    const tallies = await db
      .select({
        slug: documents.slug,
        signed: count(signatures.signedAt),
        waiting: sql<number>`count(*) filter (where ${UNSIGNED})`.mapWith(Number),
      })
      .from(signatures)
      .innerJoin(documents, eq(documents.id, signatures.documentId))
      .where(inArray(documents.audience, mine))
      .groupBy(documents.slug);
    const list: DocList["documents"] = [];
    for (const d of rows) {
      if (list.at(-1)?.slug === d.slug) continue; // the newest version of each came first
      const all = rows.filter((r) => r.slug === d.slug);
      const t = tallies.find((x) => x.slug === d.slug);
      list.push({
        slug: d.slug,
        audience: d.audience,
        title: d.title,
        published: all.find((r) => r.publishedAt)?.version ?? null,
        publishedId: all.find((r) => r.publishedAt)?.id ?? null, // what a staff invite names (PR 8)
        draft: !d.publishedAt,
        waiting: t?.waiting ?? 0,
        signed: t?.signed ?? 0,
      });
    }
    return c.json({ documents: list } satisfies DocList);
  });

  // GET /galaxy/documents/:slug?page=: every version, newest first, and who was asked to sign each, newest first, a
  // page at a time. The list leaves out each filled copy's text.
  app.get("/galaxy/documents/:slug", ...staff, async (c) => {
    const versions = await db.select().from(documents).where(eq(documents.slug, c.req.param("slug"))).orderBy(desc(documents.version));
    if (!versions.length || !opens(c, versions[0]!.audience)) return nothing(c);
    const { page, limit, offset } = listPage(c);
    const ofSlug = eq(documents.slug, versions[0]!.slug);
    const rows = await db
      .select({
        id: signatures.id,
        documentId: signatures.documentId,
        version: documents.version,
        userId: signatures.userId,
        name: users.name,
        hostId: signatures.hostId,
        hostName: hosts.name,
        requestedAt: signatures.requestedAt,
        signedAt: signatures.signedAt,
        typedName: signatures.typedName,
        voidedAt: signatures.voidedAt,
      })
      .from(signatures)
      .innerJoin(documents, eq(documents.id, signatures.documentId))
      .innerJoin(users, eq(users.id, signatures.userId))
      .leftJoin(hosts, eq(hosts.id, signatures.hostId))
      .where(ofSlug)
      .orderBy(desc(signatures.requestedAt), desc(signatures.id))
      .limit(limit)
      .offset(offset);
    const [total] = await db.select({ n: count() }).from(signatures).innerJoin(documents, eq(documents.id, signatures.documentId)).where(ofSlug);
    const body: DocDetail = {
      versions: versions.map(versionOf),
      signatures: rows.map((s) => ({
        id: s.id,
        documentId: s.documentId,
        version: s.version,
        user: { id: s.userId, name: s.name },
        host: s.hostId ? { id: s.hostId, name: s.hostName ?? "" } : null,
        requestedAt: s.requestedAt.toISOString(),
        signedAt: s.signedAt?.toISOString() ?? null,
        typedName: s.typedName,
        voidedAt: s.voidedAt?.toISOString() ?? null,
      })),
      total: total!.n,
      page,
      pageSize: limit,
    };
    return c.json(body);
  });

  // POST /galaxy/documents: a new document, as its version 1 draft.
  app.post("/galaxy/documents", cap, ...staff, async (c) => {
    const b = await parse(c, NewDocument);
    if (!b) return invalid(c);
    if (!opens(c, b.audience)) return fail(c, 403, "forbidden", b.audience === "staff" ? "Staff documents need Staff access." : "Host documents need Hosts and events access.");
    // Payouts wait on the host document of this name (agreementOf): as a staff document it would hold nothing back, for good.
    if (b.slug === HOST_AGREEMENT && b.audience !== "host") return fail(c, 400, "hostOnly", `"${HOST_AGREEMENT}" is Orbit's host agreement, so it's a host document. Pick Hosts.`);
    try {
      const row = await db.transaction(async (tx) => {
        const [d] = await tx.insert(documents).values({ ...b, version: 1, createdBy: c.var.actor.id, createdAt: new Date(now()) }).returning();
        await audit(tx, { actorId: c.var.actor.id, action: "documents.create", data: { slug: d!.slug, version: 1 } });
        return d!;
      });
      return c.json(versionOf(row), 201);
    } catch (e) {
      if (taken(e)) return fail(c, 409, "taken", "A document already has that name. Pick another.");
      throw e;
    }
  });

  // PUT /galaxy/documents/:slug: saves the draft, or starts the next version's from this text when every version is
  // published. A published version is never changed.
  app.put("/galaxy/documents/:slug", cap, ...staff, async (c) => {
    const b = await parse(c, SaveDocument);
    if (!b) return invalid(c);
    const run = db.transaction(async (tx) => {
      // The newest version, locked: saves and publishes of one document wait for each other.
      const [latest] = await tx.select().from(documents).where(eq(documents.slug, c.req.param("slug"))).orderBy(desc(documents.version)).limit(1).for("update");
      if (!latest || !opens(c, latest.audience)) return null;
      const [row] = latest.publishedAt
        ? await tx.insert(documents).values({ slug: latest.slug, audience: latest.audience, ...b, version: latest.version + 1, createdBy: c.var.actor.id, createdAt: new Date(now()) }).returning()
        : await tx.update(documents).set(b).where(and(eq(documents.id, latest.id), isNull(documents.publishedAt))).returning();
      await audit(tx, { actorId: c.var.actor.id, action: "documents.save", data: { slug: row!.slug, version: row!.version } });
      return row!;
    });
    // Two saves starting the same new version at once: the second finds the first's draft once it reloads.
    const row = await run.catch((e) => (taken(e) ? ("taken" as const) : Promise.reject(e)));
    if (row === "taken") return fail(c, 409, "stale", "Someone saved this document at the same moment. Reload, then save again.");
    return row ? c.json(versionOf(row)) : nothing(c);
  });

  // POST /galaxy/documents/:slug/publish: the draft becomes its version for good, after the checks a signed copy needs.
  app.post("/galaxy/documents/:slug/publish", ...staff, async (c) => {
    const b = await parse(c, PublishDocument);
    if (!b) return invalid(c);
    const r = await db.transaction(async (tx) => {
      // Every version locked, the newest first as a save locks it: an ask on an earlier one (askToSign, for share) lands
      // before the void below, which asks it again, or waits and finds this version out.
      const [latest] = await tx.select().from(documents).where(eq(documents.slug, c.req.param("slug"))).orderBy(desc(documents.version)).for("update");
      if (!latest || !opens(c, latest.audience)) return null;
      if (latest.publishedAt) return "There's no draft to publish. Save a change first.";
      const issue = publishIssue(latest);
      if (issue) return issue;
      const at = new Date(now());
      const [row] = await tx
        .update(documents)
        .set({ publishedAt: at, publishedBy: c.var.actor.id, resign: b.resign })
        .where(and(eq(documents.id, latest.id), isNull(documents.publishedAt)))
        .returning();
      await audit(tx, { actorId: c.var.actor.id, action: "documents.publish", data: { slug: row!.slug, version: row!.version, resign: b.resign } });
      // Nobody signs a version that's been replaced: each open request on an earlier one is voided and asked again on
      // this one, of the same person, for the same host, with the same fields and asker. One that can't be asked again
      // (the account gone, the host changed hands, a new blank nothing fills) is only voided, and its audit line says why.
      // A sign landing meanwhile is kept: the void skips a row signed first, and a sign after it finds it voided.
      // ponytail: one askToSign per open request, about 1 ms each (8,000 in 8 s); a set-based insert if documents come
      // to have tens of thousands waiting.
      const earlier = await tx.select({ id: documents.id, version: documents.version }).from(documents).where(and(eq(documents.slug, row!.slug), lt(documents.version, row!.version)));
      // A staff invite whose paper can't be asked on this version (a new blank its fields don't fill, the account set to
      // be deleted) would wait for good: it ends, withdrawn, so the inviter sees that and can send a new one. Asked
      // already, or no longer open, needs nothing. Its row after the papers', as a sign takes them.
      const ended = async (s: Sig, again: Awaited<ReturnType<typeof askToSign>>) => {
        if (!s.inviteId || !("error" in again) || again.error[1] === "asked" || again.error[1] === "inviteEnded") return;
        const [inv] = await tx.select().from(staffInvites).where(eq(staffInvites.id, s.inviteId)).for("update");
        if (!inv || !inviteOpen(inv, at.getTime())) return;
        await endInvite(tx, inv.id, "withdrawn", c.var.actor.id, at);
        await audit(tx, { actorId: c.var.actor.id, action: "staff.invite.void", targetUser: s.userId, reason: again.error[2], data: { inviteId: inv.id, why: "paperChanged", slug: row!.slug, version: row!.version } });
      };
      const open = await tx
        .update(signatures)
        .set({ voidedAt: at, voidedBy: c.var.actor.id })
        .where(and(inArray(signatures.documentId, earlier.map((d) => d.id)), isNull(signatures.signedAt), isNull(signatures.voidedAt)))
        .returning();
      for (const s of open) {
        const again = await askToSign(
          tx,
          { documentId: row!.id, userId: s.userId, hostId: s.hostId ?? undefined, fields: s.fields, by: s.requestedBy, actor: c.var.actor.id, at, inviteId: s.inviteId ?? undefined, replaces: s.id },
          (a) => opens(c, a),
        );
        const replaced = `Replaced by version ${row!.version}`;
        await audit(tx, {
          actorId: c.var.actor.id,
          action: "signatures.void",
          targetUser: s.userId,
          targetHost: s.hostId,
          reason: "error" in again ? `${replaced}, not asked again: ${again.error[2]}` : replaced,
          data: { id: s.id, slug: row!.slug, version: earlier.find((d) => d.id === s.documentId)!.version, replacedBy: "id" in again ? again.id : null },
        });
        await ended(s, again);
      }
      // A version everyone signs again: a staff invite still being signed asks for it too, as its roles start only once
      // the person is current on every paper (papersDone). A started invite's access never waits on papers (owner's Q4).
      if (b.resign) {
        const signed = await tx
          .select({ s: signatures })
          .from(signatures)
          .innerJoin(staffInvites, eq(staffInvites.id, signatures.inviteId))
          .where(and(inArray(signatures.documentId, earlier.map((d) => d.id)), isNotNull(signatures.signedAt), isNull(staffInvites.endedAt), isNull(staffInvites.signedAt)));
        for (const { s } of signed)
          await ended(s, await askToSign(tx, { documentId: row!.id, userId: s.userId, fields: s.fields, by: s.requestedBy, actor: c.var.actor.id, at, inviteId: s.inviteId!, replaces: s.id }, (a) => opens(c, a)));
      }
      return row!;
    });
    if (!r) return nothing(c);
    if (typeof r === "string") return fail(c, 409, "notPublishable", r);
    return c.json(versionOf(r));
  });

  // ---------- Galaxy: asking, voiding, reading ----------

  // POST /galaxy/signatures: ask one person to sign. A host paper, as every staff action on a host, not by staff on its
  // team (onHost).
  app.post("/galaxy/signatures", ...staff, async (c) => {
    const b = await parse(c, RequestSignature);
    if (!b) return invalid(c);
    if (b.hostId && (await onHost(db, b.hostId, c.var.user, now()))) return ownHost(c);
    const r = await db.transaction((tx) => askToSign(tx, { ...b, by: c.var.actor.id, at: new Date(now()) }, (a) => opens(c, a)));
    if ("error" in r) return fail(c, ...r.error);
    return c.json(r, 201);
  });

  // The request and its document, if the person's access opens it.
  const sigFor = async (c: Context<StaffEnv>) => {
    const id = c.req.param("id")!;
    if (!isUuid(id)) return null;
    const [r] = await db.select({ s: signatures, d: documents }).from(signatures).innerJoin(documents, eq(documents.id, signatures.documentId)).where(eq(signatures.id, id));
    return r && opens(c, r.d.audience) ? r : null;
  };

  // POST /galaxy/signatures/:id/void: withdraw a request nobody has signed. A signed paper is kept.
  app.post("/galaxy/signatures/:id/void", ...staff, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const r = await sigFor(c);
    if (!r || r.s.voidedAt) return nothing(c);
    if (r.s.hostId && (await onHost(db, r.s.hostId, c.var.user, now()))) return ownHost(c);
    if (r.s.signedAt) return fail(c, 409, "signed", "A signed paper is kept. It can't be voided.");
    // Its invite would wait for it for good: the invite is withdrawn instead, and its papers with it.
    if (r.s.inviteId) return fail(c, 409, "invitePaper", "This paper is part of a staff invite. Withdraw the invite in Staff instead.");
    const done = await db.transaction(async (tx) => {
      const at = new Date(now());
      const [row] = await tx
        .update(signatures)
        .set({ voidedAt: at, voidedBy: c.var.actor.id })
        .where(and(eq(signatures.id, r.s.id), isNull(signatures.signedAt), isNull(signatures.voidedAt)))
        .returning({ id: signatures.id });
      if (!row) return false;
      await audit(tx, { actorId: c.var.actor.id, action: "signatures.void", targetUser: r.s.userId, targetHost: r.s.hostId, reason: b.reason, data: { id: r.s.id, slug: r.d.slug, version: r.d.version } });
      return true;
    });
    return done ? c.body(null, 204) : fail(c, 409, "notOpen", "It was signed or voided meanwhile. Reload.");
  });

  // GET /galaxy/signatures/:id/pdf: the signed copy, for holders of the document's feature, a host's not by staff on its
  // team. Each read is logged.
  app.get("/galaxy/signatures/:id/pdf", ...staff, async (c) => {
    const r = await sigFor(c);
    if (r?.s.hostId && (await onHost(db, r.s.hostId, c.var.user, now()))) return ownHost(c);
    const file = r?.s.pdfKey && media ? await media.files.get(r.s.pdfKey) : null;
    if (!r || !file) return nothing(c);
    await audit(db, { actorId: c.var.actor.id, action: "signatures.pdf", targetUser: r.s.userId, targetHost: r.s.hostId, data: { id: r.s.id } });
    return pdf(c, file.bytes, r.d);
  });

  // ---------- The signer ----------

  // The person's own request, not voided: anyone else's is the same 404 as one that doesn't exist.
  const mine = async (c: Context<StaffEnv>) => {
    const id = c.req.param("id")!;
    if (!isUuid(id)) return null;
    const [r] = await db
      .select({ s: signatures, d: documents, hostName: hosts.name })
      .from(signatures)
      .innerJoin(documents, eq(documents.id, signatures.documentId))
      .leftJoin(hosts, eq(hosts.id, signatures.hostId))
      .where(and(eq(signatures.id, id), eq(signatures.userId, c.var.user.id), isNull(signatures.voidedAt)));
    return r ?? null;
  };

  // GET /me/papers: open and signed, newest first. An unsigned paper of a staff invite that ended or lapsed is left out:
  // it starts nothing now (a lapsed invite's papers are never voided).
  app.get("/me/papers", auth, async (c) => {
    const rows = await db
      .select({ s: signatures, d: documents, hostName: hosts.name, inv: staffInvites })
      .from(signatures)
      .innerJoin(documents, eq(documents.id, signatures.documentId))
      .leftJoin(hosts, eq(hosts.id, signatures.hostId))
      .leftJoin(staffInvites, eq(staffInvites.id, signatures.inviteId))
      .where(and(eq(signatures.userId, c.var.user.id), isNull(signatures.voidedAt)))
      .orderBy(desc(signatures.requestedAt));
    const shown = rows.filter((r) => r.s.signedAt || !r.inv || inviteOpen(r.inv, now()));
    return c.json({ papers: shown.map((r) => paperOf(r.s, r.d, r.hostName)) } satisfies MyPapers);
  });

  app.get("/me/papers/:id", auth, async (c) => {
    const r = await mine(c);
    return r ? c.json(paperOf(r.s, r.d, r.hostName)) : nothing(c);
  });

  // POST /me/papers/:id/code: a code on WhatsApp to the account's verified phone, as sign-in sends it, with its limits
  // and daily cap but not the opening gate: signing is for people already in. A review account's phone belongs to
  // nobody (auth/review.ts), so it takes the fixed review code, as at sign-in, and nothing is sent.
  app.post("/me/papers/:id/code", auth, async (c) => {
    const r = await mine(c);
    if (!r) return nothing(c);
    if (r.s.signedAt) return fail(c, 409, "signed", "You've signed this already.");
    const phone = phoneOf(c.var.user);
    if (!phone) return noPhone(c);
    if (!media) return notSetUp(c);
    const fixed = review && isReview(c.var.user) ? review.code : undefined;
    const sent = await sendCode(store, send, secret, { kind: "phone", e164: phone }, ipOf(c), { ...codes, openTo: null }, now(), scopeOf(r.s.id), fixed);
    if (sent.ok) return c.json({ retryIn: RESEND_AFTER, phone: `+91 ••••••${phone.slice(-4)}` });
    switch (sent.error) {
      case "tooSoon":
        return fail(c, 429, "tooSoon", `Wait ${RESEND_AFTER} seconds, then send a new code.`, { retryIn: RESEND_AFTER });
      case "tooMany":
        return fail(c, 429, "tooMany", "Too many codes sent. Try again tomorrow.");
      case "notOpen": // never, with the gate off
      case "paused":
        return fail(c, 503, "paused", "Codes by WhatsApp are paused until midnight. Try again tomorrow.");
      case "notSent":
        if (sent.reason === "refused") return fail(c, 400, "notSent", "We couldn't send a WhatsApp message to your number. Check it's on WhatsApp.");
        return fail(c, 503, "tryLater", "We couldn't send the code just now. Try again in a minute.", { retryIn: 60 });
    }
  });

  // POST /me/papers/:id: sign. The code first, then the PDF into the bucket, then the row and its audit line (with the
  // PDF's SHA-256, tying the file to the row) in one step; if that step fails, the file goes, unless the row has it.
  app.post("/me/papers/:id", auth, async (c) => {
    const b = await parse(c, SignPaper);
    if (!b) return invalid(c);
    const r = await mine(c);
    if (!r) return nothing(c);
    if (r.s.signedAt) return fail(c, 409, "signed", "You've signed this already.");
    // A staff invite's paper starts staff access: not for an account set to be deleted. It also keeps this signing (its
    // paper, then the account, in papersDone) from meeting the deletion run (the account, then its papers): the run
    // takes only accounts this refuses.
    if (r.s.inviteId && c.var.user.deletionDueAt) return fail(c, 409, "leaving", "Your account is set to be deleted. Keep it in the Orbit app, then sign.");
    const bad = notWinAnsi(b.name);
    if (bad) return fail(c, 400, "invalid", `Your name has ${bad}, which a signed copy can't hold yet. Type it in Latin letters.`);
    const u = c.var.user;
    const phone = phoneOf(u);
    if (!phone) return noPhone(c);
    if (!media) return notSetUp(c);
    const ip = ipOf(c);
    const check = await checkCode(store, secret, { kind: "phone", e164: phone }, b.code, ip, scopeOf(r.s.id));
    if (!check.ok) {
      if (check.error === "tooMany") return fail(c, 429, "tooMany", "Too many tries. Wait 15 minutes, then send a new code.");
      if (check.error === "expired") return fail(c, 400, "codeExpired", "That code has expired. Send a new one.");
      return fail(c, 400, "wrongCode", "That code isn't right. Check the latest WhatsApp message.");
    }

    const at = new Date(now());
    const bytes = signedPdf({ id: r.s.id, title: r.d.title, slug: r.d.slug, version: r.d.version, body: r.s.body, sha256: r.s.bodySha256, typedName: b.name, phone, ip, at });
    const key = `signed/${u.id}/${randomBytes(16).toString("base64url")}.pdf`;
    await media.files.put(key, bytes, "application/pdf");
    const row = await db
      .transaction(async (tx) => {
        // A newer version came out since this paper was read: that's the one to sign (publishing asks it anew).
        const [latest] = await tx
          .select({ version: documents.version })
          .from(documents)
          .where(and(eq(documents.slug, r.d.slug), isNotNull(documents.publishedAt)))
          .orderBy(desc(documents.version))
          .limit(1);
        if (latest!.version !== r.d.version) return "newer" as const;
        const [s] = await tx
          .update(signatures)
          .set({ typedName: b.name, phone, ip, userAgent: c.req.header("user-agent")?.slice(0, 500) ?? null, signedAt: at, pdfKey: key })
          .where(and(eq(signatures.id, r.s.id), eq(signatures.userId, u.id), isNull(signatures.signedAt), isNull(signatures.voidedAt)))
          .returning();
        if (!s) return null; // voided, or signed by another request, meanwhile
        const pdfSha256 = createHash("sha256").update(bytes).digest("hex");
        await audit(tx, { actorId: u.id, action: "signatures.sign", targetUser: u.id, targetHost: s.hostId, data: { id: s.id, slug: r.d.slug, version: r.d.version, bodySha256: s.bodySha256, pdfSha256 } });
        // Staff onboarding (PR 8): an invite's last paper starts its roles, in this same step.
        if (s.inviteId) await papersDone(tx, s.inviteId, u.id, at, notify);
        return s;
      })
      .catch(async (e) => {
        // The step may have committed before the error (a connection lost on COMMIT): the file goes only once the row
        // is read and doesn't point at it. Unread, it stays: a stray file costs less than a signed paper without its PDF.
        if (!(await keeps(r.s.id, key))) await drop(key);
        throw e;
      });
    if (row === "newer") {
      await drop(key);
      return fail(c, 409, "newer", "A newer version of this paper is out. Reload to read and sign that one.");
    }
    if (!row) {
      await drop(key);
      return fail(c, 409, "notOpen", "This paper was signed or withdrawn meanwhile. Reload.");
    }
    if (row.inviteId) await tellWaiting(db, notify, u.id, at); // nothing unless they now hold Platform
    return c.json(paperOf(row, r.d, r.hostName));
  });

  // GET /me/papers/:id/pdf: the signer's own signed copy.
  app.get("/me/papers/:id/pdf", auth, async (c) => {
    const r = await mine(c);
    const file = r?.s.pdfKey && media ? await media.files.get(r.s.pdfKey) : null;
    return r && file ? pdf(c, file.bytes, r.d) : nothing(c);
  });

  // ---------- The host agreement (PR 9) ----------

  // GET /hosts/:id/agreement, for the host's Admins. While the host isn't current, the owner's paper for the latest
  // version is asked for on the first read, so Orbit needn't ask each host; its asker (requested_by, which names an
  // account) is whoever opened it, the owner or an Admin, since that read is what asked. Only the owner signs it, as
  // any paper (/me/papers/:id); until then the host can't ask for payouts (payments/host.ts).
  app.get("/hosts/:id/agreement", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    if (t?.mine.role !== "admin") return nothing(c);
    const { host } = t;
    const a = await agreementOf(db, host);
    // The owner's open paper for the latest version: one staff sent (with its own fields, say a name in Latin letters),
    // or one an earlier read asked for. Asked for here only when there's none.
    const paperNow = () =>
      db
        .select({ s: signatures, d: documents })
        .from(signatures)
        .innerJoin(documents, eq(documents.id, signatures.documentId))
        .where(and(eq(signatures.documentId, a.latest!.id), eq(signatures.userId, host.ownerId), eq(signatures.hostId, host.id), isNull(signatures.signedAt), isNull(signatures.voidedAt)));
    let [open] = a.current ? [] : await paperNow();
    if (!a.current && !open) {
      const ask = { documentId: a.latest!.id, userId: host.ownerId, hostId: host.id, fields: { role: "Owner" }, by: c.var.user.id, at: new Date(now()) };
      const r = await db.transaction((tx) => askToSign(tx, ask, (x) => x === "host"));
      [open] = await paperNow(); // also one asked at the same moment (askToSign's "asked")
      const no = !open && ("error" in r ? r.error[1] : "");
      if (no === "leaving")
        return fail(c, 409, "ownerLeaving", "The owner's Orbit account is set to be deleted, so they can't sign the agreement. If they keep their account, open this again.");
      if (no === "blank" || no === "unsupported")
        return fail(c, 409, "cantFill", "The agreement is filled in with the owner's name and the host's name, and a signed copy holds Latin letters only. Ask Orbit support to send it to the owner with both in Latin letters.");
      if (no !== false) return fail(c, 409, "tryAgain", "The agreement changed just now. Open it again.");
    }
    return c.json({
      current: a.current,
      owner: host.ownerId === c.var.user.id,
      version: a.latest?.version ?? null,
      signed: a.signed && { version: a.signed.version, signedAt: a.signed.signedAt!.toISOString() },
      paper: open ? paperOf(open.s, open.d, host.name) : null,
    } satisfies HostAgreement);
  });

  return app;
}
