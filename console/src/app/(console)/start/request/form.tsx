"use client";

import { unstable_rethrow } from "next/navigation";
import { type KeyboardEvent, useId, useState, useTransition } from "react";
import { CITY_NAMES } from "../../../../hostpage";
import { CATEGORIES, CITY, canSend, canSkip, type Draft, KINDS, SIZE, todayIst, whyOff } from "../../../../start";
import { Figs } from "../../[host]/figs";
import home from "../../[host]/home.module.css";
import { sendRequest } from "../actions";
import styles from "../start.module.css";

const FAILED = "Couldn't send. Try again.";

// The form (HostRequest.dc.html): Your host, Your first event, and the aside with Send request. The draft starts from
// the page's (blank, or the request Orbit asked changes on) and is started again when that is read anew, in render as
// WEB22, so a refused send keeps what's typed. `now` moves with each edit, so a start that has just gone by says so.
export function RequestForm({ initial, editing }: { initial: Draft; editing: boolean }) {
  const [d, setD] = useState(initial);
  const initialKey = JSON.stringify(initial);
  const [seen, setSeen] = useState(initialKey);
  if (seen !== initialKey) {
    setSeen(initialKey);
    setD(initial);
  }
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const id = useId();

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setError(null);
    setNow(Date.now());
    setD((x) => ({ ...x, [k]: v }));
  };

  const skippable = canSkip(d.kind);
  const skipped = d.skip && skippable;
  const why = whyOff(d, now);
  const cityOk = !d.city.trim() || CITY_NAMES.includes(d.city.trim());
  const ok = canSend(d, now) && !busy;

  const send = () => {
    const at = Date.now();
    setNow(at);
    if (busy || !canSend(d, at)) return;
    setError(null);
    start(async () => {
      let r;
      try {
        r = await sendRequest(d, editing);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false as const, message: FAILED };
      }
      if (!r.ok) setError(r.message);
    });
  };

  return (
    <div className={styles.body}>
      <div className={styles.main}>
        <section className={styles.part}>
          <h2 className={home.h2}>Your host</h2>
          <label className={styles.field}>
            <span className={styles.label}>Name</span>
            <input className={styles.input} value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={100} placeholder="Your club or group" />
          </label>
          <div className={styles.row}>
            <label className={styles.field}>
              <span className={styles.label}>Kind</span>
              <select className={styles.input} value={d.kind} onChange={(e) => set("kind", e.target.value)}>
                <option value="" disabled>
                  Pick one
                </option>
                {KINDS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.field}>
              <label htmlFor={`${id}-city`} className={styles.label}>
                City
              </label>
              <input
                id={`${id}-city`}
                list={`${id}-cities`}
                className={styles.input}
                value={d.city}
                onChange={(e) => set("city", e.target.value)}
                autoComplete="off"
                aria-invalid={!cityOk}
                aria-describedby={cityOk ? undefined : `${id}-cityline`}
              />
              <datalist id={`${id}-cities`}>
                {CITY_NAMES.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              {!cityOk && (
                <span id={`${id}-cityline`} className={styles.warn}>
                  {CITY}
                </span>
              )}
            </div>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>
              About <span className={styles.optional}>optional</span>
            </span>
            <textarea className={styles.area} rows={3} value={d.about} onChange={(e) => set("about", e.target.value)} maxLength={2000} placeholder="What you put on, and for whom" />
          </label>
        </section>

        <section className={styles.part}>
          <h2 className={home.h2}>Your first event</h2>
          {skippable && (
            <button type="button" aria-pressed={d.skip} className={`${home.btn} ${home.glass} ${home.tall} ${styles.skip}`} onClick={() => set("skip", !d.skip)}>
              Skip, no event yet
            </button>
          )}
          {!skipped && (
            <>
              <label className={styles.field}>
                <span className={styles.label}>Name</span>
                <input className={styles.input} value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={120} placeholder="Its name" />
              </label>
              <Choices label="Category" value={d.category} options={CATEGORIES} onPick={(v) => set("category", v)} />
              <div className={styles.row}>
                <label className={styles.field}>
                  <span className={styles.label}>Day</span>
                  <input type="date" className={styles.input} value={d.day} min={todayIst(now)} onChange={(e) => set("day", e.target.value)} />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Starts at</span>
                  <input type="time" className={styles.input} value={d.time} onChange={(e) => set("time", e.target.value)} />
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>
                  Where <span className={styles.optional}>optional</span>
                </span>
                <input className={styles.input} value={d.venue} onChange={(e) => set("venue", e.target.value)} maxLength={120} />
              </label>
              <div className={styles.row}>
                <Choices
                  label="Tickets"
                  value={d.paid ? "paid" : "free"}
                  options={[
                    ["paid", "Paid"],
                    ["free", "Free"],
                  ]}
                  onPick={(v) => set("paid", v === "paid")}
                />
                <label className={styles.field}>
                  <span className={styles.label}>
                    People expected <span className={styles.optional}>optional</span>
                  </span>
                  <input className={styles.input} inputMode="numeric" value={d.size} onChange={(e) => set("size", e.target.value)} aria-invalid={why === SIZE} aria-describedby={why === SIZE ? `${id}-why` : undefined} />
                </label>
              </div>
              {why && (
                <p id={`${id}-why`} role="alert" className={styles.warn}>
                  <Figs text={why} />
                </p>
              )}
            </>
          )}
        </section>
      </div>

      <aside className={styles.aside}>
        <div className={styles.fact}>
          <span className={home.dim}>Orbit checks it</span>
          <span>Usually within a day</span>
        </div>
        <div className={styles.fact}>
          <span className={home.dim}>You hear by</span>
          <span>Notification and email</span>
        </div>
        <button type="button" aria-disabled={!ok} className={`${home.btn} ${home.glass} ${styles.send}`} onClick={send}>
          {busy ? "Sending…" : "Send request"}
        </button>
        {error && (
          <p role="alert" className={`${styles.warn} ${styles.sendLine}`}>
            <Figs text={error} />
          </p>
        )}
      </aside>
    </div>
  );
}

// A pill group that picks one (Category, Tickets): a radiogroup, arrows move the pick.
function Choices({ label, value, options, onPick }: { label: string; value: string; options: readonly (readonly [string, string])[]; onPick: (v: string) => void }) {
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
    <div className={styles.field}>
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
            onClick={() => onPick(v)}
            onKeyDown={(e) => key(e, i)}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
