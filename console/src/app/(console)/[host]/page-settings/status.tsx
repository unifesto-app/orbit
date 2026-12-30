"use client";

import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { type Action, confirmOf, type Move } from "../../../../hostpage";
import home from "../home.module.css";
import { moveHost } from "./actions";
import styles from "./page.module.css";
import { Tick } from "./verify";

const FAILED = "Couldn't do that. Try again.";

// Status, the tick, and the owner's moves (HostPage.dc.html). Pause and Archive confirm in place; Resume and Restore go
// at once. Done, the page reads again and focus moves to the status, the button being gone. `verify`: Verification
// (verify.tsx), when the API sends it; else the tick or its lack, as before.
export function Status({
  host, name, word, reason, verified, verify, moves, line,
}: { host: string; name: string; word: string; reason: string | null; verified: boolean; verify: ReactNode; moves: Move[]; line: string | null }) {
  const [asking, setAsking] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const status = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  const pills = useRef<Partial<Record<Action, HTMLButtonElement | null>>>({});
  // Where focus goes once the confirm closes: back on the move after Not now, onto the status once it went.
  const closing = useRef<Action | "status" | null>(null);
  useEffect(() => {
    if (asking) title.current?.focus();
    else if (closing.current) (closing.current === "status" ? status.current : pills.current[closing.current])?.focus();
    closing.current = null;
  }, [asking]);

  const go = (action: Action) => {
    setError("");
    start(async () => {
      let r;
      try {
        r = await moveHost(host, action);
      } catch (e) {
        unstable_rethrow(e);
        r = { ok: false as const, message: FAILED };
      }
      if (!r.ok) setError(r.message);
      closing.current = "status";
      if (asking) setAsking(null);
      else status.current?.focus();
    });
  };
  const ask = asking && confirmOf(asking, name);

  return (
    <section className={styles.status}>
      <h2 className={home.h2}>Status</h2>
      <div ref={status} tabIndex={-1} className={styles.statusRow}>
        <span>Status</span>
        <span className={styles.value}>
          <span aria-hidden="true" className={styles.dot} data-live={word === "Live" ? "" : undefined} />
          {word}
        </span>
      </div>
      {reason && <span className={home.small}>{reason}</span>}
      {verify ?? (
        <span className={styles.verified}>
          {verified && <Tick />}
          {verified ? "Verified" : "Not verified"}
        </span>
      )}
      {verify && (ask || moves.length > 0 || line) && <hr className={styles.rule} />}
      {ask ? (
        <div className={styles.confirm}>
          <span className={styles.confirmText}>
            <span ref={title} tabIndex={-1} className={styles.confirmTitle}>
              {ask.title}
            </span>
            <span className={home.small}>{ask.line}</span>
          </span>
          <span className={home.btns}>
            <button
              type="button"
              className={`${home.btn} ${home.glass} ${home.tall}`}
              disabled={busy}
              onClick={() => {
                closing.current = asking;
                setAsking(null);
              }}
            >
              Not now
            </button>
            <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={() => go(asking)}>
              {ask.go}
            </button>
          </span>
        </div>
      ) : (
        moves.length > 0 && (
          <div className={styles.moves}>
            {moves.map((m) =>
              m.notYet ? (
                <div key={m.action} className={styles.statusRow}>
                  <span>{m.label}</span>
                  <span className={styles.notYet}>Not yet</span>
                </div>
              ) : (
                <button
                  key={m.action}
                  ref={(el) => {
                    pills.current[m.action] = el;
                  }}
                  type="button"
                  className={`${home.btn} ${home.glass}`}
                  disabled={busy}
                  onClick={() => (confirmOf(m.action, name) ? (setError(""), setAsking(m.action)) : go(m.action))}
                >
                  {m.label}
                </button>
              ),
            )}
          </div>
        )
      )}
      {error && error !== line && (
        <p role="alert" className={home.warn}>
          {error}
        </p>
      )}
      {line && <span className={home.small}>{line}</span>}
    </section>
  );
}
