"use server";

import { DeclineAsk, EditStation, NewStation, VenueSettings, VenueSetup } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../../api";
import { isUuid } from "../../../../home";
import { editOf, putBody, refusal } from "../../../../venue";

// Venue's writes (WEB25). Public endpoints: every id is checked as a UUID and every body against the contract's own
// schema before the API is called. Each done write re-reads Venue and Today (kinds, hours and held events all show on
// Today). A refusal is the API's own line; one for bookings in the way adds who can refund.
export type Said = { ok: true } | { ok: false; message: string; error?: string };
const FAIL = "Couldn't save. Try again.";
const again = (host: string) => {
  revalidatePath(`/${host}/venue`);
  revalidatePath(`/${host}`);
};
const answer = (host: string, r: { ok: true } | { ok: false; status: number; error: { error: string; message: string } }): Said => {
  if (r.ok || r.status === 409) again(host);
  return r.ok ? { ok: true } : { ok: false, message: refusal(r.error), error: r.error.error };
};

// Hours, or the cut-off and walk-ins: the venue as the API has it now, with this one edit on top. PUT replaces all nine
// fields, so the place, pin and desk phone go back as read.
export async function saveVenue(host: unknown, edit: unknown): Promise<Said> {
  const e = editOf(edit);
  if (!isUuid(host) || !e) return { ok: false, message: FAIL };
  const got = await call<VenueSettings>("GET", `/venues/${host}`);
  if (!got.ok) return { ok: false, message: got.error.message, error: got.error.error };
  const fresh = VenueSettings.safeParse(got.data);
  const b = fresh.success ? VenueSetup.safeParse(putBody(fresh.data, e)) : null;
  if (!b?.success) return { ok: false, message: FAIL };
  return answer(host, await call("PUT", `/venues/${host}`, b.data));
}

// An edit: only what changed (venue.ts kindBody).
export async function saveKind(host: unknown, stationId: unknown, body: unknown): Promise<Said> {
  const b = EditStation.safeParse(body);
  if (!isUuid(host) || !isUuid(stationId) || !b.success) return { ok: false, message: FAIL };
  return answer(host, await call("PATCH", `/venues/${host}/stations/${stationId}`, b.data));
}

export async function addKind(host: unknown, body: unknown): Promise<Said> {
  const b = NewStation.safeParse(body);
  if (!isUuid(host) || !b.success) return { ok: false, message: FAIL };
  return answer(host, await call("POST", `/venues/${host}/stations`, b.data));
}

// Archive or Restore.
export async function archiveKind(host: unknown, stationId: unknown, archived: unknown): Promise<Said> {
  const b = EditStation.safeParse({ archived });
  if (!isUuid(host) || !isUuid(stationId) || typeof archived !== "boolean" || !b.success) return { ok: false, message: FAIL };
  return answer(host, await call("PATCH", `/venues/${host}/stations/${stationId}`, b.data));
}

// An event's ask: Accept blocks its hours; Decline and Let go send no reason.
export async function answerAsk(host: unknown, askId: unknown, verb: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(askId) || (verb !== "accept" && verb !== "decline" && verb !== "release")) return { ok: false, message: FAIL };
  const body = verb === "accept" ? undefined : DeclineAsk.parse({});
  return answer(host, await call("POST", `/venues/${host}/events/${askId}/${verb}`, body));
}
