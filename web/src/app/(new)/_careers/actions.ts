"use server";

import { Apply, applyFields, RESUME_MAX_BYTES } from "@orbit/contract";
import { call } from "../../call";
import { curly } from "../../words";
import { AWAY, type Blank, BLANKS, type Sent, TOO_BIG, TYPED } from "./says";

// One application (API: POST /public/openings/:slug/apply), checked here first so a mistyped field is said at once
// instead of after the upload; the API checks it all again, the PDF's own bytes too.

// A link typed without https:// gets it, so "linkedin.com/in/you" works.
const withScheme = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && !/^https?:\/\//i.test(s) ? `https://${s}` : s;
};

export async function apply(slug: string, _: Sent, data: FormData): Promise<Sent> {
  const fields = applyFields((k) => (k === "linkedin" || k === "link" ? withScheme(data.get(k)) : data.get(k)));
  const r = Apply.safeParse(fields);
  if (!r.success) {
    const at = r.error.issues.map((i) => i.path[0]);
    const blank = BLANKS.find((b): b is Blank => at.includes(b)); // in the letter's order, not the schema's
    return blank ? { bad: { blank } } : { why: `Check what you typed and try again. ${TYPED}` };
  }
  const resume = data.get("resume");
  if (!(resume instanceof File) || !resume.size) return { bad: { blank: "resume" } };
  if (resume.size > RESUME_MAX_BYTES) return { bad: { blank: "resume", says: TOO_BIG } };
  // The one box: consent to keep the details for this role, as the Privacy Policy says.
  if (data.get("agree") !== "on") return { bad: { blank: "agree" } };

  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, String(v));
  body.set("resume", resume, "resume.pdf");
  body.set("turnstile", String(data.get("turnstile") ?? ""));
  body.set("view", String(data.get("view") ?? "").slice(0, 36)); // the page view, for the visit log only
  const sent = await call(`/public/openings/${encodeURIComponent(slug)}/apply`, body);
  if (sent.ok) return { done: { name: r.data.name.split(/\s+/)[0]!, email: r.data.email } };
  if (sent.code === "notFound") return { closed: true };
  if (sent.code === "notPdf") return { bad: { blank: "resume" } };
  if (sent.code === "tooBig") return { bad: { blank: "resume", says: TOO_BIG } };
  if (sent.code) return { why: curly(sent.error) };
  // No answer, or none of ours
  return { why: sent.error.startsWith("Can't reach") ? AWAY : `${curly(sent.error)} ${TYPED}` };
}
