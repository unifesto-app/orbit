"use client";

import { allCities, type CategorySlug, categories } from "@orbit/contract";
import type { StaticImageData } from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CityPicker, useAskCity, useKeptCity } from "../city";
import comedy from "./_hero/comedy.webp";
import events from "./_hero/events.webp";
import fests from "./_hero/fests.webp";
import gaming from "./_hero/gaming.webp";
import hackathons from "./_hero/hackathons.webp";
import jams from "./_hero/jams.webp";
import meetups from "./_hero/meetups.webp";
import runClubs from "./_hero/run-clubs.webp";
import sports from "./_hero/sports.webp";
import workshops from "./_hero/workshops.webp";
import s from "./hero.module.css";
import w from "./week.module.css";

// The live hero's moving parts (hero.tsx): the city button in its header, and the Duo's screen.

/** The kept city and its state; picking one only keeps it. With none, Home asks once where you are. */
export function City() {
  useAskCity();
  const city = useKeptCity() ?? undefined;
  const state = city && allCities.find((c) => c.name === city)?.state;
  return (
    <CityPicker city={city} onPick={() => {}} className={s.city}>
      <span>
        <span>{city ?? "Any city"}</span>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </span>
      {state && <span>{state}</span>}
    </CityPicker>
  );
}

const ART: Record<CategorySlug, StaticImageData> = {
  comedy,
  jams,
  meetups,
  hackathons,
  fests,
  workshops,
  gaming,
  sports,
  "run-clubs": runClubs,
  events,
};
const N = categories.length;

const REDUCE = "(prefers-reduced-motion: reduce)";
const onReduce = (on: () => void) => {
  const m = matchMedia(REDUCE);
  m.addEventListener("change", on);
  return () => m.removeEventListener("change", on);
};

/** The Duo's screen: the pictures and the search. Every 5 s the next category fades in over the last; held while
 * hovered or while typing in the search (focus anywhere else, as on the ⏸, holds nothing), and by the ⏸ circle for
 * as long as you like (WCAG 2.2.2; touch has no hover); Comedy alone, and no circle, under Reduce Motion. Only the
 * current, last and next pictures are in the page, so the ten aren't fetched up front. */
export function Screen({ children }: { children: React.ReactNode }) {
  const still = useSyncExternalStore(onReduce, () => matchMedia(REDUCE).matches, () => false);
  const [step, setStep] = useState(0);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (still || hover || focus || paused) return;
    const t = setInterval(() => setStep((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [still, hover, focus, paused]);

  const cur = still ? 0 : step % N;
  const prev = still || !step ? -1 : (step - 1) % N;
  const next = still ? -1 : (step + 1) % N;

  return (
    <div
      className={s.screen}
      // a mouse only: a tap fires a hover that stays until a tap elsewhere, so ⏸ then ▶ would never resume
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={(e) => setFocus(!!e.target.closest("[role=search]"))}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocus(false)}
    >
      <div className={s.show}>
        {categories.map((c, i) => {
          if (i !== cur && i !== prev && i !== next) return null;
          return (
            <div
              key={c.slug}
              className={s.slide}
              style={{ opacity: i === next ? 0 : 1, zIndex: i === cur ? 2 : i === prev ? 1 : 0 }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ART[c.slug].src} width={ART[c.slug].width} height={ART[c.slug].height} alt="" decoding="async" />
            </div>
          );
        })}
        <div className={s.label}>
          <span aria-hidden="true" className={s.res}>
            |
          </span>
          <span>{categories[cur].label}</span>
        </div>
        <button
          type="button"
          className={`button ${s.pause}`}
          aria-label={paused ? "Play" : "Pause"}
          onClick={() => setPaused(!paused)}
        >
          {/* the kinds line's glyphs (kinds.tsx): ▶ is Resolution's ▲ turned, ⏸ two of its I's */}
          <span aria-hidden="true" className={paused ? w.play : w.bars}>
            {paused ? "▲" : "II"}
          </span>
        </button>
      </div>
      {children}
    </div>
  );
}
