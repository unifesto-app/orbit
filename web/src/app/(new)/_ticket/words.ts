// The ticket page's own lines, as they're drawn (docs/design/website/ticket/). What depends on the clock is in rules.ts.

export const READ_OUT = "If it won’t scan, read this code out.";
export const NO_SIGNAL = "No signal, so this is your saved ticket.";
export const TILL_DOOR = (at: string) => `The door can scan it until ${at}.`;
export const ADMITS = (n: number, more: boolean) => `Admits ${n}${more ? " more" : ""}`;
/** One person's is the owner's word (2 January 2027); the others are drawn. */
export const SCANNED = (n: number) => (n === 1 ? "Scanned" : n === 2 ? "Scanned for both of you" : `Scanned for all ${n} of you`);
export const FREE = "Nothing to pay"; // never "It was free": a claimed seat may have been paid for

export const GONE = {
  title: "This ticket link has stopped working",
  line: "The booking or the event was cancelled, or the ticket was passed on to a friend. If the event was cancelled, whatever you paid comes back in full.",
};
export const DOWN = { title: "Your ticket can’t load right now", line: "Your booking hasn’t changed. Try again in a minute." };
