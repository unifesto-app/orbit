import { isLink } from "../_claim/link.ts";
import type { Just } from "./rules.ts";

// That a ticket was booked or claimed just now, left for its page by whoever sends them there: "Booked, see you tomorrow".
// The address can't say it, as it's the ticket, and the page is drawn on the server, so it's a cookie. Its path is that one
// ticket's page, so it goes nowhere else; it has no link in it; and it's gone in a minute, or once the page has read it.

export const NOTE = "ob_t";
const NAME = /^[\p{L}\p{M}][\p{L}\p{M}.'’-]{0,39}$/u; // one first name, as the API sends it

const set = (link: string, value: string, age: number) => {
  try {
    if (isLink(link)) document.cookie = `${NOTE}=${value}; Path=/t/${link}; Max-Age=${age}; SameSite=Strict; Secure`;
  } catch {} // cookies are off: the page greets them as on any other day
};

/** Left just before going to the ticket's page. */
export const leaveJust = (link: string, just: Just) => set(link, just.as === "booked" ? "b" : just.from && NAME.test(just.from) ? `c.${encodeURIComponent(just.from)}` : "c", 60);
/** Taken away once the page has it, so a reload greets them as on any other day. */
export const dropJust = (link: string) => set(link, "", 0);

/** What the note says, already decoded; null for none, or anything else. */
export function justOf(value: string | undefined): Just | null {
  if (value === "b") return { as: "booked" };
  if (value === "c") return { as: "claimed", from: null };
  const from = value?.startsWith("c.") ? value.slice(2) : "";
  return NAME.test(from) ? { as: "claimed", from } : null;
}
