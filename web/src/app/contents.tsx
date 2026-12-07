"use client";

import { useEffect, useState } from "react";
import styles from "./shell.module.css";

// A reading page's contents list; the pearl (--pearl, set by the layout) marks the section you're reading, first match:
// 1. the section a contents link (the URL's #) went to, while its top is still in the upper half of the screen (on a
//    short page the jump ends at the bottom, where scrolling alone can't tell the last few sections apart);
// 2. the last section, once the page can't scroll further (short last sections never reach the top);
// 3. the last section whose top has passed 120px (a link lands it at 96px, its scroll-margin), else the first.
export function Contents({ sections }: { sections: readonly { id: string; title: string }[] }) {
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
  return (
    <nav aria-label="Sections" className={styles.toc}>
      {sections.map(({ id, title }) => (
        <a key={id} href={`#${id}`} className={id === current ? styles.cur : undefined} aria-current={id === current ? "location" : undefined}>
          {title}
        </a>
      ))}
    </nav>
  );
}
