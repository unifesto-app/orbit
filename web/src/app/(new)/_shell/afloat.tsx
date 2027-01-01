"use client";

import { useEffect, useRef } from "react";
import s from "./navbar.module.css";

/** Marks <html data-afloat> once the page has left its top, for the navbar's two shapes. One watched pixel, so nothing
 * runs while the page scrolls. */
export function Afloat() {
  const top = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const html = document.documentElement;
    const io = new IntersectionObserver(([e]) => html.toggleAttribute("data-afloat", !e!.isIntersecting));
    io.observe(top.current!);
    return () => {
      io.disconnect();
      html.removeAttribute("data-afloat"); // Next keeps a page it left in the DOM
    };
  }, []);
  return <span ref={top} className={s.top} />;
}
