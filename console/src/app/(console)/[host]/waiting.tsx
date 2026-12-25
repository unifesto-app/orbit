"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { amountsHidden } from "../../../amounts";
import type { Answer, Verb, WaitingRow } from "../../../home";
import { askTarget, dropKey, dropsKey, keyFor } from "../../../key";
import { approveRefund, askPayout, declineRefund } from "./actions";
import { Figs } from "./figs";
import styles from "./home.module.css";

// Waiting on you: refund asks to answer and a payout to ask for. A done row keeps its place with its done line; a failed
// one keeps its buttons with the amber line under it (Take 19). A row the API says is already over settles like a done one.
// FAILED is home.ts's; copied here so the client doesn't load the contract.
const FAILED: Record<Verb, string> = {
  approve: "Couldn't approve. Try again.",
  decline: "Couldn't decline. Try again.",
  request: "Couldn't request. Try again.",
};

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

export function Row({ host, row, done, onDone }: { host: string; row: WaitingRow; done?: string; onDone: (line: string) => void }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [declining, setDeclining] = useState(false);
  // With amounts hidden, the first press only shows this row's (and is read out): nobody answers money they can't see.
  const [show, setShow] = useState(false);
  const seen = () => {
    if (show || !amountsHidden()) return true;
    setShow(true);
    return false;
  };
  const [why, setWhy] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const decline = useRef<HTMLButtonElement>(null);
  const wasDeclining = useRef(false);

  // Focus follows the row: into the reason field when it opens, back to Decline when it closes, onto the row once
  // settled (in run).
  useEffect(() => {
    if (declining) field.current?.focus();
    else if (wasDeclining.current) decline.current?.focus();
    wasDeclining.current = declining;
  }, [declining]);

  const toggle = (open: boolean) => {
    setError("");
    setDeclining(open);
  };
  // A thrown action (the network dropped, a deploy changed the action's id) is a failure like any other. `target`:
  // Request's (key.ts), whose key an ask or keyUsed spends; anything else keeps it for the next press, even after
  // leaving the page and coming back.
  const run = (verb: Verb, act: () => Promise<Answer>, target?: string) => {
    setError("");
    start(async () => {
      let a: Answer;
      try {
        a = await act();
      } catch (e) {
        unstable_rethrow(e); // Next's redirect (signed out) and navigation errors pass through
        a = { state: "failed", line: FAILED[verb] };
      }
      if (target && dropsKey(a)) dropKey(target);
      if (a.state === "failed") return setError(a.line);
      onDone(a.line);
      box.current?.focus();
    });
  };

  return (
    <div ref={box} tabIndex={-1} className={styles.row}>
      <div className={styles.rowText}>
        <p className={styles.rowTitle} data-done={done ? "" : undefined} aria-live="polite">
          <Figs text={row.text} show={show} />
        </p>
        <p className={styles.small} aria-live="polite">
          <Figs text={done ?? row.detail} show={show} />
        </p>
        {error && (
          <p role="alert" className={styles.warn}>
            <Figs text={error} show={show} />
          </p>
        )}
      </div>
      {!done && !declining && (
        <div className={styles.btns}>
          {row.kind === "refund" && (
            <button ref={decline} type="button" className={styles.btn} disabled={busy} onClick={() => {
                seen();
                toggle(true);
              }}>
              Decline
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.glass}`}
            disabled={busy}
            onClick={() => {
              if (!seen()) return;
              if (row.kind === "refund") return run("approve", () => approveRefund(host, row.id));
              const target = askTarget(host, undefined, row.amountPaise);
              run("request", () => askPayout(host, row.amountPaise, undefined, keyFor(target)), target);
            }}
          >
            {show ? (row.kind === "refund" ? "Yes, approve" : "Yes, request") : row.kind === "refund" ? "Approve" : "Request"}
          </button>
        </div>
      )}
      {!done && declining && row.kind === "refund" && (
        <form
          className={styles.reason}
          onSubmit={(e) => {
            e.preventDefault();
            run("decline", () => declineRefund(host, row.id, why));
          }}
        >
          <label>
            <span className={styles.small}>{row.why}</span>
            <input ref={field} className={styles.field} value={why} onChange={(e) => setWhy(e.target.value)} minLength={3} maxLength={500} required />
          </label>
          <div className={styles.btns}>
            <button type="button" className={styles.btn} disabled={busy} onClick={() => toggle(false)}>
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
