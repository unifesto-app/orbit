"use server";

import type { EventRequest } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { call } from "../../../api";
import { errorText, requestBody } from "../../../start";

// The request's writes (WEB24). Public endpoints: the body is checked against the contract's own schema here, and
// whether it's a new request or an edit is read from the API, never taken from the browser. Accept is the Inbox's.
export type Said = { ok: true } | { ok: false; message: string; code?: string };

// PATCH when Orbit asked for changes, else POST. Sent → /start, which shows Checking. `editing` (the form was opened
// on changes) only ever stops a send: if Orbit answered meanwhile, a POST would start a new request over its answer.
export async function sendRequest(input: unknown, editing = false): Promise<Said> {
  const b = requestBody(input);
  if (!b) return { ok: false, message: "Check what you typed and try again.", code: "invalid" };
  const latest = await call<EventRequest | null>("GET", "/me/event-request");
  if (!latest.ok) return { ok: false, message: latest.error.message, code: latest.error.error };
  const edit = latest.data?.status === "changes";
  if (editing && !edit) {
    revalidatePath("/start", "layout");
    return { ok: false, message: "Orbit has answered your request. Go back to Home to see it.", code: "answered" };
  }
  const r = await call<EventRequest>(edit ? "PATCH" : "POST", edit ? "/me/event-request" : "/event-requests", b);
  if (!r.ok) return { ok: false, message: errorText(r.error), code: r.error.error };
  revalidatePath("/start", "layout");
  redirect("/start");
}

// Withdraw the waiting one. 404: Orbit answered it meanwhile, so the page just reads again.
export async function withdrawRequest(): Promise<Said> {
  const r = await call("DELETE", "/me/event-request");
  if (r.ok || r.status === 404) {
    revalidatePath("/start", "layout");
    return { ok: true };
  }
  return { ok: false, message: "Couldn't withdraw. Try again." };
}
