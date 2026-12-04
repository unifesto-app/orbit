"use server";

import { refresh } from "next/cache";
import { galaxy } from "../../../api";
import type { Done } from "../actions";

// Signing one's own paper (API: /me/papers, api/src/sign/routes.ts): a code to the account's verified phone, then the
// typed name and the code. The API checks that the paper is theirs.

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const path = (f: FormData, k: string) => encodeURIComponent(text(f, k));

export type Coded = { error?: string; sentTo?: string };

export async function sendPaperCode(_: Coded, f: FormData): Promise<Coded> {
  const r = await galaxy<{ retryIn: number; phone: string }>("POST", `/me/papers/${path(f, "id")}/code`);
  return r.ok ? { sentTo: r.data.phone } : { error: r.error.message };
}

export async function signPaper(_: Done, f: FormData): Promise<Done> {
  const r = await galaxy("POST", `/me/papers/${path(f, "id")}`, { name: text(f, "name"), code: text(f, "code") });
  if (!r.ok) return { error: r.error.message };
  refresh();
  return { ok: Date.now() };
}
