"use client";

import type { CounterStation, SlotClaim, VenueDay } from "@orbit/contract";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { clock, rupees } from "../../../home";
import {
  type Bar, barLabel, bars, booked, type CellKind, dayWords, find, freeNow, hoursLine, nextUp, noShow, nudge, openLine, spanWords, stateNow, stateOf, stepStart, tillClosing, units, what,
} from "../../../venue";
import { dayKey } from "../../../week";
import ui from "../../ui.module.css";
import { addWalkIn, block, checkIn, freeOne, release, type Said, walkInPrice } from "./counter-actions";
import { Figs } from "./figs";
import home from "./home.module.css";
import styles from "./today.module.css";
import { Views } from "./views";

const FAILED = "Couldn't do that. Try again.";
const KEYS: [CellKind, string][] = [
  ["booked", "Booked"],
  ["walkin", "Walk-in"],
  ["block", "Blocked"],
  ["free", "Free"],
];
const iso = (ms: number) => new Date(ms).toISOString();

// The action, its refusal as the API's line, and nothing thrown past a redirect.
export async function tryIt<T extends Said>(act: () => Promise<T>): Promise<T | { ok: false; message: string }> {
  try {
    return await act();
  } catch (x) {
    unstable_rethrow(x);
    return { ok: false, message: FAILED };
  }
}

// A fresh read: Refresh, and coming back to the tab. No polling.
export function useFresh(): [boolean, () => void] {
  const router = useRouter();
  const [refreshing, start] = useTransition();
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && start(() => router.refresh());
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [router]);
  return [refreshing, () => start(() => router.refresh())];
}

// The counter (VenueToday.dc.html): the header with As of and Refresh, the nudge, the day's bars a kind with its walk-ins
// and Block, and Next up (or the search's bookings). No polling: Refresh, a re-read on coming back to the tab, and the
// re-read after each write (the actions revalidate the page). Desk's is the same page.
// A day from Week (WEB47; `today` false, even for today's) is the same page under its date: its bars and every booking, with
// nothing to add now.
export function Counter({ host, admin, day, now, today }: { host: string; admin: boolean; day: VenueDay; now: number; today: boolean }) {
  const [refreshing, refresh] = useFresh();

  const [text, setText] = useState("");
  const [waited, setWaited] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<{ key: string; text: string } | null>(null);
  const [busy, start] = useTransition();
  // After Release or Check in the pill is gone: focus goes to that booking's state line in Next up, else the heading.
  const focusTo = useRef<string | null>(null);
  const run = (key: string, act: () => Promise<Said>, then?: string) =>
    start(async () => {
      const r = await tryIt(act);
      setSaid(r.ok ? null : { key, text: r.message });
      if (r.ok && then) focusTo.current = then;
    });
  const id = useId();
  useEffect(() => {
    if (busy || !focusTo.current) return;
    const el = document.getElementById(`${id}-st-${focusTo.current}`) ?? document.getElementById(`${id}-next`);
    focusTo.current = null;
    el?.focus();
  });

  const live = new Map(day.stations.filter((s) => !s.archived).map((s) => [s.id, s]));
  const claims = day.claims.filter((c) => live.has(c.stationId));
  const state = stateNow(day.opening, now);
  const open = state === "open";
  const late = noShow(claims, now, open, waited);
  const lateStation = late && live.get(late.stationId)!;
  const words = late && lateStation ? nudge(late, lateStation, now) : null;
  const searching = text.trim() !== "";
  const rows = searching ? find(claims, text, now) : today ? nextUp(claims, now) : booked(claims, now);
  const empty = searching
    ? `No booking by that name${today ? " today" : ""}.`
    : !today || day.claims.length === 0
      ? "Nothing booked yet"
      : state === "after"
        ? "That's the day done."
        : "Nobody's due in the next two hours.";

  return (
    <>
      <header className={styles.header}>
        <h1 className={ui.h1}>{today ? "Today" : dayWords(day.opening.day)}</h1>
        <Views host={host} view="day" day={today ? undefined : dayKey(day.opening.day)} />
        <span className={styles.line}>
          <Figs text={`${today ? openLine(day.opening, now) : hoursLine(day.opening)} · As of ${clock(iso(now))}`} />
        </span>
        <button type="button" className={`${home.btn} ${styles.go}`} disabled={refreshing} onClick={refresh}>
          Refresh
        </button>
        <label className={styles.search}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <span className={styles.hidden}>Find a booking by name</span>
          <input type="search" placeholder="Find a booking by name" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </header>

      {late && words && (
        <Nudge
          key={late.id}
          words={words}
          busy={busy}
          said={said?.key === `nudge:${late.id}` ? said.text : null}
          onWait={() => setWaited((w) => new Set(w).add(late.id))}
          onRelease={() => run(`nudge:${late.id}`, () => release(host, late.id), late.id)}
        />
      )}

      {live.size === 0 ? (
        <NoKinds host={host} admin={admin} />
      ) : (
        <div className={styles.cols}>
          <section className={styles.day} aria-labelledby={`${id}-day`}>
            <div className={styles.dayHead}>
              <h2 id={`${id}-day`} className={home.h2}>
                The day
              </h2>
              <div className={styles.legend}>
                {KEYS.map(([k, label]) => (
                  <span key={k} className={styles.key}>
                    <span aria-hidden="true" className={styles.swatch} data-k={k} />
                    {label}
                  </span>
                ))}
              </div>
            </div>
            {bars(day, now).map((b) => (
              <Kind key={b.station.id} host={host} b={b} open={open} today={today} closes={day.opening.closes} now={now} />
            ))}
          </section>

          <section className={styles.next} aria-labelledby={`${id}-next`}>
            <div className={`${home.headRow} ${home.listHead}`}>
              <h2 id={`${id}-next`} tabIndex={-1} className={home.h2}>
                {today ? "Next up" : "Bookings"}
              </h2>
              {today && <span className={home.small}>{searching ? "Today" : "Next two hours"}</span>}
            </div>
            {rows.length === 0 && <p className={home.dim}>{empty}</p>}
            {rows.map((c) => (
              <Booking
                key={c.id}
                c={c}
                s={live.get(c.stationId)!}
                now={now}
                busy={busy}
                stateId={`${id}-st-${c.id}`}
                said={said?.key === `row:${c.id}` ? said.text : null}
                onCheck={() => run(`row:${c.id}`, () => checkIn(host, c.id, c.count), c.id)}
              />
            ))}
          </section>
        </div>
      )}
    </>
  );
}

