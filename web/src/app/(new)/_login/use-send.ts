"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useLayoutEffect, useRef, useTransition } from "react";

type Say = (e: string, code: "offline" | "stale") => void;

// One request at a time, busy meanwhile. A request that throws (offline, or the server fell over) says so in the alert
// rather than Next's error screen; Next's own redirect, thrown the same way, goes on through. Once the site has been
// updated under an open page, its requests aren't known any more: only a reload helps.
// An answer is heard (`then`) only by the page that asked. Next keeps a page that's left, hidden, and would hand it the
// answer all the same: the next person to open it would find the last one's number, or name. `drop`: from here on,
// nothing still on its way is heard either. `say`: for one request, where its own words go. `unheard`: what to do with an
// answer nobody hears.
export function useSend(setError: Say) {
  const [busy, start] = useTransition();
  const visit = useRef(0);
  useLayoutEffect(() => () => void visit.current++, []);
  const send = <T>(job: () => Promise<T>, then?: (answer: T) => void, say = setError, unheard?: (answer: T) => void) =>
    start(async () => {
      const asked = visit.current;
      try {
        const answer = await job();
        if (asked === visit.current) then?.(answer);
        else unheard?.(answer);
      } catch (e) {
        unstable_rethrow(e);
        console.error(e);
        if (asked !== visit.current) return;
        if (unstable_isUnrecognizedActionError(e)) say("Reload the page and try again.", "stale");
        else say("Can’t reach Orbit right now. Check your connection and try again.", "offline");
      }
    });
  const drop = () => void visit.current++;
  return [busy, send, drop] as const;
}
