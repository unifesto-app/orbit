// Documents (Documents3, Document3, DocPublish3; Galaxy's /documents and /documents/[slug]), pure for Node's tests
// (documents.test.ts). Papers typed here, published as numbered versions and signed by staff or a host's owner
// (contract/src/sign.ts, api/src/sign/routes.ts). Staff papers are for holders of Staff, host papers for holders of
// Hosts (DOC_PAGE), as the API and Galaxy have it. GET /galaxy/documents and GET /galaxy/documents/:slug?page= write no
// audit row; a signed copy's PDF does, so it's read only on a tap. Bodies, limits and words are Galaxy's
// (galaxy/src/app/(console)/documents/actions.ts and forms.tsx). The screens are app/(in)/(staff)/documents/ and
// new-document.tsx.
import {
  DOC_AUDIENCES,
  DOC_PAGE,
  type DocAudience,
  type DocDetail,
  DocSlug,
  type DocSignature,
  type DocSummary,
  type DocVersion,
  hasPage,
  PLACEHOLDERS,
  type RequestSignature,
  type Staff,
} from '@orbit/contract';

import { dayOf } from './hosts.ts';
import { timeLabel } from './inbox.ts';
import type { Tone } from './status.ts';

export { DOC_BODY_MAX, DOC_TITLE_MAX } from '@orbit/contract';
export const SLUG_MAX = 60;
export const FIELD_MAX = 120; // a name, role or host's name on the paper

export const AUDIENCE_NAMES: Record<DocAudience, string> = { staff: 'Staff', host: 'Hosts' };

// ---------- Who sees what ----------

/** The audiences this person manages: Staff papers with Staff, host papers with Hosts (DOC_PAGE). */
export const docAudiences = (staff: Staff | null | undefined): DocAudience[] => DOC_AUDIENCES.filter((a) => hasPage(staff, DOC_PAGE[a]));

/** Documents3's chips, one per audience the person manages. */
export const docChips = (staff: Staff | null | undefined) => docAudiences(staff).map((a) => ({ key: a, label: AUDIENCE_NAMES[a] }));

/** The documents under a chip: only that audience, and only when the person manages it (the API filters too). */
export const docsIn = (docs: readonly DocSummary[], chip: string, staff: Staff | null | undefined) =>
  docs.filter((d) => d.audience === chip && hasPage(staff, DOC_PAGE[d.audience]));

/** A list row: "v3 · 2 waiting · 14 signed", and Draft while one is open. */
export function docRow(d: DocSummary) {
  const sub = [d.published ? `v${d.published}` : 'Not published', d.waiting > 0 && `${d.waiting} waiting`, d.signed > 0 && `${d.signed} signed`].filter(Boolean).join(' · ');
  const tag: { text: string; tone: Tone } | undefined = d.draft ? { text: 'Draft', tone: 'act' } : undefined;
  return { title: d.title, sub, tag };
}

// ---------- A new document ----------

export type NewForm = { slug: string; audience: DocAudience | ''; title: string; body: string };

/** A route param or typed short name that the API takes: lowercase letters, digits and single hyphens, up to 60. */
export const slugOk = (s: string) => DocSlug.safeParse(s).success;

/** Save draft on a new document: every field filled, the short name in shape, an audience the person manages. */
export const newOk = (f: NewForm, staff: Staff | null | undefined) =>
  slugOk(f.slug.trim()) && !!f.audience && docAudiences(staff).includes(f.audience) && !!f.title.trim() && !!f.body.trim();

/** POST /galaxy/documents, as Galaxy's createDocument: every field trimmed. */
export const newBody = (f: NewForm) => ({ slug: f.slug.trim(), audience: f.audience, title: f.title.trim(), body: f.body.trim() });

// ---------- One document ----------

/** The page's parts from GET /galaxy/documents/:slug: the newest version, its draft (null when every one is
 * published), the published ones newest first, and the version a save or publish is for. */
export function docPage(d: Pick<DocDetail, 'versions'>) {
  const top = d.versions[0]!; // newest first; the API answers 404 for a document with none
  const draft = top.publishedAt ? null : top;
  const published = d.versions.filter((v) => v.publishedAt);
  return { top, draft, published, latest: published[0] ?? null, next: draft ? draft.version : top.version + 1 };
}

export type Typed = { title: string; body: string };
export const typedOf = (v: DocVersion): Typed => ({ title: v.title, body: v.body });

/** Whether the editor holds text other than the newest version's. */
export const edited = (top: DocVersion, t: Typed) => t.title !== top.title || t.body !== top.body;

/** The editor after a read: what was typed stays (a pull, a refusal, someone else's save); untouched, it shows the
 * newest version's text. */
export const nextTyped = (was: DocVersion | null, t: Typed | null, now: DocVersion): Typed => (was && t && edited(was, t) ? t : typedOf(now));

