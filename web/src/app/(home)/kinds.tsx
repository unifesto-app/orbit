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
// ⏸ circle (KindsPause) holds it still for as long as you like (WCAG 2.2.2), on phones too, where there's no hover.
// `duo`: along the foot of the Duo's week screen while the scroll scene runs (hero.tsx; owner 17 Dec 2026), its ⏸ up by the
// week's location (week.tsx); `page`: the page's own copy, which the scene hides, as the week's.
export function Kinds({ duo, page }: { duo?: boolean; page?: boolean }) {
  const id = duo ? "kinds-duo" : "kinds";
  const track = useRef<HTMLDivElement>(null);

  // One loop is one list's width (a third of the track) at SPEED; measured again when the font loads or the width changes.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const fit = new ResizeObserver(() => el.style.setProperty("--loop", `${el.offsetWidth / 3 / SPEED}s`));
    fit.observe(el);
    return () => fit.disconnect();
  }, []);

  return (
    <section aria-labelledby={id} className={`${s.kinds} ${duo ? s.kindsDuo : page ? s.page : ""}`}>
      <h2 id={id} className="sr-only">
        Browse by kind
      </h2>
      <div className={`${s.res} ${s.line}`}>
        <div ref={track} className={s.track}>
          <List clone />
          <List />
          <List clone />
        </div>
      </div>
      <KindsPause />
    </section>
  );
}

/** The kinds line's ⏸ / ▶. It keeps its own state and the line reads it (week.module.css, :has), so it can sit apart
 * from the line: in the Duo, by the week's location (week.tsx), where the line's own one hides. */
export function KindsPause() {
  const [paused, setPaused] = useState(false);
  return (
    <button
      type="button"
      className={`button ${s.pause}`}
      data-paused={paused || undefined}
      aria-label={paused ? "Play the kinds" : "Pause the kinds"}
      onClick={() => setPaused(!paused)}
    >
      {/* Resolution has no ▶ or ⏸: ▶ is its ▲ turned a quarter right, ⏸ two of its I's */}
      <span aria-hidden="true" className={paused ? s.play : s.bars}>
        {paused ? "▲" : "II"}
      </span>
    </button>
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
