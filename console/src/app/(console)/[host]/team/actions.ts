"use server";

import { type HostOwnership, OWNER_GONE } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../../api";
import { isUuid } from "../../../../home";
import { ownerCall } from "../../../../owner";
import type { Result } from "../../../../session";
import { toOf } from "../../../../team";

// Team's writes (WEB21): invites, Confirm, Remove and Withdraw, on the host and on one event. Public endpoints: every id
// is checked as a UUID, the contact trimmed to 1 to 254, the role one of the set. A refusal is the API's own line. Each
// answer reads its page again (a refusal too: a seat gone meanwhile, a 404, drops off the list).
export type Said = { ok: true } | { ok: false; message: string };
const FAIL = "Couldn't save. Try again.";
const TYPED = "Type their phone number or email.";

const answer = (paths: string[], r: Result<unknown>): Said => {
  for (const p of paths) revalidatePath(p);
  return r.ok ? { ok: true } : { ok: false, message: r.error.message };
};
const onHost = (host: string) => [`/${host}/team`];
// An event's team shows on its tab and in Team's Event teams.
const onEvent = (host: string, id: string) => [`/${host}/events/${id}/team`, `/${host}/team`];

// Admin, or a venue's Desk (sent as `role: "desk"`; 400 notVenue off a venue).
export async function invite(host: unknown, to: unknown, role: unknown): Promise<Said> {
  const t = toOf(to);
  if (!isUuid(host) || (role !== "admin" && role !== "desk")) return { ok: false, message: FAIL };
  if (!t) return { ok: false, message: TYPED };
  return answer(onHost(host), await call("POST", `/hosts/${host}/team`, role === "desk" ? { to: t, role } : { to: t }));
}

export async function confirmSeat(host: unknown, seat: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(seat)) return { ok: false, message: FAIL };
  return answer(onHost(host), await call("POST", `/hosts/${host}/team/${seat}/confirm`));
}

// Remove a seat, or withdraw an invite. A Withdraw sends ?withdraw=1: one accepted meanwhile is refused (409 accepted),
// never removed.
const only = (withdraw: unknown) => (withdraw === true ? "?withdraw=1" : "");
export async function endSeat(host: unknown, seat: unknown, withdraw?: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(seat)) return { ok: false, message: FAIL };
  return answer(onHost(host), await call("DELETE", `/hosts/${host}/team/${seat}${only(withdraw)}`));
}

export async function inviteToEvent(host: unknown, id: unknown, to: unknown, role: unknown): Promise<Said> {
  const t = toOf(to);
  if (!isUuid(host) || !isUuid(id) || (role !== "lead" && role !== "crew")) return { ok: false, message: FAIL };
  if (!t) return { ok: false, message: TYPED };
  return answer(onEvent(host, id), await call("POST", `/events/${id}/team`, { to: t, role }));
}

export async function confirmEventSeat(host: unknown, id: unknown, seat: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !isUuid(seat)) return { ok: false, message: FAIL };
  return answer(onEvent(host, id), await call("POST", `/events/${id}/team/${seat}/confirm`));
}

export async function endEventSeat(host: unknown, id: unknown, seat: unknown, withdraw?: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !isUuid(seat)) return { ok: false, message: FAIL };
  return answer(onEvent(host, id), await call("DELETE", `/events/${id}/team/${seat}${only(withdraw)}`));
}

// A change of the host's owner (EVENT27): offered, asked for, accepted, or closed. `code`: the API's, which says when it
// wants a code first (needsFresh, held). Anything else reads every page again: who the owner is decides what the switcher,
// Money, Status and Account show.
export type OwnerSaid = { ok: true; o: HostOwnership } | { ok: false; message: string; code?: string };
export async function changeOwner(host: unknown, write: unknown): Promise<OwnerSaid> {
  const c = isUuid(host) ? ownerCall(host, write) : null;
  if (!c) return { ok: false, message: FAIL };
  const r = await call<HostOwnership>(c.method, c.path, c.body);
  const code = r.ok ? undefined : r.error.error;
  if (code !== "needsFresh" && code !== "held") revalidatePath("/", "layout");
  if (r.ok) return { ok: true, o: r.data };
  const gone = r.status === 404 && (c.method === "DELETE" || c.path.endsWith("/accept"));
  return { ok: false, message: gone ? OWNER_GONE : r.error.message, code };
}
