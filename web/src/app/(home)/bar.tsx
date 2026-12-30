"use client";

import { usePathname, useRouter } from "next/navigation";
import { type RefObject, Suspense, useEffect, useRef, useState } from "react";
import { CityPicker, useKeptCity } from "../city";
import { exploreHref, readParams } from "./explore/params";
import s from "./shell.module.css";

/** The navbar's glass, and the flow bar's: dark over dark ground, light over light. A ground says which it is with
 * data-tone="light" or "dark" (Plane, the Pearl surfaces); unmarked is dark. Checked on scroll (once a frame), on resize
 * and on a new page. */
export function Bar({ className, children }: { className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const check = useRef<() => void>(undefined);
  const [tint, setTint] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const bar = ref.current!;
    let frame = 0;
    // ponytail: one point, the bar's centre; a light surface under only its edge doesn't switch it. Sample the ends too if
    // a page puts one there.
    const run = () => {
      frame = 0;
      const r = bar.getBoundingClientRect();
      const under = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((e) => !bar.contains(e) && !e.contains(bar));
      setTint(under?.closest("[data-tone]")?.getAttribute("data-tone") === "light" ? "light" : "dark");
    };
    const soon = () => (frame ||= requestAnimationFrame(run));
    check.current = soon;
    run();
    addEventListener("scroll", soon, { passive: true });
    addEventListener("resize", soon);
    return () => {
      removeEventListener("scroll", soon);
      removeEventListener("resize", soon);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div ref={ref} className={`lq sq ${className}`} data-tint={tint}>
      {children}
      {/* A page that knows its address only when asked streams this in (as nav-link.tsx's mark) */}
      <Suspense fallback={null}>
        <OnPage check={check} />
      </Suspense>
    </div>
  );
}

function OnPage({ check }: { check: RefObject<(() => void) | undefined> }) {
  const path = usePathname();
  useEffect(() => {
    check.current?.();
  }, [path, check]);
  return null;
}

/** The bar's city: the kept one, or Any city. A pick is kept; on Explore it also sets `in`, keeping the rest of the
 * search. A new page shuts the sheet. */
export function NavCity() {
  return (
    <Suspense fallback={<City />}>
      <PathCity />
    </Suspense>
  );
}

function PathCity() {
  return <City path={usePathname()} />;
}

function City({ path }: { path?: string }) {
  const city = useKeptCity() ?? undefined;
  const router = useRouter();
  const pick = (name: string | undefined) => {
    if (location.pathname !== "/explore") return;
    router.push(exploreHref(readParams(Object.fromEntries(new URLSearchParams(location.search))), { in: name }));
  };
  return (
    <CityPicker city={city} shutOn={path} onPick={pick} className={s.city}>
      <span>{city ?? "Any city"}</span>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3 4.5 3 3 3-3" />
      </svg>
    </CityPicker>
  );
}
