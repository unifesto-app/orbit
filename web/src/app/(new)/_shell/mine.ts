import type { MyTickets } from "@orbit/contract";
import { indiaDate } from "../../(home)/slots.ts";

// What the new pages say to whoever is signed in. Pure, so me.test.ts runs it on Node.

/** Today's ticket, for the banner: its event, and its own page's link. */
export type TodayTicket = { title: string; venue: string | null; startsAt: string; link: string };

/** The first ticket for today in India, or for what's on now: confirmed, and with a link. */
export function todayTicket(tickets: Pick<MyTickets, "upcoming">, now: number): TodayTicket | null {
  const today = indiaDate(now);
  const t = tickets.upcoming.find((t) => {
    if (t.status !== "confirmed" || !t.link || t.event.status === "cancelled") return false;
    const start = Date.parse(t.event.startsAt);
    return start <= now ? Date.parse(t.event.endsAt) > now : indiaDate(start) === today;
  });
  return t ? { title: t.event.title, venue: t.event.place?.venue ?? null, startsAt: t.event.startsAt, link: t.link! } : null;
}
