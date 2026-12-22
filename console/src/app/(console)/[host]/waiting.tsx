"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { WaitingRow } from "../../../home";
import { approveRefund, askPayout, declineRefund, type Done } from "./actions";
import { Figs } from "./figs";
import styles from "./home.module.css";

// Waiting on you: refund asks to answer and a payout to ask for. A done row keeps its place with its done line; a failed
// one keeps its buttons with the amber line under it (Take 19).
export function Waiting({ host, rows }: { host: string; rows: WaitingRow[] }) {
  const [done, setDone] = useState<Record<string, string>>({});
  return (
    <section className={styles.list}>
      <h2 className={`${styles.h2} ${styles.listHead}`}>
        Waiting on you <span className={`num ${styles.count}`}>{rows.filter((r) => !done[r.id]).length}</span>
      </h2>
      {rows.map((r) => (
        <Row key={r.id} host={host} row={r} done={done[r.id]} onDone={(line) => setDone((d) => ({ ...d, [r.id]: line }))} />
      ))}
    </section>
  );
}

function Row({ host, row, done, onDone }: { host: string; row: WaitingRow; done?: string; onDone: (line: string) => void }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [declining, setDeclining] = useState(false);
  const [why, setWhy] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const decline = useRef<HTMLButtonElement>(null);
  const wasDeclining = useRef(false);

  // Focus follows the row: into the reason field when it opens, back to Decline when it closes, onto the row when done.
  useEffect(() => {
    if (declining) field.current?.focus();
    else if (wasDeclining.current) decline.current?.focus();
    wasDeclining.current = declining;
  }, [declining]);
  useEffect(() => {
    if (done) box.current?.focus();
  }, [done]);

  const run = (act: () => Promise<Done>, line: string) =>
    start(async () => {
      const r = await act();
      if (r.ok) onDone(line);
      setError(r.ok ? "" : r.message);
    });

  return (
    <div ref={box} tabIndex={-1} className={styles.row}>
      <div className={styles.rowText}>
        <p className={styles.rowTitle} data-done={done ? "" : undefined}>
          <Figs text={row.text} />
        </p>
        <p className={styles.small} aria-live="polite">
          <Figs text={done ?? row.detail} />
        </p>
        {error && (
          <p role="alert" className={styles.warn}>
            <Figs text={error} />
          </p>
        )}
      </div>
      {!done && !declining && (
        <div className={styles.btns}>
          {row.kind === "refund" && (
            <button ref={decline} type="button" className={styles.btn} disabled={busy} onClick={() => setDeclining(true)}>
              Decline
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.glass}`}
            disabled={busy}
            onClick={() =>
              row.kind === "refund" ? run(() => approveRefund(host, row.id), row.approved) : run(() => askPayout(host, row.amountPaise), row.requested)
            }
          >
            {row.kind === "refund" ? "Approve" : "Request"}
          </button>
        </div>
      )}
      {!done && declining && row.kind === "refund" && (
        <form
          className={styles.reason}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => declineRefund(host, row.id, why), row.declined);
          }}
        >
          <label>
            <span className={styles.small}>{row.why}</span>
            <input ref={field} className={styles.field} value={why} onChange={(e) => setWhy(e.target.value)} minLength={3} maxLength={500} required />
          </label>
          <div className={styles.btns}>
            <button type="button" className={styles.btn} disabled={busy} onClick={() => setDeclining(false)}>
              Back
            </button>
            <button type="submit" className={`${styles.btn} ${styles.glass}`} disabled={busy || why.trim().length < 3}>
              Decline
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
