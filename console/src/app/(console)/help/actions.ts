"use server";

import { call, me } from "../../../api";
import { supportBody } from "../../../help";

// Help's one write (WEB23b). A public endpoint: the app is checked against the person's own (from /me) and the body against
// the contract's schema before the API is called.
export type Said = { ok: true } | { ok: false; message: string };

export async function sendSupport(app: unknown, text: unknown): Promise<Said> {
  const m = await me();
  const body = m.ok ? supportBody(m.data.teams, app, text) : null;
  if (!body) return { ok: false, message: "Couldn't send. Try again." };
  const r = await call("POST", "/me/support", body);
  return r.ok ? { ok: true } : { ok: false, message: r.error.message };
}
