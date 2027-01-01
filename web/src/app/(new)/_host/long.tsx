"use client";

import { useEffect, useRef, useState } from "react";
import s from "./about.module.css";

/** Long words, cut at eight lines, with Read it all when that cuts anything. Without script they're all there. */
export function Long({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(true);
  useEffect(() => {
    if (open) return;
    const size = new ResizeObserver(() => setCut(box.current!.scrollHeight > box.current!.clientHeight + 2));
    size.observe(box.current!);
    return () => size.disconnect();
  }, [open]);
  return (
    <>
      <div ref={box} className={s.long} data-cut={open ? undefined : ""}>
        {children}
      </div>
      {(open || cut) && (
        <button type="button" aria-expanded={open} className={s.read} onClick={() => setOpen(!open)}>
          {open ? "Read less" : "Read it all"}
        </button>
      )}
      <noscript>
        <style>{"[data-cut]{display:block!important}"}</style>
      </noscript>
    </>
  );
}
