"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const sheet = useRef<HTMLDialogElement>(null);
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
    };
  }, [sections]);
  // The list beside the words scrolls by itself, and keeps the lit one in sight (only the list moves, never the page)
  useEffect(() => keep(list.current), [current]);
  // A modal <dialog> gives Esc, the focus trap, a page that's inert behind it, and the keyboard back to what opened it
  const show = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.focus({ preventScroll: true }); // Safari's click doesn't, and then there'd be nothing to go back to
    sheet.current?.showModal();
    setOpen(true);
    keep(sheet.current!.querySelector("nav"));
    sheet.current?.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
  };
  const shut = () => sheet.current?.close();
  // Shut when the page is left with it open (the browser's Back), or Next would bring it back stuck; and on a laptop,
  // where the list itself stands beside the words
  useLayoutEffect(() => {
    const el = sheet.current;
    const wide = matchMedia("(width >= 1080px)");
    const on = () => wide.matches && el?.close();
    wide.addEventListener("change", on);
    return () => {
      wide.removeEventListener("change", on);
      el?.close();
    };
  }, []);
  const links = (
    // role="list": Safari drops a list's semantics once its markers are styled away
    <ul role="list">
      {sections.map(({ id, title }) => (
        <li key={id}>
          <a href={`#${id}`} aria-current={id === current ? "location" : undefined}>
            {title}
          </a>
        </li>
      ))}
    </ul>
  );
  const here = (
    <p className={s.here}>
      <span className={b.name}>{sections.find(({ id }) => id === current)?.title}</span>
      <span className={s.page}>{title}</span>
    </p>
  );
  const bar = `${glass.paint} ${glass.blur} ${b.bar}`;
  return (
    <>
      <div ref={top} className={s.contents}>
        <button type="button" aria-haspopup="dialog" onClick={show} className={`${glass.btn} ${glass.clear} ${s.opens}`}>
          Contents
        </button>
        <nav ref={list} aria-label="Contents" className={s.list}>
          {links}
        </nav>
      </div>
      <div className={s.foot}>
        <div role="region" aria-label="Where you are" data-on={away ? "" : undefined} inert={!away} className={bar}>
          {here}
          <button type="button" aria-haspopup="dialog" onClick={show} className={`${glass.btn} ${glass.clear}`}>
            Contents
          </button>
        </div>
        {/* A bar of its own, over the one it was opened from, which the keyboard goes back to. A tap beside the list shuts it,
            and so does one of its links, on the way there. */}
        <dialog
          ref={sheet}
          aria-label="Contents"
          className={s.over}
          onClose={() => setOpen(false)}
          onClick={(e) => (e.target === e.currentTarget || (e.target as HTMLElement).closest("a")) && shut()}
        >
          <nav className={s.sheet}>
            {links}
          </nav>
          <div data-on={open ? "" : undefined} className={bar}>
            {here}
            <button type="button" onClick={shut} className={`${glass.btn} ${glass.bright}`}>
              Close
            </button>
          </div>
        </dialog>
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
