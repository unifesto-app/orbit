"use client";

import { useEffect, useState } from "react";
import b from "../_company/bar.module.css";
import glass from "../_shell/glass.module.css";
import s from "./apply-bar.module.css";

const CLEAR = 104; // the bar and its room: the letter is on screen once its title stands above them

/** On a phone, Apply again at the foot once the one at the top has gone, until the letter is on screen. */
export function ApplyBar({ title }: { title: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const top = document.getElementById("to-apply");
    if (!top) return;
    const place = () => {
      const letter = document.getElementById("apply");
      // No box: it's gone with the letter, once that's sent
      const gone = top.getClientRects().length > 0 && top.getBoundingClientRect().bottom < 0;
      setOn(gone && !!letter && letter.getBoundingClientRect().top > innerHeight - CLEAR);
    };
    place();
    for (const type of ["scroll", "resize"]) addEventListener(type, place, { passive: true });
    return () => {
      for (const type of ["scroll", "resize"]) removeEventListener(type, place);
      setOn(false); // Next keeps a page that was left, and its bar would go on making room under the next one's footer
    };
  }, []);
  return (
    <div className={s.phone}>
      <div role="region" aria-label="Apply" data-on={on ? "" : undefined} inert={!on} className={`${glass.paint} ${glass.blur} ${b.bar}`}>
        <span className={b.name}>{title}</span>
        <a href="#apply" className={`${glass.btn} ${glass.bright}`}>
          Apply
        </a>
      </div>
    </div>
  );
}
