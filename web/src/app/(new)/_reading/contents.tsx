"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import b from "../_company/bar.module.css";
import glass from "../_shell/glass.module.css";
import s from "./contents.module.css";

type Part = { id: string; title: string };

// The contents of a page to read. On a laptop the list stands beside the words, on a tablet above them, and on a phone it
// opens in a sheet. Once it's gone from the top of a phone or a tablet, a bar at the foot says where you are and opens the
// sheet. The section you're in is the first match of:
// 1. the section a contents link (the URL's #) went to, while its top is still in the upper half of the screen (on a
//    short page the jump ends at the bottom, where scrolling alone can't tell the last few sections apart);
// 2. the last section, once the page can't scroll further (short last sections never reach the top);
// 3. the last section whose top has passed under the navbar (a link lands it just there), else the first.
export function Contents({ title, sections }: { title: string; sections: readonly Part[] }) {
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.id);
  const [away, setAway] = useState(false); // the list, or its button, has gone off the top
  const [open, setOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement>(null); // where the keyboard goes back to
  useEffect(() => {
    const els = sections.map(({ id }) => document.getElementById(id)).filter((el) => el !== null);
    let frame = 0;
    const pick = () => {
      frame = 0;
      const at = (el: HTMLElement) => el.getBoundingClientRect().top;
      const landed = els[0] ? parseFloat(getComputedStyle(els[0]).scrollMarginTop) + 24 : 0;
      const linked = els.find((el) => `#${el.id}` === location.hash && at(el) >= 0 && at(el) < innerHeight / 2);
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      const passed = els.filter((el) => at(el) <= landed);
      setCurrent((linked ?? (atEnd ? els.at(-1) : (passed.at(-1) ?? els[0])))?.id);
      setAway(top.current!.getBoundingClientRect().bottom < 0);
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
      setAway(false); // Next keeps a page that was left, and its bar would go on making room under the next one's footer
      setOpen(false);
    };
  }, [sections]);
  // The list beside the words scrolls by itself, and keeps the lit one in sight (only the list moves, never the page)
  useEffect(() => keep(list.current), [current]);
  // Shut by hand, the keyboard goes back to what opened it; a link leaves it where it went
  const shut = useCallback(() => {
    setOpen(false);
    opener.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!open) return;
    keep(sheet.current);
    sheet.current?.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
    const close = (e: KeyboardEvent) => e.key === "Escape" && shut();
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open, shut]);
  const toggle = (e: React.MouseEvent<HTMLElement>) => {
    if (open) return shut();
    opener.current = e.currentTarget;
    setOpen(true);
  };
  const links = (go?: () => void) =>
    sections.map(({ id, title }) => (
      <li key={id}>
        <a href={`#${id}`} aria-current={id === current ? "location" : undefined} onClick={go}>
          {title}
        </a>
      </li>
    ));
  const on = away || open;
  return (
    <>
      <div ref={top} className={s.contents}>
        <button type="button" aria-expanded={open} onClick={toggle} className={`${glass.btn} ${glass.clear} ${s.opens}`}>
          Contents
        </button>
        {/* role="list": Safari drops a list's semantics once its markers are styled away */}
        <nav ref={list} aria-label="Contents" className={s.list}>
          <ul role="list">{links()}</ul>
        </nav>
      </div>
      <div className={s.foot} data-open={open ? "" : undefined}>
        {open && (
          <>
            <div className={s.shade} onClick={shut} />
            <nav ref={sheet} aria-label="Contents" className={s.sheet}>
              <ul role="list">{links(() => setOpen(false))}</ul>
            </nav>
          </>
        )}
        <div role="region" aria-label="Where you are" data-on={on ? "" : undefined} inert={!on} className={`${glass.paint} ${glass.blur} ${b.bar}`}>
          <p className={s.here}>
            <span className={b.name}>{sections.find(({ id }) => id === current)?.title}</span>
            <span className={s.page}>{title}</span>
          </p>
          <button type="button" aria-expanded={open} onClick={toggle} className={`${glass.btn} ${open ? glass.bright : glass.clear}`}>
            {open ? "Close" : "Contents"}
          </button>
        </div>
      </div>
    </>
  );
}

function keep(list: HTMLElement | null) {
  const lit = list?.querySelector<HTMLElement>("[aria-current]");
  if (!list || !lit) return;
  const at = lit.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (at < 0 || at + lit.offsetHeight > list.clientHeight) list.scrollTop += at + lit.offsetHeight / 2 - list.clientHeight / 2;
}