export function NoKinds({ host, admin }: { host: string; admin: boolean }) {
  return (
    <section className={styles.none}>
      <p>Nothing to rent out yet.</p>
      {admin ? (
        <Link href={`/${host}/venue`} className={`${home.glass} ${styles.go} ${styles.start}`}>
          Add a kind
        </Link>
      ) : (
        <p className={home.dim}>An Admin adds what you rent out in Venue.</p>
      )}
    </section>
  );
}

// A new no-show's nudge, keyed by its booking: Release stays off for a moment, so a second click meant for the last one
// never releases this one.
function Nudge({ words, busy, said, onWait, onRelease }: { words: { title: string; line: string }; busy: boolean; said: string | null; onWait: () => void; onRelease: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 600);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" className={styles.nudge}>
      <span aria-hidden="true" className={styles.amber} />
      <div className={styles.nudgeText}>
        <p className={styles.nudgeTitle}>{words.title}</p>
        <p className={home.dim}>
          <Figs text={words.line} />
        </p>
        {said && (
          <p role="alert" className={home.warn}>
            {said}
          </p>
        )}
      </div>
      <div className={home.btns}>
        <button type="button" className={`${home.btn} ${styles.go}`} onClick={onWait}>
          Wait
        </button>
        <button type="button" className={`${home.btn} ${home.glass} ${styles.go}`} disabled={busy || !ready} onClick={onRelease}>
          Release
        </button>
      </div>
    </div>
  );
}

function Booking({
  c, s, now, busy, stateId, said, onCheck,
}: { c: SlotClaim; s: CounterStation; now: number; busy: boolean; stateId: string; said: string | null; onCheck: () => void }) {
  const st = stateOf(c, now, s.charges);
  return (
    <div className={styles.row}>
      <span className={styles.rowText}>
        <span className={styles.who}>{c.who?.trim() || "Someone"}</span>
        <span className={home.small}>
          <Figs text={`${what(s, c.count)} · ${spanWords(c.start, c.end)}`} />
        </span>
        {st && (
          <span id={stateId} tabIndex={-1} className={styles.state}>
            <span aria-hidden="true" className={styles.dot} data-dot={st.dot} />
            <Figs text={st.word} />
          </span>
        )}
        {said && (
          <span role="alert" className={home.warn}>
            {said}
          </span>
        )}
      </span>
      {st?.check && (
        <button type="button" className={`${home.btn} ${home.glass} ${styles.go}`} disabled={busy} onClick={onCheck}>
          Check in
        </button>
      )}
    </div>
  );
}

