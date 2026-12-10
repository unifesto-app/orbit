"use client";

import { useRouter } from "next/navigation";
import { CityPicker } from "../../city";
import type { Params } from "../../(site)/explore/params";
import { href } from "./href";
import s from "./explore.module.css";

/** The city pill: the URL's `in`, or Any city. A pick (kept in this browser by the picker) sets or clears `in` and keeps
 * the rest of the search, as the tab bar does on /explore. */
export function City({ p }: { p: Params }) {
  const router = useRouter();
  const here = href(p, {});
  return (
    <CityPicker city={p.in} shutOn={here} onPick={(name) => router.push(href(p, { in: name }))} className={`button ${s.city}`}>
      <span className={s.cityName}>{p.in ?? "Any city"}</span>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </CityPicker>
  );
}
