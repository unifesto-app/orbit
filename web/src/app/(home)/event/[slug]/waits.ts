"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { setWaiting, type Waiting, waitingNow } from "./actions";

const OFFLINE = "Can’t reach Orbit right now. Try again in a minute.";

// A sold-out event's waitlist (WEB6; W-A State 4's Join waitlist, then plan NB26's states), for the two pages that draw it
// (waitlist.tsx and the new one, _event/mine.tsx). It asks after the page has drawn and sends the signed out to sign in
// and back, as Save does (toggle.ts). `open`: whether the page has a waitlist; without one nothing is asked.
export function useWaits(eventId: string, open: boolean) {
  const [state, setState] = useState<Waiting | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const path = usePathname();
  const shown = useRef(false); // this page is the one on screen (Next keeps left pages mounted and hidden)

  useEffect(() => {
    if (!open) return;
    shown.current = true;
    let live = true;
    waitingNow(eventId).then(
      (w) => live && setState(w),
      () => live && setState({ out: false, n: 0, error: OFFLINE, unread: true }),
    );
    return () => {
      live = false;
      shown.current = false;
      setState(null);
    };
  }, [eventId, open]);

  const signIn = () => router.push(`/login?next=${encodeURIComponent(path)}`);
  const set = (n: number) => {
    if (!state || busy) return;
    if (state.out) return signIn();
    const was = state.n;
    start(async () => {
      const r = await setWaiting(eventId, n, was).catch((): Waiting => ({ out: false, n: was, error: OFFLINE }));
      // A refusal says nothing of how to reach them: what was known stays.
      setState(!r.out && r.error ? { ...r, reach: state.reach } : r);
      if (r.out && shown.current) signIn();
      if (!r.out && r.stale) router.refresh(); // a seat freed, or it closed: the page says which
    });
  };
  return { state, busy, set };
}