// A kind's card: its name and free now, Walk-ins now with − and +, Block (today's only), the bar, and the open + or Block row.
function Kind({ host, b, open, today, closes, now }: { host: string; b: Bar; open: boolean; today: boolean; closes: string; now: number }) {
  const s = b.station;
  const [form, setForm] = useState<"walkin" | "block" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const plus = useRef<HTMLButtonElement>(null);
  const blockRef = useRef<HTMLButtonElement>(null);
  const walkins = b.now?.walkin ?? 0;
  const close = (focus: boolean) => {
    const was = form;
    setForm(null);
    if (focus) (was === "block" ? blockRef : plus).current?.focus();
  };
  const less = () =>
    start(async () => {
      const r = await tryIt(() => freeOne(host, s.id));
      setSaid(r.ok ? null : r.message);
    });
  const toggle = (m: "walkin" | "block") => {
    setSaid(null);
    setForm(form === m ? null : m);
  };
  // A shut venue's form has nothing to do.
  const shown = open ? form : null;

  return (
    <div className={styles.card}>
      <div className={styles.kindHead}>
        <span className={styles.kindName}>
          <span className={styles.who}>{s.name}</span>
          <span className={home.small}>
            <Figs text={freeNow(s, b.now)} />
          </span>
        </span>
        {today && (
          <>
            <span className={home.small}>Walk-ins now</span>
            <span className={styles.stepper}>
              <button type="button" aria-label={`Free a ${s.unit} early`} className={`${home.btn} ${styles.round}`} disabled={!open || walkins === 0 || busy} onClick={less}>
                −
              </button>
              <span className={`num ${styles.n}`}>{walkins}</span>
              <button
                ref={plus}
                type="button"
                aria-label={`Add a walk-in on ${s.name}`}
                aria-expanded={shown === "walkin"}
                className={`${home.btn} ${home.glass} ${styles.round}`}
                disabled={!open}
                onClick={() => toggle("walkin")}
              >
                +
              </button>
            </span>
            <button ref={blockRef} type="button" aria-expanded={shown === "block"} className={`${home.btn} ${styles.go}`} disabled={!open} onClick={() => toggle("block")}>
              Block
            </button>
          </>
        )}
      </div>
      {said && (
        <p role="alert" className={home.warn}>
          {said}
        </p>
      )}
      {shown && <CounterForm key={shown} host={host} s={s} mode={shown} free={b.now?.free ?? 0} closes={closes} now={now} onClose={close} />}
      <TheBar b={b} />
    </div>
  );
}

