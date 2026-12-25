"use client";

import { allCities, type CategorySlug, categories } from "@orbit/contract";
import type { StaticImageData } from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { settleTo } from "./stops";
import w from "./week.module.css";

// The live hero's moving parts (hero.tsx): the city button in its header, and the Duo's screen.

/** When the scroll scene runs, as hero.module.css and week.module.css have it (with animation-timeline: scroll()). */
const SCENE = "(width >= 768px) and (height >= 560px) and (orientation: landscape) and (prefers-reduced-motion: no-preference)";
/** And the phone's own, one window of scroll (hero.module.css, ticket.module.css). */
const PHONE = "(width >= 360px) and (width < 768px) and (height >= 560px) and (device-height >= 740px) and (orientation: portrait) and (prefers-reduced-motion: no-preference)";
const ENDS = () => "onscrollend" in window;

/** The Duo's stage. The move itself is CSS, run by the browser's scroll (hero.module.css): hero → the week's section →
 * the next, where it folds shut. This lets only the face on show take taps; the one off show stays in the tab order and
 * for screen readers, and focus going into it scrolls to its section. It also lets no scroll stop between those
 * sections: one that ends between two goes on, smoothly, to the next or back to the last, whichever way it was going
 * (stops.ts). Without the scene (SCENE) the hero is
 * at rest, so none of this runs. A phone's scene (PHONE) has no such stops: a fling would fight them. */
export function Stage({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!CSS.supports("animation-timeline: scroll()")) return;
    const stage = ref.current!;
    const week = stage.querySelector("[data-face=week]");
    const wide = matchMedia(SCENE);
    const phone = matchMedia(PHONE);
    const scene = () => wide.matches || phone.matches;
    let last = scrollY;
    let down = true;
    let faces = "";
    let timer = 0;
    // the hero's top, the week's section and the one where it shuts (each a window tall)
    const stops = () => [0, stage.offsetHeight, stage.offsetHeight + innerHeight];
    const go = (top: number) => scrollTo({ top, behavior: "smooth" });
    const settle = () => {
      const to = settleTo(scrollY, stops(), down);
      if (wide.matches && to !== null) go(to);
    };
    const onScroll = () => {
      if (scrollY !== last) down = scrollY > last;
      last = scrollY;
      // the week takes taps from halfway into its section until it has mostly gone, a quarter way to the next
      const h = stage.offsetHeight;
      const past = scrollY > h / 2;
      const heroOff = past && (phone.matches || (wide.matches && !!week)); // with nothing on, the pictures and their ⏸ stay; a phone turns its back
      const weekOn = heroOff && wide.matches && scrollY < h + innerHeight / 4;
      if (faces !== `${heroOff}${weekOn}`) {
        faces = `${heroOff}${weekOn}`;
        stage.querySelectorAll("[data-face=hero]").forEach((e) => e.toggleAttribute("data-off", heroOff));
        week?.toggleAttribute("data-off", !weekOn);
      }
      if (ENDS()) return;
      clearTimeout(timer);
      timer = window.setTimeout(settle, 140); // no scrollend (Safari before 26.2): a pause means it ended
    };
    // a tab, or a screen reader's cursor, going into the face off show: on to its section (not a click, which a glide
    // starting under the pointer could make miss)
    let left: Element | null = null; // what had focus when the window lost it: it gets it back on return, which is no move
    const onLeave = () => (left = document.activeElement);
    const onFocus = (e: FocusEvent) => {
      const at = e.target as Element;
      const back = at === left;
      left = null;
      if (back) return;
      if (!at.matches(":focus-visible")) return;
      const face = at.closest("[data-face]")?.getAttribute("data-face");
      // On a phone the search is tapped where it is: only once it's turned away does the page go back to it. The ticket's
      // words there are unseen till the Duo has landed.
      if (phone.matches && face === "hero" && scrollY <= stage.offsetHeight / 2) return;
      const words = phone.matches && at.closest("[data-beside]");
      const to = face === "hero" ? 0 : face === "week" || words ? stops()[1] : null;
      if (scene() && to !== null && Math.abs(scrollY - to) > 2) go(to);
    };
    // #app lands on the page's own ticket section, which is unseen here: the keyboard goes on from the words beside the Duo
    const onHash = () => {
      if (scene() && location.hash === "#app") document.querySelector<HTMLElement>("[data-beside]")?.focus({ preventScroll: true });
    };
    onScroll();
    onHash();
    addEventListener("hashchange", onHash);
    addEventListener("blur", onLeave);
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("scrollend", settle);
    wide.addEventListener("change", onScroll);
    phone.addEventListener("change", onScroll);
    document.addEventListener("focusin", onFocus);
    return () => {
      removeEventListener("hashchange", onHash);
      removeEventListener("blur", onLeave);
      removeEventListener("scroll", onScroll);
      removeEventListener("scrollend", settle);
      wide.removeEventListener("change", onScroll);
      phone.removeEventListener("change", onScroll);
      document.removeEventListener("focusin", onFocus);
      clearTimeout(timer);
    };
  }, []);
  return (
    <div ref={ref} className={s.stage}>
      {children}
    </div>
  );
}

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
 * current, last and next pictures are in the page, so the ten aren't fetched up front. `week`: the face the scroll
 * scene crosses to (Stage). */
export function Screen({ children, week }: { children: React.ReactNode; week?: React.ReactNode }) {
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
      <div className={s.show} data-face="hero">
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
      {week && (
        <div className={s.weekFace} data-face="week" data-off>
          {week}
        </div>
      )}
    </div>
  );
}
