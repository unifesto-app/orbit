"use server";

import type { MySaves } from "@orbit/contract";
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
