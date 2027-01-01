"use server";

import type { MySaves, MyWaitlist, WaitlistJoined } from "@orbit/contract";
import type { Toggle } from "../../../toggle";
import { ask, isOut } from "../../../../account";
import { isId } from "../../../../session";

// The star on an event's page (owner, 7 Dec 2026: "Build Save now"): the API's saves, the app's Saved, for whoever is
// signed in. A Server Action posts to the page's own address, and proxy.ts renews the session for those posts only, so
// the page itself is the same for everyone and stays cached. `out`: nobody is signed in, or the API no longer takes the
// session; the star then sends them to sign in.

// ponytail: reads every save (with its card) to find one, at most the API's 1,000; a per-event read in the API if that
// gets slow.
export async function savedNow(eventId: string): Promise<Toggle> {
  if (!isId(eventId)) return { out: false, on: false };
  const r = await ask<MySaves>("GET", "/me/saves");
  if (!r || isOut(r)) return { out: true };
  return { out: false, on: r.ok && r.data.saved.some((s) => s.eventId === eventId) };
}

// Saved on, or off (off is the app's unsave: out of every list too). An error keeps the star as it was.
export async function setSaved(eventId: string, on: boolean): Promise<Toggle> {
  if (!isId(eventId) || typeof on !== "boolean") return { out: false, on: false };
  const r = on ? await ask<null>("PUT", `/me/saves/${eventId}`) : await ask<null>("POST", "/me/saves/remove", { eventIds: [eventId] });
  if (!r || isOut(r)) return { out: true };
  return r.ok ? { out: false, on } : { out: false, on: !on, error: r.error.message };
}

// The waitlist of a sold-out event (WEB6, plan NB26): how many they're waiting for, 0 when they aren't on it. `reach`:
// how the alert would get to them, null when nothing would. `unread`: it couldn't be read, so nothing can be tapped: a join
// would make someone's 3 tickets 1. `full`: the waitlist itself takes no more people, which only a join can tell.
export type Waiting = { out: true } | { out: false; n: number; reach?: WaitlistJoined["reach"]; error?: string; stale?: boolean; unread?: boolean; full?: boolean };
const UNREAD = "Couldn’t check whether you’re on the waitlist. Reload to try again.";

export async function waitingNow(eventId: string): Promise<Waiting> {
  if (!isId(eventId)) return { out: false, n: 0 };
  const r = await ask<MyWaitlist>("GET", "/me/waitlist");
  if (!r || isOut(r)) return { out: true };
  return r.ok ? { out: false, n: r.data.waitlist.find((w) => w.eventId === eventId)?.quantity ?? 0, reach: r.data.reach } : { out: false, n: 0, error: UNREAD, unread: true };
}

// On it for `n`, or off it with 0. An error keeps `was`; `stale`: the event isn't as the page shows it any more.
export async function setWaiting(eventId: string, n: number, was: number): Promise<Waiting> {
  if (!isId(eventId) || !Number.isInteger(n) || n < 0) return { out: false, n: 0 };
  if (n && !was) {
    // Joined meanwhile, in the app or another tab: their place as it is, never this page's count over it
    const has = await waitingNow(eventId);
    if (has.out || has.n || has.unread) return has;
  }
  const r = n ? await ask<WaitlistJoined>("PUT", `/me/waitlist/${eventId}`, { quantity: n }) : await ask<null>("DELETE", `/me/waitlist/${eventId}`);
  if (!r || isOut(r)) return { out: true };
  if (r.ok) return { out: false, n: r.data?.quantity ?? 0, reach: r.data?.reach };
  return { out: false, n: was, error: r.error.message, stale: ["notFull", "closed", "ended", "cancelled"].includes(r.error.error), full: r.error.error === "full" };
}
