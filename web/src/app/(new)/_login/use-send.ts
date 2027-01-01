"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useTransition } from "react";

// One request at a time, busy meanwhile. A request that throws (offline, or the server fell over) says so in the alert
// rather than Next's error screen; Next's own redirect, thrown the same way, goes on through. Once the site has been
// updated under an open page, its requests aren't known any more: only a reload helps. `say`: for one request, where its
// own words go.
type Say = (e: string, code: "offline" | "stale") => void;
export function useSend(setError: Say) {
  const [busy, start] = useTransition();
  const send = (job: () => Promise<unknown>, say = setError) =>
    start(async () => {
      try {
        await job();
      } catch (e) {
        unstable_rethrow(e);
        console.error(e);
        if (unstable_isUnrecognizedActionError(e)) say("Reload the page and try again.", "stale");
        else say("Can’t reach Orbit right now. Check your connection and try again.", "offline");
      }
    });
  return [busy, send] as const;
}
