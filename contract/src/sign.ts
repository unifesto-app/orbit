import { z } from "zod";
import type { StaffFeature } from "./roles.ts";
import { Text } from "./text.ts";

// Document signing (Galaxy staff plan, PR 7): templates typed in Galaxy, published as numbered versions, and signed
// with a typed name plus a code sent to the signer's verified phone. A signed copy is kept as a PDF (api/src/sign/).

// Who signs a document: staff, or a host's owner. `DOC_FEATURE`: the staff feature that manages each in Galaxy.
export const DOC_AUDIENCES = ["staff", "host"] as const;
export const DocAudience = z.enum(DOC_AUDIENCES);
export type DocAudience = z.infer<typeof DocAudience>;
export const DOC_FEATURE: Record<DocAudience, StaffFeature> = { staff: "staff", host: "hosts" };

// The blanks a template may hold, as {{name}}. Filled when a signature is asked for: name (the person's, or the one
// given), date (that day in India), role (given), host (the host's name; host documents only).
export const PLACEHOLDERS = ["name", "date", "role", "host"] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

export const DOC_TITLE_MAX = 120;
export const DOC_BODY_MAX = 50_000;

// A document's lasting name across its versions, as later code finds it ("host-agreement").
export const DocSlug = z.string().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, digits and single hyphens");
// One line: no line break, tab or other control character, so a value can't forge a line of the signed copy.
const Line = (min: number, max: number) => Text(min, max).refine((s) => !/\p{Cc}/u.test(s), "Keep it to one line");
const title = Line(1, DOC_TITLE_MAX);
// A browser's form sends line breaks as CRLF: kept as LF, so the hash of what was signed doesn't hang on the browser.
const body = Text(1, DOC_BODY_MAX).transform((s) => s.replace(/\r\n?/g, "\n"));

// POST /galaxy/documents: a new document, as its version 1 draft. The audience never changes.
export const NewDocument = z.object({ slug: DocSlug, audience: DocAudience, title, body });
// PUT /galaxy/documents/:slug: the draft's text; a new draft (the next version) when none is open.
export const SaveDocument = z.object({ title, body });
// POST /galaxy/documents/:slug/publish: `resign` true asks everyone to sign this version again; false (a wording fix)
// keeps earlier signatures current.
export const PublishDocument = z.object({ resign: z.boolean() });

// POST /galaxy/signatures: ask one person to sign a filled copy of the latest published version. `hostId` for host
// documents only, and the person must be its owner. `fields.name` replaces the account's name in {{name}}, and
// `fields.host` the host's name in {{host}} (one in Latin letters, for a host named in another script).
export const SignFields = z.object({ name: Line(1, 120).optional(), role: Line(1, 120).optional(), host: Line(1, 120).optional() }).strict();
export type SignFields = z.infer<typeof SignFields>;
export const RequestSignature = z.object({
  documentId: z.uuid(),
  userId: z.uuid(),
  hostId: z.uuid().optional(),
  fields: SignFields.default({}),
});
export type RequestSignature = z.input<typeof RequestSignature>;

// POST /me/papers/:id: the name typed as a signature, and the code sent to the signer's phone.
export const SignPaper = z.object({ name: Line(2, 120), code: z.string().regex(/^\d{6}$/) });
export type SignPaper = z.infer<typeof SignPaper>;

// ---------- Galaxy ----------
export type DocVersion = {
  id: string;
  slug: string;
  audience: DocAudience;
  title: string;
  version: number;
  body: string;
  resign: boolean;
  publishedAt: string | null; // null: the draft
  createdAt: string;
};
// GET /galaxy/documents: each document the person's access opens, by its latest version.
export type DocSummary = { slug: string; audience: DocAudience; title: string; published: number | null; publishedId: string | null; draft: boolean; waiting: number; signed: number };
export type DocList = { documents: DocSummary[] };
export type DocSignature = {
  id: string;
  documentId: string;
  version: number;
  user: { id: string; name: string | null };
  host: { id: string; name: string } | null;
  requestedAt: string;
  signedAt: string | null;
  typedName: string | null;
  voidedAt: string | null;
};
// GET /galaxy/documents/:slug?page=: every version, newest first, and the signatures asked for on any of them, newest
// first, a page at a time.
export type DocDetail = { versions: DocVersion[]; signatures: DocSignature[]; total: number; page: number; pageSize: number };

// ---------- The signer ----------
// GET /me/papers: open and signed, newest first; voided ones are gone.
export type Paper = {
  id: string;
  slug: string;
  audience: DocAudience;
  title: string;
  version: number;
  host: { id: string; name: string } | null;
  body: string;
  requestedAt: string;
  signedAt: string | null;
  typedName: string | null;
};
export type MyPapers = { papers: Paper[] };

// ---------- The host agreement (PR 9) ----------
// Orbit's host agreement: the host document with this slug. A host can ask for payouts once its owner has signed a
// version at or after the latest one published with `resign`; with none published, nothing waits on it.
export const HOST_AGREEMENT = "host-agreement";
// GET /hosts/:id/agreement, for the host's Admins. `paper`: the latest version, filled in for the owner, while the
// host isn't current; only the owner (`owner`) signs it, through POST /me/papers/:id/code and POST /me/papers/:id.
// `signed`: the owner's latest signature for this host.
export type HostAgreement = {
  current: boolean;
  owner: boolean;
  version: number | null; // the latest published; null: none yet
  signed: { version: number; signedAt: string } | null;
  paper: Paper | null;
};
