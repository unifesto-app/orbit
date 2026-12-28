"use server";

import { NewHold, type PublicSlots, type SlotHold } from "@orbit/contract";
import { ask, isOut, tell } from "../../../../account";
import { isId } from "../../../../session";
import type { Toggle } from "../../../toggle";
import { readSlots } from "./host";
import { type Refusal, refusal } from "./venue.ts";

// Follow on a host's page (owner, 7 Dec 2026: "Build Follow now"): the app's Follow, for whoever is signed in. As Save
// (event/[slug]/actions.ts), proxy.ts renews the session for these posts only.

// ponytail: reads every host they follow to find one; the host's own read (/public/hosts/:slug with the token says
// `following`) if that list gets long.
export async function followingNow(hostId: string): Promise<Toggle> {
  if (!isId(hostId)) return { out: false, on: false };
  const r = await ask<{ id: string }[]>("GET", "/me/follows");
  if (!r || isOut(r)) return { out: true };
  return { out: false, on: r.ok && r.data.some((h) => h.id === hostId) };
}

// Followed, or not. An error keeps the button as it was.
export async function setFollowing(hostId: string, on: boolean): Promise<Toggle> {
  if (!isId(hostId) || typeof on !== "boolean") return { out: false, on: false };
  const r = await ask<unknown>(on ? "POST" : "DELETE", `/hosts/${hostId}/follow`);
  if (!r || isOut(r)) return { out: true };
  return r.ok ? { out: false, on } : { out: false, on: !on, error: r.error.message };
}

// A venue's free slots on another day (venue page, WEB51), for anyone: the public API sends no CORS headers, so the
// browser asks through here. Null when it can't be read.
export async function slotsOn(hostId: string, day: string): Promise<PublicSlots | null> {
  if (!isId(hostId) || typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const r = await readSlots(hostId, day);
  return r === "missing" ? null : r;
}

// Holds a slot for 10 minutes (WEB52). Every hold counts toward 3 an hour and ends the one before it, so only a tap makes
// one: Book slot (booker.tsx) and Hold again (the hold page). Never a page that loads. What a browser sends is anyone's to
// make up, so it's checked here; the API checks the rest.
export async function hold(hostId: string, slot: NewHold): Promise<{ claim: string } | { out: true } | Refusal> {
  const b = NewHold.safeParse(slot);
  if (!isId(hostId) || !b.success) return { no: "kept", title: "Something went wrong. Reload the page and try again." };
  const r = await tell<SlotHold>("POST", `/venues/${hostId}/holds`, b.data);
  if (r === "out") return { out: true };
  return r.ok ? { claim: r.data.id } : refusal(r.status, r.error);
}
