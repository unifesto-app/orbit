"use server";

import type { MySlot, SlotHold } from "@orbit/contract";
import { ask, isOut } from "../../../../../../account";
import { isId } from "../../../../../../session";
import { type Refusal, refusal, UNREACHED } from "../../../../../(home)/h/[slug]/venue.ts";

// A hold's own calls (WEB52), as whoever is signed in; proxy.ts renews the session for this page's posts. Making one is
// `hold`, in the venue page's actions. What a browser sends is anyone's to make up: ids go into a path only as ids, and
// the API only ever answers about the person's own.

/** Their hold or booking as it stands; null when the API can't be read. Only reads. */
export async function mySlot(hostId: string, claim: string): Promise<{ slot: MySlot } | { out: true } | { gone: true } | null> {
  if (!isId(hostId) || !isId(claim)) return { gone: true };
  const r = await ask<MySlot>("GET", `/venues/${hostId}/holds/${claim}`);
  if (!r || isOut(r)) return { out: true };
  return r.ok ? { slot: r.data } : r.status === 404 ? { gone: true } : null;
}

/** Book slot, on a free one. Asked twice it answers the same. `stale`: it needs paying for now, or it isn't held any
 * more, so the page reads it again and draws that. */
export async function book(hostId: string, claim: string): Promise<{ slot: SlotHold } | { out: true } | { stale: true } | Refusal> {
  if (!isId(hostId) || !isId(claim)) return { stale: true };
  const r = await ask<SlotHold>("POST", `/venues/${hostId}/holds/${claim}/confirm`);
  if (!r || isOut(r)) return { out: true };
  if (r.ok) return { slot: r.data };
  return r.status === 402 || r.status === 404 || (r.status === 409 && r.error.error !== "full") ? { stale: true } : refusal(r.status, r.error);
}

/** Lets a live hold go. One that isn't live any more (404) is gone just the same. */
export async function letGo(hostId: string, claim: string): Promise<{ gone: true } | { out: true } | Refusal> {
  if (!isId(hostId) || !isId(claim)) return { gone: true };
  const r = await ask<null>("DELETE", `/venues/${hostId}/holds/${claim}`);
  if (!r || isOut(r)) return { out: true };
  return r.ok || r.status === 404 ? { gone: true } : r.status === 0 ? UNREACHED : refusal(r.status, r.error);
}