function TheBar({ b }: { b: Bar }) {
  const s = b.station;
  const tall = s.count === 1 ? 28 : 60;
  return (
    <div role="img" aria-label={barLabel(b)} className={styles.barWrap}>
      <div className={styles.bar} style={{ gridTemplateColumns: `repeat(${b.columns.length}, minmax(0, 1fr))`, gap: s.step === 30 ? 2 : 3 }}>
        {b.columns.map((c) => (
          <span key={c.at} className={styles.col} data-past={c.past ? "" : undefined} style={{ height: tall, gap: s.count > 4 ? 1 : 2 }}>
            {c.cells.map((x, i) => (
              <span key={i} className={styles.cell} data-k={x.kind} style={{ flexGrow: x.flex }} />
            ))}
          </span>
        ))}
        {b.nowLeft !== null && <span className={styles.nowLine} style={{ left: `${b.nowLeft}%` }} />}
      </div>
      <div className={styles.axis}>
        {b.ticks.map((t) => (
          <span key={t.label} className={`num ${styles.tick}`} style={{ left: `${t.left}%` }}>
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

const WHY = ["Maintenance", "Private party", "Closed"];
type Price = { key: string; pricePaise: number; end: string; now: number };

// + and Block's open row (walkin.tsx's fields): How many (1 to what's free now), For, the walk-in's Time and cash from the
// API's price read, a block's Why. The amount shown is the one sent; a changed price is refused and shown anew.
function CounterForm({
  host, s, mode, free, closes, now, onClose,
}: { host: string; s: CounterStation; mode: "walkin" | "block"; free: number; closes: string; now: number; onClose: (focus: boolean) => void }) {
  const walkin = mode === "walkin";
  const most = Math.max(1, Math.min(free, s.count));
  const [want, setWant] = useState(1);
  const n = Math.min(want, most); // a re-read with fewer free pulls it down
  const till = walkin ? null : tillClosing(s.step, closes, now);
  const [pick, setPick] = useState("1");
  const hours = pick === "till" && till ? till : Number(pick === "till" ? 1 : pick);
  const [why, setWhy] = useState(WHY[0]);
  const [read, setRead] = useState<Price | null>(null);
  const ask = `${hours}:${n}`;
  const price = read?.key === ask ? read : null; // shown only for the ask it was read for
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const id = useId();

  // The walk-in's cash, read again for each ask and each fresh day (off-peak and closing move it).
  useEffect(() => {
    if (!walkin) return;
    let on = true;
    tryIt(() => walkInPrice(host, { stationId: s.id, hours, count: n })).then((r) => {
      if (!on) return;
      if (r.ok && "pricePaise" in r) setRead({ key: `${hours}:${n}`, pricePaise: r.pricePaise, end: r.end, now: r.now });
      else setSaid(r.ok ? FAILED : r.message);
    });
    return () => {
      on = false;
    };
  }, [walkin, host, s.id, hours, n, now]);

  const change = (f: () => void) => {
    setSaid(null);
    f();
  };
  const send = () =>
    start(async () => {
      const r = walkin
        ? await tryIt(() => addWalkIn(host, { stationId: s.id, hours, count: n, pricePaise: price!.pricePaise }))
        : await tryIt(() => block(host, { stationId: s.id, hours, count: n, why }));
      if (r.ok) return onClose(true);
      setSaid(r.message);
      const fresh = (r as { pricePaise?: number }).pricePaise;
      if (fresh !== undefined && price) setRead({ ...price, pricePaise: fresh });
    });

  const forOptions: [string, string][] = [
    ["1", "1 hour"],
    ["2", "2 hours"],
    ["3", "3 hours"],
    ...(till ? ([["till", "Till closing"]] as [string, string][]) : []),
  ];
  const label = walkin ? `Add ${n} walk-in${n === 1 ? "" : "s"}` : `Block ${units(s, n)}`;

  return (
    <div className={styles.form}>
      {s.count > 1 && (
        <div className={styles.fieldRow}>
          <span id={`${id}-n`} className={styles.label}>
            How many
          </span>
          <span role="group" aria-labelledby={`${id}-n`} className={styles.stepper}>
            <button type="button" aria-label="One fewer" className={`${home.btn} ${styles.round}`} disabled={n <= 1} onClick={() => change(() => setWant(n - 1))}>
              −
            </button>
            <output aria-live="polite" className={`num ${styles.n}`}>
              {n}
            </output>
            <button type="button" aria-label="One more" className={`${home.btn} ${styles.round}`} disabled={n >= most} onClick={() => change(() => setWant(n + 1))}>
              +
            </button>
          </span>
        </div>
      )}
      <Choices label="For" value={pick} options={forOptions} onPick={(v) => change(() => setPick(v))} />
      {walkin ? (
        <>
          <div className={styles.fieldRow}>
            <span className={styles.label}>Time</span>
            <span>{price ? <Figs text={spanWords(iso(stepStart(s.step, price.now)), price.end)} /> : "…"}</span>
          </div>
          <div className={styles.fieldRow}>
            <span className={styles.label}>They pay</span>
            <span>{price ? <Figs text={`${rupees(price.pricePaise)} in cash`} show /> : "…"}</span>
          </div>
        </>
      ) : (
        <Choices label="Why" value={why} options={WHY.map((w) => [w, w] as const)} onPick={(v) => change(() => setWhy(v))} />
      )}
      {said && (
        <p role="alert" className={home.warn}>
          <Figs text={said} />
        </p>
      )}
      <div className={home.btns}>
        <button type="button" className={`${home.btn} ${home.glass} ${styles.go}`} disabled={busy || (walkin && !price)} onClick={send}>
          <Figs text={label} />
        </button>
        <button type="button" className={`${home.btn} ${styles.go}`} onClick={() => onClose(true)}>
          Not now
        </button>
      </div>
    </div>
  );
}

// A pill group that picks one: a radiogroup, arrows move the pick (as WEB24's).
export function Choices({ label, value, options, onPick }: { label: string; value: string; options: readonly (readonly [string, string])[]; onPick: (v: string) => void }) {
  const id = useId();
  const at = options.findIndex(([v]) => v === value);
  const key = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + options.length) % options.length;
    onPick(options[n][0]);
    (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className={styles.fieldRow}>
      <span id={id} className={styles.label}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className={styles.choices}>
        {options.map(([v, l], i) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={v === value}
            tabIndex={i === (at < 0 ? 0 : at) ? 0 : -1}
            className={styles.choice}
            onClick={() => v !== value && onPick(v)}
            onKeyDown={(e) => key(e, i)}
          >
            <Figs text={l} />
          </button>
        ))}
      </div>
    </div>
  );
}
