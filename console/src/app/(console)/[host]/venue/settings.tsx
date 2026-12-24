"use client";

import type { Week } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { closeHours, closesWord, cutoffOptions, DAY_NAMES, type DayRow, opensWord, weekBody, weekDraft } from "../../../../venue";
import { Figs } from "../figs";
import home from "../home.module.css";
import t from "../today.module.css";
import { type Said, saveVenue } from "./actions";
import styles from "./venue.module.css";

const FAILED = "Couldn't save. Try again.";
const SAVED = "Saved.";

// One section's Save: shown when something changed, the API's answer under it. A re-read venue starts the draft again,
// done in render as WEB22's form.
function useSave<T>(host: string, from: T) {
  const key = JSON.stringify(from);
  const [seen, setSeen] = useState(key);
  const [d, setD] = useState<T>(from);
  const [note, setNote] = useState<{ text: string; warn: boolean } | null>(null);
  if (seen !== key) {
    setSeen(key);
    setD(from);
  }
  const [busy, start] = useTransition();
  const save = (edit: object) =>
    start(async () => {
      let r: Said;
      try {
        r = await saveVenue(host, edit);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false, message: FAILED };
      }
      setNote(r.ok ? { text: SAVED, warn: false } : { text: r.message, warn: true });
    });
  const set = (f: (x: T) => T) => {
    setNote(null);
    setD(f);
  };
  return { d, set, changed: JSON.stringify(d) !== key, note, busy, save };
}

function Note({ note }: { note: { text: string; warn: boolean } | null }) {
  if (!note) return null;
  return (
    <p role={note.warn ? "alert" : "status"} className={note.warn ? home.warn : home.small}>
      <Figs text={note.text} />
    </p>
  );
}

// Seven rows, Monday first (the API's week is Sunday first): Opens, "to", Closes, Closed.
export function Hours({ host, week }: { host: string; week: Week }) {
  const s = useSave<DayRow[]>(host, weekDraft(week));
  const id = useId();
  const out = weekBody(s.d);
  const why = s.changed && "why" in out ? out.why : null;
  const edit = (d: number, f: (r: DayRow) => DayRow) => s.set((rows) => rows.map((r) => (r.d === d ? f(r) : r)));

  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className={`${home.h2} ${styles.h2}`}>
        Hours
      </h2>
      {s.d.map((r) => {
        const name = DAY_NAMES[r.d];
        const at = `${id}-${r.d}`;
        return (
          <div key={r.d} className={styles.day}>
            <span id={`${at}-day`} className={styles.dayName}>
              {name}
            </span>
            <label htmlFor={`${at}-opens`} className={t.hidden}>
              {name} opens
            </label>
            <select
              id={`${at}-opens`}
              className={styles.input}
              value={r.open}
              disabled={r.closed}
              onChange={(e) => {
                const open = Number(e.target.value);
                edit(r.d, (x) => ({ ...x, open, close: Math.min(Math.max(x.close, open + 1), open + 24, 30) }));
              }}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {opensWord(h)}
                </option>
              ))}
            </select>
            <span className={`${home.dim} ${styles.to}`}>to</span>
            <label htmlFor={`${at}-closes`} className={t.hidden}>
              {name} closes
            </label>
            <select
              id={`${at}-closes`}
              className={styles.input}
              value={r.close}
              disabled={r.closed}
              onChange={(e) => edit(r.d, (x) => ({ ...x, close: Number(e.target.value) }))}
            >
              {closeHours(r.open).map((h) => (
                <option key={h} value={h}>
                  {closesWord(h)}
                </option>
              ))}
            </select>
            <span className={`${styles.check} ${styles.closed}`}>
              <input
                id={`${at}-closed`}
                type="checkbox"
                aria-labelledby={`${at}-day ${at}-closedword`}
                checked={r.closed}
                onChange={(e) => edit(r.d, (x) => ({ ...x, closed: e.target.checked }))}
              />
              <label id={`${at}-closedword`} htmlFor={`${at}-closed`}>
                Closed
              </label>
            </span>
          </div>
        );
      })}
      <span className={home.dim}>To close early today, block time on Today.</span>
      {why && <p className={home.warn}>{why}</p>}
      {s.changed && (
        <button
          type="button"
          aria-disabled={!("week" in out) || s.busy}
          className={`${home.btn} ${home.glass} ${t.go} ${styles.save} ${styles.add}`}
          onClick={() => "week" in out && !s.busy && s.save({ week: out.week })}
        >
          Save
        </button>
      )}
      <Note note={s.note} />
    </section>
  );
}

// Players can cancel, with its two grey lines, and We log walk-ins.
export function Rules({ host, cutoffMinutes, logsWalkIns }: { host: string; cutoffMinutes: number; logsWalkIns: boolean }) {
  const s = useSave(host, { cutoffMinutes, logsWalkIns });
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className={`${home.h2} ${styles.h2}`}>
        Rules
      </h2>
      <div className={`${styles.field} ${styles.narrow}`}>
        <label htmlFor={`${id}-cut`} className={styles.label}>
          Players can cancel
        </label>
        <select
          id={`${id}-cut`}
          aria-describedby={`${id}-cutline`}
          className={styles.input}
          value={s.d.cutoffMinutes}
          onChange={(e) => s.set((x) => ({ ...x, cutoffMinutes: Number(e.target.value) }))}
        >
          {cutoffOptions(cutoffMinutes).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span id={`${id}-cutline`} className={styles.lines}>
          <span className={home.small}>They get the price back; the buyer fee is kept.</span>
          <span className={home.small}>After that, only Orbit can refund a booking.</span>
        </span>
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={s.d.logsWalkIns} onChange={(e) => s.set((x) => ({ ...x, logsWalkIns: e.target.checked }))} />
        We log walk-ins
      </label>
      {s.changed && (
        <button type="button" aria-disabled={s.busy} className={`${home.btn} ${home.glass} ${t.go} ${styles.save} ${styles.add}`} onClick={() => !s.busy && s.save(s.d)}>
          Save
        </button>
      )}
      <Note note={s.note} />
    </section>
  );
}
