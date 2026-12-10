"use client";

import { categories } from "@orbit/contract";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import s from "./week.module.css";

/** The line's speed in px a second, the same at every word size. */
const SPEED = 50;

// The kinds line (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W4): the 10 categories in one Resolution
// line, each to Explore. Since 11 Dec it moves right to left on its own (week.module.css). The track holds the list
// three times: the middle one is the real list, the hidden ones on each side keep the left margin and the right edge
// full, so the loop has no seam. With reduced motion only the real list shows, as a row that scrolls by hand. The glass
// ⏸ circle holds it still for as long as you like (WCAG 2.2.2), on phones too, where there's no hover.
export function Kinds() {
  const track = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  // One loop is one list's width (a third of the track) at SPEED; measured again when the font loads or the width changes.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const fit = new ResizeObserver(() => el.style.setProperty("--loop", `${el.offsetWidth / 3 / SPEED}s`));
    fit.observe(el);
    return () => fit.disconnect();
  }, []);

  return (
    <section aria-labelledby="kinds" className={s.kinds}>
      <h2 id="kinds" className="sr-only">
        Browse by kind
      </h2>
      <div className={`${s.res} ${s.line}`} data-paused={paused || undefined}>
        <div ref={track} className={s.track}>
          <List clone />
          <List />
          <List clone />
        </div>
      </div>
      <button type="button" className={`button ${s.pause}`} aria-label={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)}>
        {/* Resolution has no ▶ or ⏸: ▶ is its ▲ turned a quarter right, ⏸ two of its I's */}
        <span aria-hidden="true" className={paused ? s.play : s.bars}>
          {paused ? "▲" : "II"}
        </span>
      </button>
    </section>
  );
}

/** The 10 kinds, a ✦ after each, the last one too, so the loop's join looks like every other gap. A clone is out of
 * the accessibility tree and the tab order, so screen readers and keyboards meet one list. */
function List({ clone = false }: { clone?: boolean }) {
  return (
    <div className={s.list} aria-hidden={clone || undefined}>
      {categories.map((c) => (
        <Fragment key={c.slug}>
          <Link href={`/explore?category=${c.slug}`} tabIndex={clone ? -1 : undefined}>
            {c.label}
          </Link>
          <span aria-hidden="true" className={s.star}>
            ✦
          </span>
        </Fragment>
      ))}
    </div>
  );
}
