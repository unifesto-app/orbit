"use client";

import { useEffect, useRef, useState } from "react";
import { lit } from "./defs";
import c from "./legal.module.css";

// A reading page's contents (plan F48 W22; Terms and Privacy boards, Take 1, 11 Dec 2026): a 14px lit pearl marks the
// section you're reading and the rest are grey. From 1024 it's a sticky column; narrower, a glass "Contents" pill (a
// native <details>) opens the same list. The marked section is the first match of:
// 1. the section a contents link (the URL's #) went to, while its top is still in the upper half of the screen (on a
//    short page the jump ends at the bottom, where scrolling alone can't tell the last few sections apart);
// 2. the last section, once the page can't scroll further (short last sections never reach the top);
// 3. the last section whose top has passed 120px (a link lands it at 24px, its scroll-margin), else the first.
// `dense` is for a long list (Privacy's 25): smaller rows, and the column scrolls on its own if taller than the screen.
export function Contents({ sections, dense }: { sections: readonly { id: string; title: string }[]; dense?: boolean }) {
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.id);
  useEffect(() => {
    const els = sections.map(({ id }) => document.getElementById(id)).filter((el) => el !== null);
    let frame = 0;
    const pick = () => {
      frame = 0;
      const top = (el: HTMLElement) => el.getBoundingClientRect().top;
      const linked = els.find((el) => `#${el.id}` === location.hash && top(el) >= 0 && top(el) < innerHeight / 2);
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      const passed = els.filter((el) => top(el) <= 120);
      setCurrent((linked ?? (atEnd ? els.at(-1) : (passed.at(-1) ?? els[0])))?.id);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(pick);
    };
    onScroll();
    // hashchange too: a link to a section already on screen at the bottom doesn't scroll.
    for (const type of ["scroll", "resize", "hashchange"]) addEventListener(type, onScroll, { passive: true });
    return () => {
      for (const type of ["scroll", "resize", "hashchange"]) removeEventListener(type, onScroll);
      cancelAnimationFrame(frame);
    };
  }, [sections]);
  // A column that scrolls on its own keeps the marked section in sight (only the column moves, never the page).
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = nav.current;
    const mark = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !mark) return;
    if (mark.offsetTop < list.scrollTop || mark.offsetTop + mark.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = mark.offsetTop + mark.offsetHeight / 2 - list.clientHeight / 2;
  }, [current]);
  // role="list": Safari drops a list's semantics once its markers are styled away
  const list = (
    <ol role="list" className={c.list}>
      {sections.map(({ id, title }) => (
        <li key={id}>
          <a href={`#${id}`} aria-current={id === current ? "location" : undefined}>
            {id === current && (
              <svg aria-hidden="true" viewBox="0 0 100 110" className={c.pearl}>
                <use href={`#${lit.pearl}`} />
              </svg>
            )}
            {title}
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <>
      <nav ref={nav} aria-label="Contents" className={dense ? `${c.side} ${c.dense}` : c.side}>
        {list}
      </nav>
      <details className={c.pick}>
        <summary className="button">
          Contents
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={c.chev}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <nav aria-label="Contents">{list}</nav>
      </details>
    </>
  );
}
