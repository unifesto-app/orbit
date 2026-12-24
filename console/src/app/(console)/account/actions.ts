"use server";

import type { Security } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { freshBody, isVia } from "../../../account";
import { call } from "../../../api";
import { isUuid } from "../../../home";
import { forget } from "../../../session";
import { sendCode } from "../../login/actions";

// Account's writes (WEB23). Public endpoints: every id is checked as a UUID before the API is called.
export type Said = { ok: true } | { ok: false; message: string };

// Leave a host: ends the seat and their event seats there, and tells its Admins. The layout reads /me again, so the host
// is gone from the switcher and the list.
export async function leaveHost(host: unknown): Promise<Said> {
  if (!isUuid(host)) return { ok: false, message: "Couldn't leave. Try again." };
  const r = await call("POST", `/hosts/${host}/leave`, {});
  if (!r.ok) return { ok: false, message: r.error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- Delete account (written apart: auth; the site's web/src/app/(home)/account/actions.ts) ----------
// The API asks for a fresh check first: a sign-in in the last 10 minutes, or a code to the account's own number or email.
// It then ends every session, this one too, and deletes the account 30 days on unless they sign in and keep it.
export type Answer = { ok: true; wait?: number; dueAt?: string } | { ok: false; message: string; code?: string };
const TRY = "Couldn't do that. Try again.";

// A code to the account's own number or email. Where it goes is read here from the account, never from the page.
export async function sendFreshCode(v: unknown, turnstile: unknown): Promise<Answer> {
  if (!isVia(v)) return { ok: false, message: TRY };
  const s = await call<Security>("GET", "/me/security");
  if (!s.ok) return { ok: false, message: TRY };
  const to = v === "phone" ? s.data.phone : s.data.email;
  if (!to) return { ok: false, message: TRY };
  const r = await sendCode(to, undefined, typeof turnstile === "string" ? turnstile : undefined);
  return r.next?.at === "code" ? { ok: true, wait: r.next.wait } : { ok: false, message: r.error ?? TRY };
}

// "Confirm it's you": the code that went to that number or email.
export async function confirmFresh(v: unknown, code: unknown): Promise<Answer> {
  const b = freshBody(v, code);
  if (!b) return { ok: false, message: "Enter the 6-digit code." };
  const r = await call("POST", "/me/fresh", b);
  return r.ok ? { ok: true } : { ok: false, message: r.error.message, code: r.error.error };
}

// Yes, delete it. Every session ends at the API, so this browser's cookies go too; the page then loads sign-in afresh
// with the day. Blocked or already pending: the page reads again and shows it.
export async function deleteAccount(): Promise<Answer> {
  const r = await call<{ dueAt: string }>("POST", "/me/deletion");
  if (!r.ok) {
    if (r.error.error !== "needsFresh" && r.error.error !== "held") revalidatePath("/account");
    return { ok: false, message: r.error.message, code: r.error.error };
  }
  forget(await cookies());
  return { ok: true, dueAt: r.data.dueAt };
}

// Keep my account, while it's set to be deleted. The page reads again either way: refused as not pending means another
// tab kept it already.
export async function keepAccount(): Promise<Answer> {
  const r = await call("POST", "/me/deletion/keep");
  revalidatePath("/account");
  return r.ok ? { ok: true } : { ok: false, message: r.error.message, code: r.error.error };
}
