"use server";

import type { Me, MyTickets, Ticket } from "@orbit/contract";
import { tell } from "../../../account";
import { curly } from "../../words";
import { isLink } from "./link";
import { type Answer, isNo } from "./rules";

/** Claim my ticket, for whoever is signed in (proxy.ts renews a session that only needs it). The link goes in the body, where
 * no log has it. `eventId` only finds the ticket they have for it among their own. */
export async function claim(link: string, eventId: string): Promise<Answer> {
  if (!isLink(link)) return { no: "notFound" };
  const r = await tell<Ticket>("POST", "/me/claims", { link });
  if (r === "out") return { out: true };
  if (r.ok) return { go: r.data.link };
  const { error, message } = r.error;
  if (!isNo(r.status, error)) return { said: curly(message) };
  if (error === "booked" || error === "notFound") {
    const all = await tell<MyTickets>("GET", "/me/tickets");
    const held = all !== "out" && all.ok ? all.data.upcoming.filter((t) => t.event.id === eventId && t.status === "confirmed" && t.link) : [];
    // A seat off a friend's booking that closed as they tapped was theirs already: the first answer was lost
    const claimed = error === "notFound" && held.find((t) => t.from);
    return claimed ? { go: claimed.link } : { no: error, mine: held[0]?.link };
  }
  if (error === "tooYoung") {
    const me = await tell<Me>("GET", "/me");
    return { no: error, unsaid: me !== "out" && me.ok && !me.data.dob };
  }
  return { no: error };
}
