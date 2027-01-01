"use client";

import { CityPicker, useAskCity, useKeptCity } from "../../city";
import { DownIcon } from "./icons";
import s from "./navbar.module.css";

/** The kept city as the navbar says it; the painted copies draw it too. */
export function CityName() {
  return (
    <>
      <span className={s.name}>{useKeptCity() ?? "Any city"}</span>
      <DownIcon className={s.down} />
    </>
  );
}

/** The navbar's city and its sheet. A pick is kept and shown; while Home lists one city's worth it filters nothing (the
 * owner's second answer). */
export function City() {
  useAskCity();
  return (
    <CityPicker city={useKeptCity() ?? undefined} onPick={() => {}} className={s.city}>
      <CityName />
    </CityPicker>
  );
}
