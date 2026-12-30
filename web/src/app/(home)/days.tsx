"use client";

import { useState } from "react";
import s from "./week.module.css";

// What's on's client part (plan F48 W4): the day rail. Everything else is the server's.

/** The day rail over the 7 days' cards, all in the first HTML; the picked day shows, the others are hidden. Today is
 * picked on the first render, so the server's HTML is the first paint. */
export function Days({ days, panels }: { days: { n: string; label: string; name: string }[]; panels: React.ReactNode[] }) {
  const [picked, pick] = useState(0);
  return (
    <>
      <div className={s.days} role="group" aria-label="Pick a day">
        {days.map((d, i) => (
          <button key={i} type="button" className={s.day} aria-label={d.name} aria-pressed={i === picked} onClick={() => pick(i)}>
            <span>
              <span className={`num ${s.n}`}>{d.n}</span>
              <span className={s.label}>{d.label}</span>
            </span>
          </button>
        ))}
      </div>
      {panels.map((p, i) => (
        <div key={i} hidden={i !== picked}>
          {p}
        </div>
      ))}
    </>
  );
}
