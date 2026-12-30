"use client";

import { type ReactNode, useEffect, useRef } from "react";
import ui from "./ui.module.css";

// The status tabs' strip. On a phone it can be wider than the screen (Requests has five): bring the open tab into it, as
// nothing else on the page names the status. Only the strip moves, never the page.
export function TabStrip({ label, on, children }: { label: string; on?: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = nav.current;
    const tab = strip?.querySelector('[aria-current="page"]');
    if (!strip || !tab) return;
    const s = strip.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.right > s.right) strip.scrollLeft += t.right - s.right;
    else if (t.left < s.left) strip.scrollLeft -= s.left - t.left;
  }, [on]);
  return (
    <nav ref={nav} aria-label={label} className={ui.tabs}>
      {children}
    </nav>
  );
}
