"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import s from "./top.module.css";

type Day = { key: string; label: string; href: string };

const SOON = 150; // a day that comes sooner never shows the grey cards

/** The days: tonight and tomorrow in words, five dates, and the week. The one pressed is lit at once, and while its
 * events are slow to come the page shows where they'll be (data-going, cards.module.css). Plain links without JS. */
export function Days({ days, lit, children }: { days: Day[]; lit: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const [going, start] = useTransition();
  const [to, setTo] = useState<Day | null>(null);
  const [slow, setSlow] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const on = going && to ? to.key : lit;

  useEffect(() => {
    if (!going) return;
    const page = group.current!.closest("[data-explore]")!;
    const timer = setTimeout(() => {
      page.setAttribute("data-going", "");
      setSlow(true);
    }, SOON);
    return () => {
      clearTimeout(timer);
      page.removeAttribute("data-going");
      setSlow(false);
    };
  }, [going]);

  const pick = (day: Day, near: boolean) => (
    <Link
      key={day.key}
      href={day.href}
      scroll={false}
      aria-current={day.key === on ? "true" : undefined}
      className={`${near ? "res" : "num"} ${s.day}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (day.key === on) return; // it's the one that's shown, or on its way
        setTo(day);
        start(() => router.push(day.href, { scroll: false }));
      }}
    >
      <span>{day.label}</span>
    </Link>
  );

  return (
    <div className={s.days}>
      <div ref={group} role="group" aria-label="Day" className={s.picks}>
        <div className={s.near}>{days.slice(0, 2).map((d) => pick(d, true))}</div>
        <div className={s.dates}>{days.slice(2).map((d) => pick(d, false))}</div>
      </div>
      {children}
      <p role="status" className="sr-only">
        {slow && to && `Loading ${to.label}`}
      </p>
    </div>
  );
}
