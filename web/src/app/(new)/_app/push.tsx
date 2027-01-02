"use client";

import { useEffect, useRef, useState } from "react";

/** The push comes up once, as its phone comes into view (phone.module.css). It never depends on this script to be seen:
 * until that says otherwise the push comes by itself, a moment after the page does. Then it's "here", with no move left
 * to play again when someone comes back to the page. */
export function Push({ children }: { children: React.ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  const [push, setPush] = useState<"soon" | "waits" | "comes" | "here">("soon");
  useEffect(() => {
    // A quarter of it: in a short or a much zoomed window half of a phone is never in view
    const look = new IntersectionObserver((all) => setPush((p) => (p === "here" || p === "comes" ? p : all.at(-1)!.intersectionRatio >= 0.25 ? "comes" : "waits")), { threshold: [0, 0.25] });
    look.observe(at.current!);
    return () => look.disconnect();
  }, []);
  return (
    <div ref={at} data-push={push} onAnimationEnd={() => setPush("here")}>
      {children}
    </div>
  );
}
