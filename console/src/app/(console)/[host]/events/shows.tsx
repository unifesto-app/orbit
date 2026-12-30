"use client";

import { useEffect, useId, useRef, useState } from "react";
import { shown } from "../../../../events";
import { leaveWords, type ShowRow, type ShowsView, toldLine } from "../../../../shows";
import ui from "../../../ui.module.css";
import { Figs } from "../figs";
import home from "../home.module.css";
import { leaveShow } from "./actions";
import { tryIt, useWrite } from "./[id]/edit/try";
import styles from "./events.module.css";

export const EVENTS_TITLE = "events-title"; // Events' h1, which takes focus once a row is gone

// The shows a host is on (EVENT25; ConsoleShows): Leave opens a line under its row with what the show's host hears and
// the buttons that leave. The past ones come after those coming up, behind Show older.
export function Shows({ host, view, q }: { host: string; view: ShowsView; q: string }) {
  const [open, setOpen] = useState(false); // Show older
  const { rows, older, line } = shown(view.rows, "shows", q, open, view.upcoming);
  const [asking, setAsking] = useState<string | null>(null); // the row whose line is open, one at a time
  const [said, setSaid] = useState("");
  return (
    <>
      <p role="status" className="said">
        {said}
      </p>
      {rows.length > 0 && (
        <div className={styles.scroll}>
          <div className={`${styles.grid} ${styles.shows}`}>
            {["Event", "When", "Host", "Status"].map((h) => (
              <span key={h} className={styles.head}>
                {h}
              </span>
            ))}
            {rows.map((r) => (
              <ShowLine
                key={r.id}
                host={host}
                row={r}
                asking={asking === r.id}
                setAsking={(on) => {
                  setSaid("");
                  setAsking(on ? r.id : null);
                }}
                onLeft={() => {
                  setAsking(null);
                  setSaid(`You left ${r.title}.`);
                  document.getElementById(EVENTS_TITLE)?.focus();
                }}
              />
            ))}
          </div>
        </div>
      )}
      {line && <p className={q.trim() ? ui.secondary : styles.empty}>{line}</p>}
      {older > 0 && (
        <button type="button" className={`${home.btn} ${home.tall} ${styles.older}`} onClick={() => setOpen(true)}>
          <span>
            <Figs text={`Show ${older} older`} />
          </span>
        </button>
      )}
    </>
  );
}

function ShowLine({ host, row, asking, setAsking, onLeft }: { host: string; row: ShowRow; asking: boolean; setAsking: (on: boolean) => void; onLeft: () => void }) {
  const { busy, run } = useWrite();
  const [error, setError] = useState("");
  const told = useId();
  const pill = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const open = asking && row.can;
  // Focus goes into the line as it opens, which reads it out; Stay on puts it back on Leave.
  useEffect(() => {
    if (open) keep.current?.focus();
  }, [open]);
  const toggle = (on: boolean) => {
    setError("");
    setAsking(on);
    if (!on) pill.current?.focus();
  };
  const leave = (rest: boolean) => {
    setError("");
    run(async () => {
      const r = await tryIt(() => leaveShow(host, row.id, rest), "Couldn’t leave. Try again.");
      if (r.ok) onLeft();
      else setError(r.message);
    });
  };
  const words = leaveWords(row.later);
  const event = (
    <span className={styles.names}>
      <span className={styles.title}>{row.title}</span>
      {row.sub && <span className={styles.sub}>{row.sub}</span>}
    </span>
  );
  return (
    <>
      {row.href ? (
        <a href={row.href} target="_blank" rel="noopener noreferrer" className={`${styles.cell} ${styles.event}`}>
          {event}
        </a>
      ) : (
        <span className={`${styles.cell} ${styles.event}`}>{event}</span>
      )}
      <span className={`${styles.cell} ${styles.nowrap}`}>
        <span>
          <Figs text={row.when} />
        </span>
      </span>
      <span className={styles.cell}>{row.host}</span>
      <span className={`${styles.cell} ${styles.last}`}>
        {row.can ? (
          <button
            ref={pill} type="button" className={`${home.btn} ${home.glass}`} aria-expanded={open} aria-label={`Leave ${row.title}, ${row.when}`} disabled={busy}
            onClick={() => toggle(!open)}
          >
            Leave
          </button>
        ) : (
          row.status
        )}
      </span>
      {open && (
        <div className={styles.leave}>
          <span id={told}>{toldLine(row.host)}</span>
          <span className={home.btns}>
            <button ref={keep} type="button" className={styles.keep} aria-describedby={told} disabled={busy} onClick={() => toggle(false)}>
              Stay on
            </button>
            <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => leave(false)}>
              {words.one}
            </button>
            {words.rest && (
              <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => leave(true)}>
                <span>
                  <Figs text={words.rest} />
                </span>
              </button>
            )}
          </span>
        </div>
      )}
      {error && (
        <p role="alert" className={`${styles.warn} ${styles.flush}`}>
          {error}
        </p>
      )}
    </>
  );
}
