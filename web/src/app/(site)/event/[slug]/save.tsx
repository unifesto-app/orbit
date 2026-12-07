"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Icon } from "../../../icons";
import { type SaveState, savedNow, setSaved } from "./actions";

const OFFLINE = "Can’t reach Orbit right now. Try again in a minute.";

// The star beside Share, filled once saved. It asks after the page has drawn (the page is the same for everyone), and
// waits for that answer before it can be tapped. Signed out, a tap goes to sign in and back to this page; the star
// asks again on the way back (Next keeps the page, and hiding it ends this effect).
export function Save({ eventId, className, errorClassName }: { eventId: string; className: string; errorClassName: string }) {
  const [state, setState] = useState<SaveState | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    let live = true;
    savedNow(eventId).then(
      (s) => live && setState(s),
      () => live && setState({ out: false, saved: false }),
    );
    return () => {
      live = false;
      setState(null);
    };
  }, [eventId]);

  const saved = state?.out === false && state.saved;
  const signIn = () => router.push(`/login?next=${encodeURIComponent(path)}`);
  const tap = () => {
    if (!state) return;
    if (state.out) return signIn();
    setState({ out: false, saved: !saved }); // at once; the answer puts it back if it didn't go through
    start(async () => {
      const r = await setSaved(eventId, !saved).catch(() => ({ out: false as const, saved, error: OFFLINE }));
      setState(r);
      if (r.out) signIn(); // signed out elsewhere since the page drew: nothing changed, so sign in again
    });
  };

  return (
    <>
      <button type="button" className={className} aria-label="Save" aria-pressed={saved} disabled={!state || busy} onClick={tap}>
        <Icon name="star" filled={saved} />
      </button>
      {state?.out === false && state.error && (
        <p role="alert" className={errorClassName}>
          {state.error}
        </p>
      )}
    </>
  );
}
