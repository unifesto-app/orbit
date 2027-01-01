import { hiddenFrom, type Me, type MyTickets } from "@orbit/contract";
import { initials } from "../../format.ts";
import { indiaDate } from "../../(home)/slots.ts";

// What the new pages say to whoever is signed in. Pure, so me.test.ts runs it on Node.

/** What a page shows whoever is signed in, and all of an account that reaches the browser. `young`: under 21, so 21+
 * events are hidden; yes or no, never the date of birth, and null when it couldn't be read. `ticket`: null for none
 * today, undefined when they couldn't be read. */
export type Mine = { initials: string | null; first: string | null; young: boolean | null; ticket: TodayTicket | null | undefined };

/** From the account and its tickets, each null when it couldn't be read. */
export function mineOf(who: Me | null, tickets: Pick<MyTickets, "upcoming"> | null, now: number): Mine {
  const name = who?.name?.trim();
  return {
    initials: name ? initials(name) : null,
    first: name?.split(/\s+/)[0] ?? null,
    young: who ? hiddenFrom({ minAge: 21 }, who, now) : null,
    ticket: tickets ? todayTicket(tickets, now) : undefined,
  };
}

/** What an answer changes: who the page says is looking, whether they're under 21 (null: leave it as marked), and whether
 * all of it was read, or the page should ask again. An account that couldn't be read changes nothing it already knew. */
export function heard(before: Mine | null, x: Mine | null): { mine: Mine | null; young: boolean | null; done: boolean } {
  if (!x) return { mine: null, young: false, done: true };
  // Back on the page, what it knew has lost its ticket (who.tsx), so a ticket just read isn't thrown away for it
  if (x.young === null) return { mine: before && before.ticket !== undefined ? before : x, young: null, done: false };
  return { mine: x, young: x.young, done: x.ticket !== undefined };
}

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
