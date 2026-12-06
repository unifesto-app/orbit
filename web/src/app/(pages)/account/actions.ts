"use server";

import { signedIn } from "../../../account";

// Delete account on the site (the app's account/delete.tsx; PM task P23, the stores' deletion link). The API asks for a
// fresh check first (a sign-in in the last 10 minutes, or a code to the account's own number or email), then ends every
// session, this one too, and deletes the account 30 days later unless they sign in and keep it.

export type Done = { error?: string; code?: string; dueAt?: string };

// The cookies stay: the API has ended this session, so they open nothing, and proxy.ts drops them once the API refuses
// their refresh (or a sign-in replaces them). Clearing them here would make Next render the page again at once, signed
// out, which goes to sign-in before the page can say when the account goes.
export async function deleteAccount(): Promise<Done> {
  const r = await signedIn<{ dueAt: string }>("POST", "/me/deletion");
  return r.ok ? { dueAt: r.data.dueAt } : { error: r.error.message, code: r.error.error };
}

// "Confirm it's you": the code sent to the account's own number or email (login/actions.ts resendCode sent it).
export async function confirmFresh(via: "phone" | "email", code: string): Promise<Done> {
  const r = await signedIn("POST", "/me/fresh", { via: via === "email" ? "email" : "phone", code });
  return r.ok ? {} : { error: r.error.message, code: r.error.error };
}
