"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import glass from "../_shell/glass.module.css";
import s from "./run.module.css";

/** The long picture's own scroller: by touch, trackpad and keys as the browser has it, and by the round arrows, which go by
 * the whole nights that fit. `dates`: a list that takes the picture's place, behind `all`. */
export function Walk({ all, dates, arrows, children }: { all: string | null; dates: React.ReactNode; arrows: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const walk = useRef<Animation>(null);
  const [turned, setOpen] = useState(false);
  const open = turned && !!all; // a night that ends can leave too few for a list
  const [start, setStart] = useState(true);
  const [end, setEnd] = useState(true); // until it's been looked at, neither arrow goes anywhere
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return; // they've left the page
    setStart(el.scrollLeft <= 1);
    setEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 1);
  }, []);
  useEffect(() => {
    const el = scroller.current!;
    const size = new ResizeObserver(measure);
    size.observe(el);
    size.observe(el.firstElementChild!);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      size.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [measure]);

  const step = (way: 1 | -1) => {
    const el = scroller.current!;
    const list = el.firstElementChild!;
    const part = list.firstElementChild!.getBoundingClientRect().width;
    const edge = parseFloat(getComputedStyle(el).scrollPaddingLeft);
    const fit = Math.max(1, Math.floor((el.clientWidth - edge) / part));
    const was = el.scrollLeft;
    const left = new DOMMatrix(getComputedStyle(list).transform).e; // of a walk still going
    walk.current?.cancel(); // first: moved aside, the list would seem longer than it is
    el.style.scrollSnapType = "none";
    el.scrollLeft = (Math.round(was / part) + way * fit) * part;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return void (el.style.scrollSnapType = "");
    // It's there at once, and seems to walk: the browser's own smooth scroll has no length to set. Snapping would follow
    // the nights as they move and undo it, so it waits
    const going = list.animate([{ transform: `translateX(${el.scrollLeft - was + left}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" });
    walk.current = going;
    going.onfinish = () => {
      el.style.scrollSnapType = "";
      measure(); // it seemed longer while it walked
    };
  };
  const turn = () => {
    flushSync(() => setOpen(!open));
    // The list is taller than the picture, so closing it would leave them further down the page than they were
    if (open) box.current!.scrollIntoView({ block: "nearest" });
  };

  const fits = start && end;
  const arrow = (way: 1 | -1, name: string, off: boolean, d: string) => (
    <button type="button" aria-label={name} aria-disabled={off} className={`${glass.btn} ${glass.clear} ${s.arrow}`} onClick={() => off || step(way)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </button>
  );
  return (
    <div ref={box} className={s.walk} data-open={open ? "" : undefined}>
      <div ref={scroller} className={s.scroller}>
        <ol role="list">{children}</ol>
      </div>
      {dates}
      {(all || arrows) && (
        <div className={s.foot} data-all={all ? "" : undefined}>
          {all ? (
            <button type="button" aria-expanded={open} className={`${glass.btn} ${glass.clear}`} onClick={turn}>
              {open ? "Show fewer" : all}
            </button>
          ) : (
            <span />
          )}
          {arrows && (
            <span className={s.arrows} data-fits={fits ? "" : undefined}>
              {arrow(-1, "Earlier", start, "m15 5-7 7 7 7")}
              {arrow(1, "Later", end, "m9 5 7 7-7 7")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
