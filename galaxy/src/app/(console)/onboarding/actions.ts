"use server";

import { refresh } from "next/cache";
import { galaxy } from "../../../api";
import type { Done } from "../actions";

// Answering one's own staff invite (API: POST /me/staff-invite/:id/accept or /decline). The API checks it's theirs.
export async function answerInvite(_: Done, f: FormData): Promise<Done> {
  const answer = f.get("answer") === "decline" ? "decline" : "accept";
  const r = await galaxy("POST", `/me/staff-invite/${encodeURIComponent(String(f.get("id") ?? ""))}/${answer}`);
  if (!r.ok) return { error: r.error.message };
  refresh();
  return { ok: Date.now() };
}
