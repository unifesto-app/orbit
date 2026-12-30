"use server";

import { tell } from "../../../../account";
import type { Result } from "../../../../session";
import type { Paid } from "../../checkout";
import * as asks from "./ask.ts";
import type { Did, On } from "./door.ts";

// The Door's QR page's calls (EVENT15; ask.ts), as whoever is signed in; proxy.ts renews the session for this page's
// posts. What a browser sends is anyone's to make up: the link and every id are checked before they're used, and the API
// checks the rest.

const call = async <T,>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T> | null> => {
  const r = await tell<T>(method, path, body);
  return r === "out" ? null : r;
};

export const still = async (me: string): Promise<Did | null> => asks.still(call, me);
export const order = async (me: string, w: asks.Want): Promise<Did> => asks.order(call, me, w);
export const book = async (me: string, w: asks.Want): Promise<Did> => asks.book(call, me, w);
export const check = async (me: string, on: On, paid?: Paid): Promise<Did> => asks.check(call, me, on, paid);
