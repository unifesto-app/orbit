"use server";

import type { DocVersion } from "@orbit/contract";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { galaxy } from "../../../api";
import type { Done } from "../actions";

// Documents' changes (API: /galaxy/documents and /galaxy/signatures, api/src/sign/routes.ts). The API checks the
// feature, every field, the characters a signed copy can hold and the blanks; this only reads the form.

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const path = (f: FormData, k: string) => encodeURIComponent(text(f, k));

async function run(method: "POST" | "PUT", url: string, body: unknown): Promise<Done> {
  const r = await galaxy(method, url, body);
  if (!r.ok) return { error: r.error.message };
  refresh();
  return { ok: Date.now() };
}

// A new document's version 1 draft, then its page.
export async function createDocument(_: Done, f: FormData): Promise<Done> {
  const r = await galaxy<DocVersion>("POST", "/galaxy/documents", { slug: text(f, "slug"), audience: text(f, "audience"), title: text(f, "title"), body: text(f, "body") });
  if (!r.ok) return { error: r.error.message };
  redirect(`/documents/${r.data.slug}`);
}

// The draft, or the next version's when every one is published.
export async function saveDraft(_: Done, f: FormData) {
  return run("PUT", `/galaxy/documents/${path(f, "slug")}`, { title: text(f, "title"), body: text(f, "body") });
}

export async function publishDraft(_: Done, f: FormData) {
  const resign = text(f, "resign");
  if (resign !== "yes" && resign !== "no") return { error: "Choose whether everyone signs this version again." };
  return run("POST", `/galaxy/documents/${path(f, "slug")}/publish`, { resign: resign === "yes" });
}

// Name, role and host are what fill {{name}}, {{role}} and {{host}}; an empty name or host takes the account's or the
// host's own.
export async function askToSign(_: Done, f: FormData) {
  const name = text(f, "name"), role = text(f, "role"), host = text(f, "host"), hostId = text(f, "hostId");
  return run("POST", "/galaxy/signatures", {
    documentId: text(f, "documentId"),
    userId: text(f, "userId"),
    ...(hostId ? { hostId } : {}),
    fields: { ...(name ? { name } : {}), ...(role ? { role } : {}), ...(host ? { host } : {}) },
  });
}

export async function voidSignature(_: Done, f: FormData) {
  return run("POST", `/galaxy/signatures/${path(f, "id")}/void`, { reason: text(f, "reason") });
}
