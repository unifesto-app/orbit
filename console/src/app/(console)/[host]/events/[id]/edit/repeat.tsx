"use client";

import type { EventRow, TeamEvent } from "@orbit/contract";
import { useEffect, useId, useRef, useState } from "react";
import { addedLine, canAddDates, datesAhead, LAST_DAY, NO_MORE, type RepeatForm, type RepeatPreview } from "../../../../../../edit";
import { repeatsOf } from "../../../../../../event";
import { count } from "../../../../../../home";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { addDates } from "../../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

// form.tsx's pill group, passed in so both draw the same pills.
type Pills = <V>(legend: string, options: readonly (readonly [V, string])[], value: V, pick: (v: V) => void, off?: boolean) => React.ReactNode;

const EVERY = [
  ["none", "Doesn’t repeat"],
  ["week", "Every week"],
  ["month", "Every month"],
] as const;
const ENDS = [
  ["count", "After a number of dates"],
  ["date", "On a date"],
] as const;

// Repeats on a draft (EditRepeat.dc.html; WEB26): controlled by EditForm, set and cleared with Save draft. The preview
// counts from the form's Day, Starts at and How long, saved or not; when it can't repeat, it's the API's line instead.
// A live venue ask turns the chips off, with the API's line under them.
export function Repeat({
  value, onChange, preview, min, venueLine, pills,
}: {
  value: RepeatForm; onChange: (r: RepeatForm) => void; preview: RepeatPreview | null; min: string; venueLine: string | null; pills: Pills;
}) {
  const fid = useId();
  const set = (o: Partial<RepeatForm>) => onChange({ ...value, ...o });
  return (
    <>
      {pills("Repeats", EVERY, value.every, (every) => set({ every }), !!venueLine)}
      {venueLine && <p className={styles.line}>{venueLine}</p>}
      {value.every !== "none" && (
        <>
          <div className={styles.ends}>
            {pills("Ends", ENDS, value.ends, (ends) => set({ ends }))}
            {value.ends === "count" ? (
              <div role="group" aria-label="Number of dates" className={styles.stepper}>
                <button type="button" aria-label="One date fewer" disabled={value.n <= 2} className={`${home.btn} ${t.round}`} onClick={() => set({ n: Math.max(2, value.n - 1) })}>
                  −
                </button>
                <span>
                  <Figs text={`${value.n} dates`} />
                </span>
                <button type="button" aria-label="One date more" disabled={value.n >= 52} className={`${home.btn} ${t.round}`} onClick={() => set({ n: Math.min(52, value.n + 1) })}>
                  +
                </button>
              </div>
            ) : (
              <div className={ev.field}>
                <label htmlFor={`${fid}-until`} className={ev.label}>
                  Last date
                </label>
                <input id={`${fid}-until`} type="date" className={ev.input} min={min} max={LAST_DAY} value={value.until} onChange={(x) => set({ until: x.target.value })} />
              </div>
            )}
          </div>
          <div role="status" className={styles.done}>
            {preview && "problem" in preview ? (
              <span className={styles.warn}>{preview.problem}</span>
            ) : (
              preview && (
                <>
                  <span className={styles.rowTitle}>
                    <Figs text={preview.line} />
                  </span>
                  <span className={styles.line}>
                    <Figs text={preview.dates} />
                  </span>
                  <span className={styles.line}>
                    <Figs text={preview.note} />
                  </span>
                </>
              )
            )}
          </div>
        </>
      )}
    </>
  );
}

// Add dates (WEB26), in the aside of a published series date, for an Admin: how many are coming up, and the pill while the
// rule has room (canAddDates). With the series' dates unread, the pill shows and the API answers.
export function SeriesBlock({ host, e, rows, now }: { host: string; e: TeamEvent; rows: EventRow[] | null; now: number }) {
  const series = e.series!;
  const [said, setSaid] = useState<{ text: string; warn: boolean } | null>(null);
  const [answered, setAnswered] = useState(0);
  const { busy, run } = useWrite();
  const saidRef = useRef<HTMLParagraphElement>(null);
  // The pill can go with the answer (12 coming up again): focus goes to the answer.
  useEffect(() => {
    if (answered) saidRef.current?.focus({ preventScroll: true });
  }, [answered]);
  const can = !rows || canAddDates(series, rows, now);
  const ahead = rows ? datesAhead(series, rows, now) : null;
  const add = () => {
    if (busy) return;
    run(async () => {
      setSaid(null);
      const r = await tryIt(() => addDates(host, series.id));
      setSaid(r.ok ? { text: addedLine(r.added ?? []), warn: false } : { text: r.message, warn: true });
      setAnswered((n) => n + 1);
    });
  };
  return (
    <div className={styles.done}>
      <span>
        <Figs text={`${repeatsOf(e)}${ahead === null ? "" : ` · ${count(ahead)} ${ahead === 1 ? "date" : "dates"} coming up`}`} />
      </span>
      {can ? (
        <button type="button" aria-disabled={busy} className={`${home.btn} ${home.glass} ${t.go} ${t.start} ${styles.off}`} onClick={add}>
          {busy ? "Adding…" : "Add dates"}
        </button>
      ) : (
        <span className={home.small}>{NO_MORE}</span>
      )}
      {said && (
        <p ref={saidRef} tabIndex={-1} role={said.warn ? "alert" : "status"} className={`${said.warn ? styles.warn : home.small} ${styles.focus}`}>
          <Figs text={said.text} />
        </p>
      )}
    </div>
  );
}
