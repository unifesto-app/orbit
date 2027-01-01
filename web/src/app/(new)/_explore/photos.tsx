"use client";

import { useLayoutEffect, useRef } from "react";

/** The colours hold the cards' places, then each photo comes in as it arrives; one that can't be had leaves the colour.
 * Without JS the photos are simply there. New cards bring a new one of these. */
export function Photos() {
  const at = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const waiting = [...at.current!.parentElement!.querySelectorAll<HTMLImageElement>("img")].filter((i) => !i.complete || !i.naturalWidth);
    const here = (e: Event) => (e.target as Element).removeAttribute("data-wait");
    for (const i of waiting) {
      i.setAttribute("data-wait", "");
      i.addEventListener("load", here);
    }
    return () => {
      for (const i of waiting) {
        i.removeAttribute("data-wait");
        i.removeEventListener("load", here);
      }
    };
  }, []);
  return <span ref={at} hidden />;
}
