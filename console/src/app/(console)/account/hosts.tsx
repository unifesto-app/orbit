"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { leftLine } from "../../../account";
import home from "../[host]/home.module.css";
import styles from "./account.module.css";
import { leaveHost } from "./actions";

type Row = { hostId: string; name: string; letter: string; role: string; canLeave: boolean };
const FAILED = "Couldn't leave. Try again.";

// Your hosts (Account.dc.html): each with its role, and Leave for an Admin or Desk who isn't the owner, asked in place.
// Done, the layout reads /me again and the row goes; the line says so and takes focus. Rendered with no rows too, so
// leaving the last host keeps its line.
export function Hosts({ rows, notes }: { rows: Row[]; notes: string[] }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [left, setLeft] = useState("");
  const [error, setError] = useState<{ host: string; text: string } | null>(null);
  const [busy, start] = useTransition();
  const ask = useRef<HTMLSpanElement>(null);
  const leftRef = useRef<HTMLParagraphElement>(null);
  const pills = useRef<Record<string, HTMLButtonElement | null>>({});
  // Where focus goes once the ask closes: back on that row's Leave, or onto the line once it went.
  const closing = useRef<string | null>(null);
  useEffect(() => {
    if (asking) ask.current?.focus();
    else if (closing.current) (closing.current === "left" ? leftRef.current : pills.current[closing.current])?.focus();
    closing.current = null;
  }, [asking, left]);

  const go = (r: Row) => {
    setError(null);
    start(async () => {
      let res;
      try {
        res = await leaveHost(r.hostId);
      } catch (x) {
        unstable_rethrow(x);
        res = { ok: false as const, message: FAILED };
      }
      if (res.ok) {
        closing.current = "left";
        setLeft(leftLine(r.name));
      } else {
        closing.current = r.hostId;
        setError({ host: r.hostId, text: res.message });
      }
      setAsking(null);
    });
  };

  if (!rows.length && !left) return null;
  return (
    <section className={styles.section}>
      <h2 className={`${home.h2} ${styles.h2}`}>Your hosts</h2>
      {rows.map((r) => (
        <div key={r.hostId} className={styles.hostRow}>
          <span className={styles.host}>
            <span aria-hidden="true" className={styles.mark}>
              {r.letter}
            </span>
            <span className={styles.text}>
              <span className={styles.name}>{r.name}</span>
              <span className={home.small}>{r.role}</span>
              {error?.host === r.hostId && (
                <span role="alert" className={styles.warn}>
                  {error.text}
                </span>
              )}
            </span>
          </span>
          {asking === r.hostId ? (
            <span className={styles.ask}>
              <span ref={ask} tabIndex={-1} className={home.small}>
                Leave {r.name}?
              </span>
              <span className={home.btns}>
                <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => go(r)}>
                  Leave
                </button>
                <button
                  type="button"
                  className={home.btn}
                  disabled={busy}
                  onClick={() => {
                    closing.current = r.hostId;
                    setAsking(null);
                  }}
                >
                  Cancel
                </button>
              </span>
            </span>
          ) : (
            r.canLeave && (
              <button
                ref={(el) => {
                  pills.current[r.hostId] = el;
                }}
                type="button"
                className={home.btn}
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setAsking(r.hostId);
                }}
              >
                Leave
              </button>
            )
          )}
        </div>
      ))}
      {left && (
        <p ref={leftRef} tabIndex={-1} role="status" className={`${home.small} ${styles.after}`}>
          {left}
        </p>
      )}
      {notes.map((n) => (
        <span key={n} className={`${home.small} ${styles.note}`}>
          {n}
        </span>
      ))}
    </section>
  );
}
