"use client";

import { useEffect, useState } from "react";
import glass from "../_shell/glass.module.css";
import s from "./bar.module.css";
import { useMine } from "./mine";
import type { Choice } from "./rules";

const BUTTON = 44; // the ticket's button is the top of its part, this tall

/** The ticket, tucked into a bar at the foot of the window whenever its own button isn't on screen, from the first screen on
 * if need be (README): what's picked, when, and the same button. The footer makes room for it. `id`: the part of the ticket
 * with its button. */
export function Bar({ id, picks, big, when, waiting, children, ...rest }: { id: string; picks: Choice[]; big: string; when: string; waiting: boolean; children: React.ReactNode; "data-21"?: "" }) {
  const { picked, waits } = useMine();
  const [away, setAway] = useState(false);
  useEffect(() => {
    const part = document.getElementById(id);
    if (!part) return;
    const look = new IntersectionObserver(
      (all) => {
        const { top } = all.at(-1)!.boundingClientRect;
        setAway(top + BUTTON <= 0 || top + BUTTON > window.innerHeight);
      },
      { threshold: Array.from({ length: 11 }, (_, i) => i / 10) },
    );
    look.observe(part);
    return () => {
      look.disconnect();
      setAway(false); // Next keeps a page that was left, and its bar would go on making room under the next one's footer
    };
  }, [id]);
  // Once they're on the waitlist, or it's full, there's nothing left to press
  const done = waiting && waits.state?.out === false && (waits.state.n > 0 || !!waits.state.full);
  const on = away && !done;
  const one = picks.find((p) => p.id === picked);
  return (
    <div {...rest} role="region" aria-label="Your ticket" className={`${glass.btn} ${s.bar}`} data-on={on ? "" : undefined} inert={!on}>
      <p className={s.words}>
        <span className={s.top}>
          <span className="num">{one?.price ?? big}</span>
          {one && <span>{one.name}</span>}
        </span>
        <span className={`num ${s.when}`}>{when}</span>
      </p>
      {children}
    </div>
  );
}
