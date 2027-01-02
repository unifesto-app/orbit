"use client";

import { useEffect } from "react";
import { has } from "./keep";

/** The page began and its ticket never came: the signal went in between, and nothing else would end the wait. With a copy
 * here, the same address is asked for again, and the worker answers from it (worker.ts). */
export function Stalled() {
  useEffect(() => {
    const timer = setTimeout(async () => {
      const link = /^\/t\/([A-Za-z0-9_-]{32})$/.exec(location.pathname)?.[1];
      if (!link || !(await has(link))) return;
      const up = await fetch("/robots.txt", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
      if (!up && document.querySelector("[data-wait]")) location.reload();
    }, 8000);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
