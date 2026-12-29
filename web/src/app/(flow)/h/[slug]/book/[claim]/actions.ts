"use server";

import type { MySlot, SlotHold } from "@orbit/contract";
import { tell } from "../../../../../../account";
import { isId } from "../../../../../../session";
import { type Refusal, refusal, UNREACHED } from "../../../../../(home)/h/[slug]/venue.ts";
import { canLetGo, stateOf } from "./slot.ts";

// A hold's own calls (WEB52), as whoever is signed in; proxy.ts renews the session for this page's posts. Making one is
// `hold`, in the venue page's actions. What a browser sends is anyone's to make up: ids go into a path only as ids, and
// the API only ever answers about the person's own.

/** Their hold or booking as it stands; null when the API can't be read. Only reads. */
export async function mySlot(hostId: string, claim: string): Promise<{ slot: MySlot } | { out: true } | { gone: true } | null> {
  if (!isId(hostId) || !isId(claim)) return { gone: true };
  const r = await tell<MySlot>("GET", `/venues/${hostId}/holds/${claim}`);
  if (r === "out") return { out: true };
  return r.ok ? { slot: r.data } : r.status === 404 ? { gone: true } : null;
}

/** Book slot, on a free one. Asked twice it answers the same. `stale`: it needs paying for now, or it isn't held any
 * more, so the page reads it again and draws that. */
export async function book(hostId: string, claim: string): Promise<{ slot: SlotHold } | { out: true } | { stale: true } | Refusal> {
  if (!isId(hostId) || !isId(claim)) return { stale: true };
  const r = await tell<SlotHold>("POST", `/venues/${hostId}/holds/${claim}/confirm`);
  if (r === "out") return { out: true };
  if (r.ok) return { slot: r.data };
  return r.status === 402 || r.status === 404 || (r.status === 409 && r.error.error !== "full") ? { stale: true } : refusal(r.status, r.error);
}

/** Lets a live hold go. One that's over already is gone just the same. `stale`: a payment was started on it, or it's booked,
 * since the page read it, so nothing is let go and the page reads it again. Asked first because the API's DELETE doesn't
 * look at payments: this narrows that gap to milliseconds, and WEB53 relies on it. */
export async function letGo(hostId: string, claim: string): Promise<{ gone: true } | { out: true } | { stale: true } | Refusal> {
  const now = await mySlot(hostId, claim);
  if (!now) return UNREACHED;
  if (!("slot" in now)) return now;
  const state = stateOf(now.slot);
  if (state === "lapsed" || state === "letGo") return { gone: true };
  if (!canLetGo(now.slot)) return { stale: true };
  const r = await tell<null>("DELETE", `/venues/${hostId}/holds/${claim}`);
  if (r === "out") return { out: true };
  return r.ok || r.status === 404 ? { gone: true } : refusal(r.status, r.error);
}
