"use server";

import { Admit, FreeOne, NewBlock, type SlotClaim, WalkIn, type WalkInPrice, WalkInPriceQuery } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../api";
import { isUuid } from "../../../home";

// Today's counter writes (WEB25): Check in, Release, a walk-in and its price, −, Block. Public endpoints: every id is
// checked as a UUID and every body against the contract's own schema before the API is called. Each done write
// re-reads Today. A refusal is the API's own line; `error` its code.
export type Said = { ok: true } | { ok: false; message: string; error?: string };
const FAIL = "Couldn't do that. Try again.";
const at = (host: string) => `/venues/${host}`;
const again = (host: string) => revalidatePath(`/${host}`);
const no = (r: { error: { message: string; error: string } }): Said => ({ ok: false, message: r.error.message, error: r.error.error });

export async function checkIn(host: unknown, claimId: unknown, total: unknown): Promise<Said> {
  const b = Admit.safeParse({ total });
  if (!isUuid(host) || !isUuid(claimId) || !b.success) return { ok: false, message: FAIL };
  const r = await call<SlotClaim>("POST", `${at(host)}/claims/${claimId}/admit`, b.data);
  again(host);
  return r.ok ? { ok: true } : no(r);
}

// A no-show, 15 minutes after its start: no refund; the player is told.
export async function release(host: unknown, claimId: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(claimId)) return { ok: false, message: FAIL };
  const r = await call<SlotClaim>("POST", `${at(host)}/claims/${claimId}/release`);
  again(host);
  return r.ok ? { ok: true } : no(r);
}

// The read before Add: what the counter takes now and when it ends, with the server's clock for the step it starts on.
export async function walkInPrice(host: unknown, q: unknown): Promise<(WalkInPrice & { ok: true; now: number }) | Extract<Said, { ok: false }>> {
  const p = WalkInPriceQuery.safeParse(q);
  if (!isUuid(host) || !p.success) return { ok: false, message: FAIL };
  const qs = new URLSearchParams({ stationId: p.data.stationId, hours: String(p.data.hours), count: String(p.data.count) });
  const r = await call<WalkInPrice>("GET", `${at(host)}/walk-ins/price?${qs}`);
  if (!r.ok) return { ok: false, message: r.error.message, error: r.error.error };
  return { ok: true, ...r.data, now: Date.now() };
}

// The walk-in, with the amount Desk was shown: a changed price is refused with the new one (`pricePaise`).
export async function addWalkIn(host: unknown, body: unknown): Promise<Said & { pricePaise?: number }> {
  const b = WalkIn.safeParse(body);
  if (!isUuid(host) || !b.success || b.data.pricePaise === undefined) return { ok: false, message: FAIL };
  const r = await call<SlotClaim>("POST", `${at(host)}/walk-ins`, b.data);
  again(host);
  if (r.ok) return { ok: true };
  const paise = (r.error as { pricePaise?: unknown }).pricePaise;
  return { ...no(r), ...(typeof paise === "number" ? { pricePaise: paise } : {}) } as Said & { pricePaise?: number };
}

// −: the latest walk-in on now ends now.
export async function freeOne(host: unknown, stationId: unknown): Promise<Said> {
  const b = FreeOne.safeParse({ stationId });
  if (!isUuid(host) || !b.success) return { ok: false, message: FAIL };
  const r = await call<SlotClaim>("POST", `${at(host)}/walk-ins/free`, b.data);
  again(host);
  return r.ok ? { ok: true } : no(r);
}

// Whole hours from the current step, cut at closing. Nothing in the Console lifts it.
export async function block(host: unknown, body: unknown): Promise<Said> {
  const b = NewBlock.safeParse(body);
  if (!isUuid(host) || !b.success || b.data.start !== undefined) return { ok: false, message: FAIL };
  const r = await call<SlotClaim>("POST", `${at(host)}/blocks`, b.data);
  again(host);
  return r.ok ? { ok: true } : no(r);
}
