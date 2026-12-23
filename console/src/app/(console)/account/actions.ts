"use server";

import { revalidatePath } from "next/cache";
import { call } from "../../../api";
import { isUuid } from "../../../home";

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
