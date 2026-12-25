"use client";

import type { VenueWeek } from "@orbit/contract";
import Link from "next/link";
import { type CSSProperties, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { clock } from "../../../home";
import { dayWords, releaseLine } from "../../../venue";
import { addDays, type Block, claimWords, column, dayKey, HOUR_PX, hourWord, linesIn, type More, nowAt, place, rangeWords, type Said, spanOf, type WeekDay } from "../../../week";
import ui from "../../ui.module.css";
import { NoKinds, tryIt, useFresh } from "./counter";
import { checkIn, release } from "./counter-actions";
import { Figs } from "./figs";
import home from "./home.module.css";
import t from "./today.module.css";
import { Views } from "./views";
import styles from "./week.module.css";

// The week (WEB47): its header, the seven days, the hours down and the bookings as blocks. Wide, all seven columns, each
// day's number a link to it in Day; narrow (week.module.css's container query), the seven are chips that pick one column.
// A block opens its popover with what Today can do to that claim now: Check in, Release.
export function WeekGrid({ host, admin, week, now }: { host: string; admin: boolean; week: VenueWeek; now: number }) {
  const [refreshing, refresh] = useFresh();
  const { days } = week;
  const from = dayKey(days[0].opening.day);
  const at = days.findIndex((d) => d.opening.day === week.today);
  const [picked, setPicked] = useState(Math.max(at, 0));
  const live = new Map(week.stations.filter((s) => !s.archived).map((s) => [s.id, s]));
  const to = (n: number) => `/${host}?view=week&from=${addDays(from, n)}`;
  // A day in Day: today's own page, or that date's.
  const dayHref = (i: number) => (i === at ? `/${host}` : `/${host}?day=${dayKey(days[i].opening.day)}`);

  return (
    <>
      <header className={t.header}>
        <h1 className={ui.h1}>{rangeWords(days)}</h1>
        <Views host={host} view="week" />
        <span className={t.line}>
          <Figs text={`As of ${clock(new Date(now).toISOString())}`} />
        </span>
        <button type="button" className={`${home.btn} ${t.go}`} disabled={refreshing} onClick={refresh}>
          Refresh
        </button>
        <nav aria-label="Weeks" className={home.btns}>
          <Turn href={to(-7)} label="Previous week" d="M10 3 5 8l5 5" />
          <Link href={`/${host}?view=week`} aria-current={at >= 0 ? "date" : undefined} className={`${home.btn} ${t.go}`}>
            This week
          </Link>
          <Turn href={to(7)} label="Next week" d="m6 3 5 5-5 5" />
        </nav>
      </header>
      {live.size === 0 ? (
        <NoKinds host={host} admin={admin} />
      ) : (
        <div className={styles.week}>
          <div className={styles.days}>
            {days.map((d, i) => (
              <Link key={i} href={dayHref(i)} aria-label={dayLabel(d, i === at)} className={styles.chip} data-today={i === at ? "" : undefined}>
                <Num d={d} />
              </Link>
            ))}
          </div>
          <div role="group" aria-label="Pick a day" className={styles.chips}>
            {days.map((d, i) => (
              <button key={i} type="button" aria-pressed={i === picked} aria-label={dayLabel(d, i === at)} className={styles.chip} data-today={i === at ? "" : undefined} onClick={() => setPicked(i)}>
                <Num d={d} />
              </button>
            ))}
          </div>
          <Grid host={host} days={days} live={live} now={now} picked={picked} dayHref={dayHref} />
        </div>
      )}
    </>
  );
}

const dayLabel = (d: WeekDay, today: boolean) => `${dayWords(d.opening.day)}${today ? ", today" : ""}`;
function Num({ d }: { d: WeekDay }) {
  const [wd, n] = dayWords(d.opening.day).split(" ");
  return (
    <>
      <span className={`num ${styles.big}`}>{n}</span>
      <span className={styles.wd}>{wd}</span>
    </>
  );
}

function Turn({ href, label, d }: { href: string; label: string; d: string }) {
  return (
    <Link href={href} aria-label={label} className={`${home.btn} ${t.round}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d={d} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}

// Hours from the grid's first and lanes across, as the stylesheet's calc() reads them.
const boxOf = (b: { top: number; height: number; lanes: number }, lane: number) => ({ "--top": b.top, "--tall": b.height, "--lane": lane, "--lanes": b.lanes }) as CSSProperties;

type Live = Parameters<typeof column>[1];
function Grid({ host, days, live, now, picked, dayHref }: { host: string; days: WeekDay[]; live: Live; now: number; picked: number; dayHref: (i: number) => string }) {
  // The open popover's block, as its day and claim: a fresh read redraws it, or closes it when the claim is gone.
  const [open, setOpen] = useState<string | null>(null);
  const [was, setWas] = useState<Block | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const span = spanOf(days);
  if (!span)
    return <p className={home.dim}>Closed all week.</p>;
  const [first, last] = span;
  const cols = days.map((d) => column(d, live, first));
  const said = (b: Block) => claimWords(b.claim, live.get(b.claim.stationId)!, now);
  const all = cols.flatMap((c, i) => c.blocks.map((b) => ({ b, key: `${i}:${b.claim.id}` })));
  // Its block, else where it last was: Release can send it under "+N", and its popover stays to say so.
  const gone = open && !all.some((x) => x.key === open) ? days.flatMap((d) => d.claims).find((c) => open.endsWith(`:${c.id}`) && c.status !== "refunded") : undefined;
  const on = all.find((x) => x.key === open) ?? (open && gone && was ? { key: open, b: { ...was, claim: gone } } : undefined);
  const pick = (id: string | null) => {
    setOpen(id);
    setWas(all.find((x) => x.key === id)?.b ?? null);
  };
  const close = (focus: boolean) => {
    if (focus && open) (grid.current?.querySelector<HTMLElement>(`[data-block="${open}"]`) ?? grid.current)?.focus({ preventScroll: true });
    setOpen(null);
  };

  return (
    <div ref={grid} tabIndex={-1} className={styles.grid} style={{ "--hours": last - first, "--hour": `${HOUR_PX}px` } as CSSProperties}>
      {Array.from({ length: Math.ceil(last - first) }, (_, h) => (
        <span key={h} aria-hidden="true" className={styles.hour} style={{ "--top": h } as CSSProperties}>
          <span className="num">{hourWord(first + h)}</span>
        </span>
      ))}
      <div className={styles.cols}>
        {days.map((d, i) => {
          const line = nowAt(d, first, now);
          return (
            <div key={i} role="group" aria-label={dayWords(d.opening.day)} className={styles.col} data-picked={i === picked ? "" : undefined}>
              {d.opening.opens === d.opening.closes && <p className={styles.closed}>Closed</p>}
              {cols[i].blocks.map((b) => (
                <BlockButton key={b.claim.id} b={b} said={said(b)} id={`${i}:${b.claim.id}`} open={open} onOpen={pick} />
              ))}
              {cols[i].more.map((m) => (
                <MoreLink key={`${m.top}`} m={m} href={dayHref(i)} day={dayWords(d.opening.day)} />
              ))}
              {line !== null && <span aria-hidden="true" className={styles.now} style={{ "--top": line } as CSSProperties} />}
            </div>
          );
        })}
      </div>
      {on && <Pop key={on.key} host={host} id={on.key} grid={grid} b={on.b} said={said(on.b)} now={now} onClose={close} />}
    </div>
  );
}

function BlockButton({ b, said, id, open, onOpen }: { b: Block; said: Said; id: string; open: string | null; onOpen: (id: string | null) => void }) {
  const lines = linesIn(b.height);
  return (
    <button
      type="button"
      data-block={id}
      data-look={said.look}
      aria-label={[said.who, said.station, said.when, said.state.word].join(", ")}
      aria-haspopup="dialog"
      aria-expanded={open === id}
      className={styles.block}
      style={boxOf(b, b.lane)}
      onClick={() => onOpen(open === id ? null : id)}
    >
      <span className={styles.who} style={{ WebkitLineClamp: lines.who }}>
        {lines.rest > 0 || !said.flag ? said.who : `${said.flag} · ${said.who}`}
      </span>
      {lines.rest > 0 && (
        <span className={styles.what} style={{ WebkitLineClamp: lines.rest }}>
          {[said.flag, said.station].filter(Boolean).join(" · ")}
        </span>
      )}
    </button>
  );
}

function MoreLink({ m, href, day }: { m: More; href: string; day: string }) {
  return (
    <Link href={href} aria-label={`${m.n} more on ${day}, open the day`} className={styles.more} style={boxOf(m, m.lanes - 1)}>
      <span className="num">+{m.n}</span>
    </Link>
  );
}

// The picked block's popover: station and who, when, its state, and Check in or Release where Today would offer them.
// Focus goes in; Escape and Close give it back to the block; a click or Tab outside closes it.
function Pop({
  host, id, grid, b, said, now, onClose,
}: { host: string; id: string; grid: RefObject<HTMLDivElement | null>; b: Block; said: Said; now: number; onClose: (focus: boolean) => void }) {
  const c = b.claim;
  const box = useRef<HTMLDivElement>(null);
  const state = useRef<HTMLParagraphElement>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [done, setDone] = useState(0);
  const title = useId();
  const run = (act: () => ReturnType<typeof checkIn>) =>
    start(async () => {
      const r = await tryIt(act);
      setWhy(r.ok ? null : r.message);
      if (r.ok) setDone((n) => n + 1);
    });

  // Beside its block and on screen, again on each fresh read (its height moves) and when the window does.
  useLayoutEffect(() => {
    const put = () => {
      const g = grid.current;
      const el = box.current;
      const block = g?.querySelector(`[data-block="${id}"]`);
      if (!g || !el || !block) return;
      const base = g.getBoundingClientRect();
      const p = place(block.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
      el.style.left = `${p.left - base.left}px`;
      el.style.top = `${p.top - base.top}px`;
    };
    put();
    window.addEventListener("resize", put);
    return () => window.removeEventListener("resize", put);
  }, [grid, id, now, why]);

  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  // Done: its pill is gone, so focus goes to the new state.
  useEffect(() => {
    if (done) state.current?.focus({ preventScroll: true });
  }, [done]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!box.current?.contains(el) && !el.closest?.("[data-block]")) onClose(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose(true);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  });

  return (
    <div
      ref={box}
      role="dialog"
      aria-labelledby={title}
      tabIndex={-1}
      className={styles.pop}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && !e.relatedTarget.closest(`[data-block="${id}"]`) && onClose(false)}
    >
      <p id={title} className={styles.popTitle}>
        {said.station} · {said.who}
      </p>
      <p className={home.dim}>
        <Figs text={said.when} />
      </p>
      <p ref={state} tabIndex={-1} className={t.state}>
        <span aria-hidden="true" className={t.dot} data-dot={said.state.dot} />
        <Figs text={said.state.word} />
      </p>
      {said.state.release && <p className={home.small}>{releaseLine(c)}</p>}
      {why && (
        <p role="alert" className={home.warn}>
          <Figs text={why} />
        </p>
      )}
      <div className={`${home.btns} ${styles.acts}`}>
        {said.state.check && (
          <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => run(() => checkIn(host, c.id, c.count))}>
            Check in
          </button>
        )}
        {said.state.release && (
          <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => run(() => release(host, c.id))}>
            Release
          </button>
        )}
        <button type="button" className={home.btn} onClick={() => onClose(true)}>
          Close
        </button>
      </div>
    </div>
  );
}
