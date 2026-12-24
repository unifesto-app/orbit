"use server";

import { AutoMessagesBody, EditTicketType, NewAnnouncement, NewTicketType } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../../../api";
import { sendError } from "../../../../../event";
import { isUuid } from "../../../../../home";
import type { Result } from "../../../../../session";

// An event's writes (WEB17): ticket types, an announcement and the automatic messages. Public endpoints: every id is
// checked as a UUID and every body against the contract's own schema before the API is called. A refusal is the API's
// own line. Each answer re-reads the event's pages (a refusal too: what's in the way may have changed). Refunds are
// Home's actions ([host]/actions.ts).
export type Said = { ok: true } | { ok: false; message: string; error?: string };
const FAIL = "Couldn't save. Try again.";
const TYPED = "Check what you typed and try again.";

const answer = (host: string, id: string, r: Result<unknown>, line = (s: number, m: string) => m): Said => {
  revalidatePath(`/${host}/events/${id}`, "layout");
  return r.ok ? { ok: true } : { ok: false, message: line(r.status, r.error.message), error: r.error.error };
};

export async function addTicket(host: unknown, id: unknown, body: unknown): Promise<Said> {
  const b = NewTicketType.safeParse(body);
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("POST", `/events/${id}/tickets`, b.data));
}

// Only what changed (event.ts ticketBody).
export async function saveTicket(host: unknown, id: unknown, tid: unknown, body: unknown): Promise<Said> {
  const b = EditTicketType.safeParse(body);
  if (!isUuid(host) || !isUuid(id) || !isUuid(tid)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("PATCH", `/events/${id}/tickets/${tid}`, b.data));
}

export async function removeTicket(host: unknown, id: unknown, tid: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !isUuid(tid)) return { ok: false, message: FAIL };
  return answer(host, id, await call("DELETE", `/events/${id}/tickets/${tid}`));
}

// No answer, or a 5xx, may come after it went out: Event Partner's line (event.ts sendError).
export async function announce(host: unknown, id: unknown, body: unknown): Promise<Said> {
  const b = NewAnnouncement.safeParse(body);
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("POST", `/events/${id}/announcements`, b.data), sendError);
}

export async function saveAuto(host: unknown, id: unknown, body: unknown): Promise<Said> {
  const b = AutoMessagesBody.safeParse(body);
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("PUT", `/events/${id}/auto-messages`, b.data));
}
