"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CityPicker, useKeptCity } from "../city";
import s from "./week.module.css";

// What's on's client parts (plan F48 W4): the day rail and the Any city pill. Everything else is the server's.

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

/** The kept city, or Any city; a pick opens Explore on this week in that city (open question 6). */
export function AnyCity() {
  const city = useKeptCity() ?? undefined;
  const router = useRouter();
  const go = (name: string | undefined) => router.push(`/explore?${name ? `in=${encodeURIComponent(name)}&` : ""}when=week`);
  return (
    <CityPicker city={city} onPick={go} className={`button ${s.city}`}>
      <span className={s.cityName}>{city ?? "Any city"}</span>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </CityPicker>
  );
}
