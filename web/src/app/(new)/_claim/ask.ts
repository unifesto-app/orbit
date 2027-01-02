import type { Me, MyTickets, Ticket } from "@orbit/contract";
import type { Result } from "../../../session.ts";
import { curly } from "../../words.ts";
import { isLink } from "./link.ts";
import { type Answer, isNo } from "./rules.ts";

// Claiming, and what the page makes of the API's answer. The action hands in `call`, "out" when nobody is signed in, so
// claim.test.ts runs every case here on Node.

type Call = <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<Result<T> | "out">;

/** `eventId` only finds the ticket they have for it among their own. The link goes in the body, where no log has it. */
export async function claimOf(call: Call, link: unknown, eventId: unknown): Promise<Answer> {
  if (!isLink(link)) return { no: "notFound" };
  const r = await call<Ticket>("POST", "/me/claims", { link });
  if (r === "out") return { out: true };
  if (r.ok) return { go: r.data.link };
  const { error, message } = r.error;
  if (!isNo(r.status, error)) return { said: curly(message) };
  if (error === "booked" || error === "notFound") {
    const all = await call<MyTickets>("GET", "/me/tickets");
    const held = all !== "out" && all.ok ? all.data.upcoming.filter((t) => t.event.id === eventId && t.status === "confirmed" && t.link) : [];
    // A seat off a friend's booking, when the link had closed as they tapped: most likely this one, its first answer lost. It
    // may be another friend's, so nothing is said of whose
    const claimed = error === "notFound" && held.find((t) => t.from);
    return claimed ? { go: claimed.link, before: true } : { no: error, mine: held[0]?.link };
  }
  if (error === "tooYoung") {
    const me = await call<Me>("GET", "/me");
    return { no: error, unsaid: me !== "out" && me.ok && !me.data.dob };
  }
  return { no: error };
}
