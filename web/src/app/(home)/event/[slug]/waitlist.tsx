"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, useTransition } from "react";
import { barGo } from "../../detail";
import { setWaiting, type Waiting, waitingNow } from "./actions";
import s from "./event.module.css";

// A sold-out event's waitlist (WEB6; W-A State 4's Join waitlist, then plan NB26's states). Book's place holds Join
// waitlist; joined, it's Leave waitlist, with how many and what happens next under the buttons. It asks after the page
// has drawn and sends the signed out to sign in and back, as Save does (toggle.ts). The page draws the button twice, by
// Share and on a phone's bar, so Waits holds the one state both read.
type Held = { state: Waiting | null; busy: boolean; least: number; most: number; set: (n: number) => void };
const Wait = createContext<Held | null>(null);
const OFFLINE = "Can’t reach Orbit right now. Try again in a minute.";

/** `least` and `most`: how many one person can ask for. `open`: whether the page has a waitlist; without one nothing is asked. */
export function Waits({ eventId, open, least, most, children }: { eventId: string; open: boolean; least: number; most: number; children: React.ReactNode }) {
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
    if (!state) return;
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
  return <Wait value={{ state, busy, least, most, set }}>{children}</Wait>;
}

/** Join waitlist, or Leave waitlist once on it. `bar`: on the phone's bar. */
export function Join({ bar, ...rest }: { bar?: boolean; "data-21"?: "" }) {
  const { state, busy, least, set } = use(Wait)!;
  const on = state?.out === false && state.n > 0;
  return (
    <button {...rest} type="button" className={`button ${bar ? barGo : s.book}`} disabled={!state || busy || (!state.out && state.unread)} onClick={() => set(on ? 0 : least)}>
      {on ? "Leave waitlist" : "Join waitlist"}
    </button>
  );
}

/** What being on it means, and how many for; nothing before joining but the API's word why it couldn't. */
export function Waited({ free, className }: { free: boolean; className?: string }) {
  const { state, busy, least, most, set } = use(Wait)!;
  const { n, reach, error } = state?.out === false ? state : { n: 0, reach: undefined, error: undefined };
  return (
    <div role="status" className={`${s.wait} ${className ?? ""}`}>
      {n > 0 && (
        <>
          <p className={s.waitTop}>You’re on the waitlist</p>
          <p className={s.muted}>
            {reach === null ? (
              <>
                We can’t reach you yet. <Link href="/app">Get the app</Link>, and it’ll tell you when a seat frees.
              </>
            ) : (
              `We’ll tell you when a seat frees. First to ${free ? "book" : "pay"} gets it.`
            )}
          </p>
          {(most > 1 || n > 1) && (
            <div className={s.count} role="group" aria-label="How many tickets">
              <button type="button" className="button" aria-label="One fewer" disabled={busy || n <= least} onClick={() => set(Math.min(n - 1, most))}>
                −
              </button>
              <span>
                <span className="num">{n}</span> {n === 1 ? "ticket" : "tickets"}
              </span>
              <button type="button" className="button" aria-label="One more" disabled={busy || n >= most} onClick={() => set(n + 1)}>
                +
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
