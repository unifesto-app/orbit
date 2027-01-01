"use server";

import type { Me, MyTickets } from "@orbit/contract";
import { cookies } from "next/headers";
import { ask, isOut } from "../../../account";
import { REFRESH } from "../../../session";
import { type Mine, mineOf } from "./mine";

/** Who is looking, asked once the page has drawn, so the page itself is one cached page for everyone. Null: signed out. */
export async function me(): Promise<Mine | null> {
  if (!(await cookies()).get(REFRESH)?.value) return null; // not has(): one the proxy just ended reads as empty
  const [who, tickets] = await Promise.all([ask<Me>("GET", "/me"), ask<MyTickets>("GET", "/me/tickets")]);
  if (who && isOut(who)) return null;
  return mineOf(who?.ok ? who.data : null, tickets?.ok ? tickets.data : null, Date.now());
}
