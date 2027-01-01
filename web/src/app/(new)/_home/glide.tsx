"use client";

import { useEffect, useRef } from "react";
import s from "./tonight.module.css";

/** The one underline that glides to the picked date (move 2). Until it runs, and for the two words, which have none, the
 * rail's own CSS says what's picked. */
export function Glide() {
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = line.current!;
    const rail = el.parentElement!;
    el.setAttribute("data-live", "");
    const move = (): void => {
      const date = rail.querySelector<HTMLElement>("input:checked + [data-date]");
      if (!date) return el.removeAttribute("data-on");
      el.style.setProperty("--x", `${date.offsetLeft}px`);
      el.style.setProperty("--y", `${date.offsetTop + date.offsetHeight - 2}px`);
      el.style.setProperty("--w", `${date.offsetWidth}px`);
      void el.offsetWidth; // placed first, so coming from a word it appears there instead of gliding in from the edge
      el.setAttribute("data-on", "");
    };
    rail.addEventListener("change", move);
    const sized = new ResizeObserver(move); // also its first run
    sized.observe(rail);
    return () => {
      rail.removeEventListener("change", move);
      sized.disconnect();
    };
  }, []);
  return <span ref={line} className={s.line} />;
}
