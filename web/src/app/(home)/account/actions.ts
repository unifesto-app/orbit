"use server";

import { cookies } from "next/headers";
import { signedIn } from "../../../account";
import { forget } from "../../../session";

// Delete account on the site (the app's account/delete.tsx; PM task P23, the stores' deletion link). The API asks for a
// fresh check first (a sign-in in the last 10 minutes, or a code to the account's own number or email), then ends every
// session, this one too, and deletes the account 30 days later unless they sign in and keep it.

export type Done = { error?: string; code?: string; dueAt?: string };

// Deleted, the session's cookies go with it, and the page loads sign-in afresh with the day it goes (controls.tsx).
export async function deleteAccount(): Promise<Done> {
  const r = await signedIn<{ dueAt: string }>("POST", "/me/deletion");
  if (!r.ok) return { error: r.error.message, code: r.error.error };
  forget(await cookies());
  return { dueAt: r.data.dueAt };
}

// "Confirm it's you": the code sent to the account's own number or email (login/actions.ts resendCode sent it).
export async function confirmFresh(via: "phone" | "email", code: string): Promise<Done> {
  const r = await signedIn("POST", "/me/fresh", { via, code });
  return r.ok ? {} : { error: r.error.message, code: r.error.error };
}

// Keep my account, while it's set to be deleted.
export async function keep(): Promise<Done> {
  const r = await signedIn("POST", "/me/deletion/keep");
  return r.ok ? {} : { error: r.error.message, code: r.error.error };
}
