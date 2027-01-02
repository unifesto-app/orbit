import { createContext, use, useState } from "react";

// The moves of book-motion: what changes while the page is open moves into its place, and what was there from the start
// stands. globals.css stops them all for less motion.

/** Whether anything has changed yet. */
export const Moves = createContext(false);

/** Given a key that changes with what it holds, it marks what came in since (`data-fresh`), for the stylesheet to move. */
export function Fresh({ children }: { children: (on: "" | undefined) => React.ReactNode }) {
  const [on] = useState(use(Moves));
  return children(on ? "" : undefined);
}

/** Whether they came here from another page of the site, and not by its address: then the ticket comes over from the event. */
export function cameOver(): boolean {
  if (typeof window === "undefined") return false;
  const [first] = performance.getEntriesByType("navigation");
  return !!first && new URL(first.name).pathname !== location.pathname;
}
