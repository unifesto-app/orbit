"use server";

import { ask, isOut } from "../../../account";
import type { Result } from "../../../session";
import type { Paid } from "../../(flow)/checkout";
import * as api from "./ask";
import type { Opened } from "./next";
import type { On, Turn, Wait } from "./paying";

// Booking an event, as whoever is signed in. proxy.ts renews the session for this page's posts. What each does, and what an
// answer means, is ask.ts and paying.ts.

// Signed out, or a session the API no longer takes: null.
async function asked<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T> | null> {
  const r = await ask<T>(method, path, body);
  return r && !isOut(r) ? r : null;
}

export async function still(me: string): Promise<Turn | null> {
  return api.still(asked, me);
}
export async function order(me: string, w: api.Want, how?: { trying?: boolean; opened?: Opened }): Promise<Turn> {
  return api.order(asked, me, w, how);
}
export async function register(me: string, w: api.Want): Promise<Turn> {
  return api.register(asked, me, w);
}
export async function check(me: string, on: On, how?: { paid?: Paid; was?: Wait }): Promise<Turn> {
  return api.check(asked, me, on, how);
}
