"use server";

import type { MySlot, SlotHold } from "@orbit/contract";
import { tell } from "../../../../../../account";
import { isId, type Result } from "../../../../../../session";
import { type Refusal, refusal } from "../../../../../(home)/h/[slug]/venue.ts";
import type { Paid } from "../../../../checkout";
import * as asks from "./look.ts";

// A hold's own calls (WEB52), its money's (WEB53) and its cancel (WEB54; look.ts), as whoever is signed in; proxy.ts renews the session for
// this page's posts. Making one is `hold`, in the venue page's actions. What a browser sends is anyone's to make up: ids
// go into a path only as ids, and the API only ever answers about the person's own.

const call = async <T,>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<Result<T> | null> => {
  const r = await tell<T>(method, path, body);
  return r === "out" ? null : r;
};

export const mySlot = async (hostId: string, claim: string): Promise<{ slot: MySlot } | asks.Out> => asks.mySlot(call, hostId, claim);
export const look = async (hostId: string, claim: string, mine: asks.Mine | null): Promise<asks.Look | asks.Out> => asks.look(call, hostId, claim, mine);
export const paidFor = async (hostId: string, claim: string, orderId: string, paid: Paid | null) => asks.paidFor(call, hostId, claim, orderId, paid);
export const cancel = async (hostId: string, claim: string, mine: asks.Mine | null, backPaise: number) => asks.cancel(call, hostId, claim, mine, backPaise);
export const letGo = async (hostId: string, claim: string) => asks.letGo(call, hostId, claim);

/** Book slot, on a free one. Asked twice it answers the same. `stale`: it needs paying for now, or it isn't held any
 * more, so the page reads it again and draws that. */
export async function book(hostId: string, claim: string): Promise<{ slot: SlotHold } | { out: true } | { stale: true } | Refusal> {
  if (!isId(hostId) || !isId(claim)) return { stale: true };
  const r = await tell<SlotHold>("POST", `/venues/${hostId}/holds/${claim}/confirm`);
  if (r === "out") return { out: true };
  if (r.ok) return { slot: r.data };
  return r.status === 402 || r.status === 404 || (r.status === 409 && r.error.error !== "full") ? { stale: true } : refusal(r.status, r.error);
}
