"use server";

import { AutoMessagesBody, CheckInTotal, type DoorGuest, type DoorGuests, EditTicketType, NewAnnouncement, NewTicketType } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../../../api";
import { alreadyIn, type Failure, sendError } from "../../../../../event";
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

// ---------- The door (WEB18): Let in, Undo, Find ----------
// Nothing is revalidated: the row settles in place (event.ts afterAdmit, afterFail). A failure goes back as the API
// said it, for afterFail to word; a 409 `changed` carries the fresh guest.
export type DoorSaid = { ok: true; guest: DoorGuest } | ({ ok: false } & Failure);

async function change(path: "admit" | "undo", host: unknown, bookingId: unknown, from: unknown, total: unknown): Promise<DoorSaid> {
  const b = CheckInTotal.safeParse({ from, total });
  if (!isUuid(host) || !isUuid(bookingId) || !b.success) return { ok: false, status: 400, code: "invalid", message: FAIL };
  const r = await call<DoorGuest>("POST", `/hosts/${host}/check-in/${bookingId}/${path}`, b.data);
  if (r.ok) return { ok: true, guest: r.data };
  const guest = (r.error as { guest?: DoorGuest }).guest;
  return { ok: false, status: r.status, code: r.error.error, message: r.error.message, ...(guest ? { guest } : {}) };
}

// `retry`: this sends again a Let in that got no answer, so a ticket already in may be that first one's doing.
export async function letIn(host: unknown, bookingId: unknown, from: unknown, total: unknown, retry: unknown = false): Promise<DoorSaid> {
  const sentAt = Date.now();
  const r = await change("admit", host, bookingId, from, total);
  if (r.ok && alreadyIn(r.guest, from as number, retry === true, sentAt)) return { ok: false, status: 200, code: "already", message: "", guest: r.guest };
  return r;
}
export async function undoIn(host: unknown, bookingId: unknown, from: unknown, total: unknown) {
  return change("undo", host, bookingId, from, total);
}

// The Door's re-read when the window comes back, and after an answer showing the list was stale: the guest read in full.
export async function readGuests(host: unknown, id: unknown): Promise<{ ok: true; data: DoorGuests } | { ok: false; status: number }> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, status: 400 };
  const r = await call<DoorGuests>("GET", `/hosts/${host}/events/${id}/guests`);
  return r.ok ? r : { ok: false, status: r.status };
}

// Find and Search: part of a name or a whole code, phone or email; 2 to 100 characters. At most 50 rows (the API's).
export async function findGuests(host: unknown, id: unknown, q: unknown): Promise<{ ok: true; data: DoorGuests } | { ok: false; status: number }> {
  const text = typeof q === "string" ? q.trim() : "";
  if (!isUuid(host) || !isUuid(id) || text.length < 2 || text.length > 100) return { ok: false, status: 400 };
  const r = await call<DoorGuests>("GET", `/hosts/${host}/events/${id}/guests?q=${encodeURIComponent(text)}`);
  return r.ok ? r : { ok: false, status: r.status };
}
