"use client";

import Link from "next/link";
import { createContext, use } from "react";
import { barGo } from "../../detail";
import type { Waiting } from "./actions";
import s from "./event.module.css";
import { useWaits } from "./waits";

// A sold-out event's waitlist (WEB6; W-A State 4's Join waitlist, then plan NB26's states). Book's place holds Join
// waitlist; joined, it's Leave waitlist, with how many and what happens next under the buttons (waits.ts). The page draws the
// button twice, by Share and on a phone's bar, so Waits holds the one state both read.
type Held = { state: Waiting | null; busy: boolean; least: number; most: number; set: (n: number) => void };
const Wait = createContext<Held | null>(null);

/** `least` and `most`: how many one person can ask for. `open`: whether the page has a waitlist; without one nothing is asked. */
export function Waits({ eventId, open, least, most, children }: { eventId: string; open: boolean; least: number; most: number; children: React.ReactNode }) {
  const { state, busy, set } = useWaits(eventId, open);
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
