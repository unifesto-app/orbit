"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

// What a Server Action answers about one thing the signed-in person can turn on or off (Save an event, Follow a host).
// `out`: nobody is signed in, or the API no longer takes the session.
export type Toggle = { out: true } | { out: false; on: boolean; error?: string };

const OFFLINE = "Can’t reach Orbit right now. Try again in a minute.";

// Save's star and Follow: they ask after the page has drawn (the page is the same for everyone, so it stays cached), and
// wait for that answer before they can be tapped. Signed out, a tap goes to sign in and back to this page; it asks again
// on the way back (Next keeps the page, and hiding it ends this effect). `read` and `write` are Server Actions.
export function useToggle(id: string, read: (id: string) => Promise<Toggle>, write: (id: string, on: boolean) => Promise<Toggle>) {
  const [state, setState] = useState<Toggle | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const path = usePathname();
  const shown = useRef(false); // this page is the one on screen (Next keeps left pages mounted and hidden)

  useEffect(() => {
    shown.current = true;
    let live = true;
    read(id).then(
      (s) => live && setState(s),
      () => live && setState({ out: false, on: false }),
    );
    return () => {
      live = false;
      shown.current = false;
      setState(null);
    };
  }, [id, read]);

  const on = state?.out === false && state.on;
  const signIn = () => router.push(`/login?next=${encodeURIComponent(path)}`);
  const tap = () => {
    if (!state) return;
    if (state.out) return signIn();
    setState({ out: false, on: !on }); // at once; the answer puts it back if it didn't go through
    start(async () => {
      const r = await write(id, !on).catch(() => ({ out: false as const, on, error: OFFLINE }));
      setState(r);
      // Signed out elsewhere since the page drew: nothing changed, so sign in again, unless they've moved on.
      if (r.out && shown.current) signIn();
    });
  };

  return { on, ready: !!state && !busy, error: state?.out === false ? state.error : undefined, tap };
}
