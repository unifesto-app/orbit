"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { dropJust } from "./just";
import { forget, keep, keepNothing, keptOf } from "./keep";
import { GetTheApp, Words } from "./nothing";
import { type Again, againIn, cardOf, greet, type Just, type Moved, movedOf, nextAt, type Shown, spoken, stale } from "./rules";
import { View } from "./view";
import { GONE } from "./words";

const WAIT = 20_000; // a read with no answer by then is given up, and the page stays as it is
const DARK = 380; // the light going out (ticket.module.css)
const SPREAD = 5000; // every open page turns at the same moment, and they don't all ask at it

/** Reads the ticket again, by its link in a POST body, as the page itself was. No answer is null, and changes nothing: only
 * the API's own word ends a ticket that's on screen. */
const ask = (link: string): Promise<Again | null> =>
  fetch("/t/again", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link }), cache: "no-store", signal: AbortSignal.timeout(WAIT) })
    .then((r) => (r.ok ? (r.json() as Promise<Again>) : null))
    .catch(() => null);

/** A ticket's page, which moves on by itself: by the clock, and as people are let in. `now`: when the page was made. What's
 * counted is the time since then, so a phone whose clock is wrong is right all the same. */
export function Ticket({ link, ticket, now: made, just, signedIn, keeps }: { link: string; ticket: Shown; now: number; just: Just | null; signedIn: boolean; keeps: boolean }) {
  const [t, setT] = useState(ticket);
  const [now, setNow] = useState(made);
  const [moved, setMoved] = useState<Moved>({});
  const [gone, setGone] = useState(false);
  // What the timers go by: the ticket as last read, the moment it's shown at, and when it was read by the API's clock and
  // by this one
  const at = useRef({ t: ticket, shown: made, api: made, here: 0, touched: 0 });
  const over = gone || nextAt(t, now) === null;

  useEffect(() => dropJust(link), [link]);

  // Kept on this device for when there's no signal, as it is now, each time that changes
  const opened = useRef(true);
  const copy = JSON.stringify(keptOf(t));
  const save = useEffectEvent(() => {
    if (!keeps) return opened.current && void keepNothing();
    void keep(link, t, { signedIn, first: opened.current }, now);
  });
  useEffect(() => {
    save();
    opened.current = false;
  }, [copy]);

  useEffect(() => {
    if (over) return;
    const a = at.current;
    const kept = a.here > 0; // Next kept the page while they were on another, and here they are again
    a.here ||= Date.now();
    a.touched = Date.now();
    const clock = () => a.api + Date.now() - a.here;
    let live = true;
    let asking = false;
    let read: ReturnType<typeof setTimeout>;
    let turn: ReturnType<typeof setTimeout>;

    /** Shows the ticket as it is now, and what moved. */
    const show = (next: Shown, then: number) => {
      const { dims, ...changes } = movedOf({ t: a.t, now: a.shown }, { t: next, now: then });
      a.t = next;
      a.shown = then;
      setT(next);
      setNow(then);
      // The light goes out first, with everything where it was, and then the halves change places
      if (dims && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setMoved({ ...changes, dims, swapped: false });
        setTimeout(() => setMoved((x) => (x.dims ? changes : x)), DARK);
      } else if (Object.keys(changes).length) setMoved(changes);
    };
    const plan = (soon?: number) => {
      clearTimeout(read);
      clearTimeout(turn);
      if (!live) return;
      const then = clock();
      const wait = document.visibilityState === "visible" ? (soon ?? againIn(a.t, then, Date.now() - a.touched)) : null;
      if (wait !== null) read = setTimeout(again, wait);
      const next = nextAt(a.t, then);
      if (next !== null) turn = setTimeout(tick, next - then + 50); // never past a day: midnight is always among them
    };
    const again = async () => {
      if (asking || !live) return;
      asking = true;
      const r = await ask(link);
      asking = false;
      if (!live) return;
      if (r && "gone" in r) {
        void forget(link);
        return setGone(true);
      }
      if (r) {
        a.api = r.now;
        a.here = Date.now();
        show(r.ticket, clock());
      }
      plan();
    };
    // By the clock alone first: with no signal the page still turns
    const tick = () => {
      show(a.t, clock());
      plan(Math.random() * SPREAD);
    };
    const back = () => {
      if (document.visibilityState !== "visible") return plan();
      a.touched = Date.now();
      show(a.t, clock());
      plan();
      if (stale(Date.now() - a.here)) void again();
    };
    const touch = () => {
      const quiet = againIn(a.t, clock(), Date.now() - a.touched) === null;
      a.touched = Date.now();
      if (quiet) plan();
    };
    if (kept) back();
    else plan();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    window.addEventListener("pageshow", back);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => {
      live = false;
      clearTimeout(read);
      clearTimeout(turn);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
      window.removeEventListener("pageshow", back);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, [link, over]);

  const card = cardOf(t, now);
  const changed = gone || Object.values(moved).some(Boolean);
  return (
    <>
      {gone ? (
        <Words {...GONE}>
          <GetTheApp />
        </Words>
      ) : (
        <View t={t} now={now} just={just} signedIn={signedIn} moved={moved} />
      )}
      {/* What changed by itself, for whoever can't see it */}
      <p role="status" className="sr-only">
        {changed && (gone ? GONE.title : [spoken(greet(t, now), t.title), card?.kind === "code" && card.admits, moved.said && t.says?.text].filter(Boolean).join(". "))}
      </p>
    </>
  );
}

/** On the page of a link that has stopped working: a copy kept here goes with it. */
export function Forget({ link }: { link: string }) {
  useEffect(() => void forget(link), [link]);
  return null;
}