/** Save draft: a title and text, at least one change. */
export const saveOk = (top: DocVersion, t: Typed) => edited(top, t) && !!t.title.trim() && !!t.body.trim();

/** PUT /galaxy/documents/:slug, as Galaxy's saveDraft. */
export const saveBody = (t: Typed) => ({ title: t.title.trim(), body: t.body.trim() });

/** Publish opens only on a saved draft, so what's published is what's shown. */
export const canPublish = (top: DocVersion, t: Typed) => !top.publishedAt && !edited(top, t);

/** The line under the editor: the version and the blanks each person's copy fills. */
export function draftLine(top: DocVersion) {
  const blanks = PLACEHOLDERS.filter((p) => p !== 'host' || top.audience === 'host').map((p) => `{{${p}}}`).join(', ');
  return `${top.publishedAt ? `Start version ${top.version + 1}` : `Version ${top.version}, draft`} · Blanks ${blanks}`;
}

export type Resign = 'yes' | 'no';

/** POST /galaxy/documents/:slug/publish, as Galaxy's publishDraft: the first version asks nobody again; any later one
 * waits for the choice (null keeps Publish off). */
export const publishBody = (first: boolean, choice: Resign | null): { resign: boolean } | null =>
  first ? { resign: false } : choice ? { resign: choice === 'yes' } : null;

/** Document3's chips: the draft, who was asked (all pages), and the published versions. */
export const docTabs = (total: number, published: number) => [
  { key: 'draft', label: 'Draft' },
  { key: 'signatures', label: 'Signatures', count: total },
  { key: 'versions', label: 'Versions', count: published },
];

/** A published version's lines, Galaxy's words. */
export const versionLines = (v: DocVersion, now: number) => ({
  published: dayOf(v.publishedAt!, now),
  title: v.title,
  again: v.version === 1 ? 'First version' : v.resign ? 'Everyone' : 'Nobody, a wording fix',
});

// ---------- Asking and voiding ----------

export type SigAct = 'pdf' | 'void' | null;

/** One person asked to sign: name, version, host and when; Signed (its PDF on a tap), Voided, or Waiting (Void on a
 * tap). */
export function sigRow(s: DocSignature, now: number) {
  // Signed with its time, as Galaxy's time(); the asked day stays on every row.
  const done = s.signedAt ? `signed ${dayOf(s.signedAt, now)}, ${timeLabel(s.signedAt)} as ${s.typedName ?? ''}`.trim() : s.voidedAt ? `voided ${dayOf(s.voidedAt, now)}` : null;
  const sub = [`v${s.version}`, s.host?.name, `asked ${dayOf(s.requestedAt, now)}`, done].filter(Boolean).join(' · ');
  const tag: { text: string; tone: Tone } = s.signedAt ? { text: 'Signed', tone: 'plain' } : s.voidedAt ? { text: 'Voided', tone: 'plain' } : { text: 'Waiting', tone: 'act' };
  const act: SigAct = s.signedAt ? 'pdf' : s.voidedAt ? null : 'void';
  return { title: s.user.name ?? 'No name yet', sub, tag, act };
}

/** The signed copy, as GET /galaxy/signatures/:id/pdf (each read logged), and the file's fixed name. */
export const pdfPath = (id: string) => `/galaxy/signatures/${encodeURIComponent(id)}/pdf`;
export const PDF_FILE = 'signed-paper.pdf';

/** GET /galaxy/documents/:slug?page=. */
export const detailPath = (slug: string, page = 1) => `/galaxy/documents/${encodeURIComponent(slug)}?page=${page}`;

export type AskForm = { userId: string; hostId: string; name: string; role: string; host: string };
export const emptyAsk: AskForm = { userId: '', hostId: '', name: '', role: '', host: '' };

/** Ask to sign: a user id, and a host id for a host paper (Galaxy's required fields; the API checks the rest). */
export const askOk = (f: AskForm, host: boolean) => !!f.userId.trim() && (!host || !!f.hostId.trim());

/** POST /galaxy/signatures, as Galaxy's askToSign: an empty name, role or host takes the account's or the host's own. */
export function askBody(documentId: string, f: AskForm): RequestSignature {
  const name = f.name.trim(), role = f.role.trim(), host = f.host.trim(), hostId = f.hostId.trim();
  return {
    documentId,
    userId: f.userId.trim(),
    ...(hostId ? { hostId } : {}),
    fields: { ...(name ? { name } : {}), ...(role ? { role } : {}), ...(host ? { host } : {}) },
  };
}

// ---------- The list after a write ----------
// A write on a document page bumps this, and the list (under it in the stack) reads again once, as Galaxy's refresh().
let edits = 0;
const heard = new Set<() => void>();
export const docEdits = {
  get: () => edits,
  bump() {
    edits++;
    for (const f of heard) f();
  },
  listen(f: () => void) {
    heard.add(f);
    return () => void heard.delete(f);
  },
};
