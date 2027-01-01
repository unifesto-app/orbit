"use server";

import { hiddenFrom, type Me, type MyTickets } from "@orbit/contract";
import { cookies } from "next/headers";
import { ask, isOut } from "../../../account";
import { REFRESH } from "../../../session";
import { initials } from "../../format";
import { type TodayTicket, todayTicket } from "./mine";

/** What a page shows whoever is signed in. `young`: under 21, so 21+ events are hidden; yes or no, never the date of
 * birth. Null where it couldn't be read. */
export type Mine = { initials: string | null; first: string | null; young: boolean | null; ticket: TodayTicket | null };

/** Who is looking, asked once the page has drawn, so the page itself is one cached page for everyone. Null: signed out. */
export async function me(): Promise<Mine | null> {
  if (!(await cookies()).get(REFRESH)?.value) return null; // not has(): one the proxy just ended reads as empty
  const [who, tickets] = await Promise.all([ask<Me>("GET", "/me"), ask<MyTickets>("GET", "/me/tickets")]);
  if (who && isOut(who)) return null;
  const now = Date.now();
  const name = who?.ok ? who.data.name?.trim() : null;
  return {
    initials: name ? initials(name) : null,
    first: name?.split(/\s+/)[0] ?? null,
    young: who?.ok ? hiddenFrom({ minAge: 21 }, who.data, now) : null,
    ticket: tickets?.ok ? todayTicket(tickets.data, now) : null,
  };
}
