"use server";

import type { InboxPage, Me } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { call, me } from "../../../api";
import { isUuid } from "../../../home";
import { appsOf, readBody, switchBody } from "../../../inbox";
import { ACCESS, apiFetch } from "../../../session";

// The Inbox's writes (WEB23). Public endpoints: every id is checked as a UUID, every app against the person's own (from
// /me) and every body against the contract's schema before the API is called.
export type Said = { ok: true; status?: string } | { ok: false; message: string };

const myApps = async () => {
  const r = await me();
  return r.ok ? appsOf(r.data.teams) : [];
};

// The unread count beside Inbox in the top bar: the apps' unread added up; null when the API can't say.
// ponytail: GET /me/inbox brings its first 30 rows along, once per app; add a count-only route if this read ever shows up.
// A background poll, so never call(): its redirect to /login would throw a signed-in person out mid-page when a token
// renewal failed for a moment (API deploy). No token or any error → null, the badge just stays as it was.
export async function unreadCount(): Promise<number | null> {
  const access = (await cookies()).get(ACCESS)?.value;
  if (!access) return null;
  const m = await apiFetch<Me>("GET", "/me", { access });
  if (!m.ok) return null;
  const pages = await Promise.all(appsOf(m.data.teams).map((app) => apiFetch<InboxPage>("GET", `/me/inbox?app=${app}`, { access })));
  return pages.every((p) => p.ok) ? pages.reduce((n, p) => n + (p.ok ? p.data.unread : 0), 0) : null;
}

// Those messages read, or every one in that app with no ids. False when it didn't take.
export async function markRead(app: unknown, ids?: unknown): Promise<boolean> {
  const body = readBody(await myApps(), app, ids);
  if (!body) return false;
  return (await call("POST", "/me/inbox/read", body)).ok;
}

// Accept an invite. Desk and Crew start at once ("started"): the layout reads /me again, so the switcher gains the host.
export async function acceptInvite(id: unknown): Promise<Said> {
  if (!isUuid(id)) return { ok: false, message: "Couldn't accept. Try again." };
  const r = await call<{ id: string; status: string }>("POST", `/invites/${id}/accept`, {});
  if (!r.ok) return { ok: false, message: r.error.message };
  if (r.data.status === "started") revalidatePath("/", "layout");
  return { ok: true, status: r.data.status };
}

// One switch: push.yourHosts, email.yourHosts or quiet.
export async function setSwitch(key: unknown, on: unknown): Promise<Said> {
  const body = switchBody(key, on);
  if (!body) return { ok: false, message: "Couldn't save that. Try again." };
  const r = await call("PUT", "/me/notification-settings", body);
  return r.ok ? { ok: true } : { ok: false, message: "Couldn't save that. Try again." };
}
