"use client";

import { type ActivityPage, type ActivityRow, type ActivityView, initials, sayAction } from "@orbit/contract";
import { useState, useTransition } from "react";
import { Alert, day, ui } from "../../ui";
import styles from "./activity.module.css";
import { olderActivity } from "./actions";

const IST = "Asia/Kolkata";
const dayKey = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: IST });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: IST });

// "Today", "Yesterday", then the date.
function dayTitle(iso: string, now: number) {
  const k = dayKey(Date.parse(iso));
  return k === dayKey(now) ? "Today" : k === dayKey(now - 86_400_000) ? "Yesterday" : day(iso);
}

// The rows by day, a thread joining the monograms down each day; Show more adds the older rows under them.
// `now`: the server's, so the page and the browser name the days alike.
export function Thread({ view, first, now }: { view: ActivityView; first: ActivityPage; now: number }) {
  const [rows, setRows] = useState(first.rows);
  const [next, setNext] = useState(first.next);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  if (!rows.length) return <p className={ui.secondary}>Nothing here yet.</p>;
  const days: { title: string; rows: ActivityRow[] }[] = [];
  for (const r of rows) {
    const title = dayTitle(r.at, now);
    if (days.at(-1)?.title === title) days.at(-1)!.rows.push(r);
    else days.push({ title, rows: [r] });
  }
  const more = () =>
    start(async () => {
      const r = await olderActivity(view, next!);
      if ("error" in r) return setError(r.error);
      setError(undefined);
      setRows((had) => [...had, ...r.rows]);
      setNext(r.next);
    });

  return (
    <div className={styles.days}>
      {days.map((d) => (
        <section key={d.title} className={styles.day}>
          <h2 className={styles.dayTitle}>{d.title}</h2>
          <ol className={styles.thread}>
            {d.rows.map((r) => {
              const said = sayAction(r);
              return (
                <li key={r.id} className={styles.row}>
                  <span className={styles.face} aria-hidden>
                    {initials(r.actor.name)}
                  </span>
                  <p className={styles.said}>
                    <strong className={styles.who}>{said.actor}</strong>
                    {said.by && <span className={ui.secondary}> · {said.by}</span>} {said.did}
                    {r.reason && <span className={ui.secondary}> · {r.reason}</span>}
                  </p>
                  <time className={`num ${styles.time}`} dateTime={r.at}>
                    {time(r.at)}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <Alert>{error}</Alert>
      {next && (
        <button type="button" className={`${ui.btn} ${styles.more}`} onClick={more} disabled={pending}>
          {pending ? "Loading…" : "Show more"}
        </button>
      )}
    </div>
  );
}
