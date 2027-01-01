"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import s from "./clock.module.css";

/** Asks for the page again when something on it changes by the hour: the day's word at midnight, the last hour's minutes,
 * the start, the end, a ticket going on sale. `at`: that moment, and `now` when the page was made: what's counted is the time
 * between them, so a phone whose clock is wrong is right all the same. A page left in the background asks when it's
 * looked at again. */
export function Clock({ at, now }: { at: number | null; now: number }) {
  const router = useRouter();
  const made = useRef({ now: 0, here: 0 }); // the page's own time, and this phone's when it came; kept while Next keeps the page
  useEffect(() => {
    if (made.current.now !== now) made.current = { now, here: Date.now() };
  }, [now]);
  // By the moment alone: two waits in a row can be as long as each other, and the second would never be counted
  useEffect(() => {
    if (at === null) return;
    const due = made.current.here + at - made.current.now + 1000;
    let live = true;
    let asking = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      if (!live || asking || document.visibilityState !== "visible" || Date.now() < due) return;
      clearTimeout(timer); // one try at a time, however it came
      asking = true;
      // Only once the site answers: a phone that has just woken may have no signal yet, and a refresh that fails takes
      // the whole page with it
      const up = await fetch("/robots.txt", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
      if (!live) return;
      if (up) return router.refresh();
      asking = false;
      timer = setTimeout(ask, 15_000);
    };
    timer = setTimeout(ask, Math.max(due - Date.now(), 0) + 100); // never past a day: midnight is always among the changes
    document.addEventListener("visibilitychange", ask);
    window.addEventListener("online", ask);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", ask);
      window.removeEventListener("online", ask);
    };
  }, [at, router]);
  return null;
}

type Said = { word: string; res: boolean };

/** The day's word. When it changes with the page open, the new one wipes over the old. */
export function Word({ word, res, className }: Said & { className: string }) {
  const [now, setNow] = useState<Said>({ word, res });
  const [was, setWas] = useState<Said | null>(null);
  if (now.word !== word) {
    setWas(now);
    setNow({ word, res });
  }
  const classOf = (x: Said) => (x.res ? `res ${className}` : className);
  const long = (x: Said) => (x.word === "tomorrow" ? "" : undefined);
  return (
    <span className={s.word}>
      {was && (
        <span key={was.word} aria-hidden="true" data-long={long(was)} className={`${classOf(was)} ${s.was}`} onAnimationEnd={() => setWas(null)}>
          {was.word}
        </span>
      )}
      <span key={now.word} data-long={long(now)} className={was ? `${classOf(now)} ${s.now}` : classOf(now)}>
        {now.word}
      </span>
    </span>
  );
}
