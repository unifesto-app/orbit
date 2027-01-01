"use client";

import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { said } from "../../words";
import styles from "./code.module.css";

// "Confirm it's you" on the account page: the code's six cells and the alert, as sign-in had them before its new page
// (docs/design/website/login/). They go when the account page is rebuilt, which uses sign-in's own field.

// Every step's form says method="post": sent before the page is ready, a form falls back to the browser's own submit,
// and a GET would put the typed phone or email in the address, Caddy's access log and the browser's history.
const submit = (then: (form: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  then(new FormData(e.currentTarget));
};

// The 6-digit code in six cells: one real field under them, so typing, pasting and the browser's offer all work. Filling
// the sixth digit sends it. A new code waits out the API's resend time, counted down on its word. `other` is the word
// beside that (sign-in's Change number); the account page's "Confirm it's you" passes Cancel.
export function Code({
  wait,
  busy,
  alert,
  onCode,
  onResend,
  other,
}: {
  wait: number;
  busy: boolean;
  alert: ReactNode;
  onCode: (code: string) => void;
  onResend: (setLeft: (s: number) => void) => void;
  other?: ReactNode;
}) {
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(wait);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <form method="post" aria-busy={busy || undefined} className={styles.form} onSubmit={submit(() => !busy && /^\d{6}$/.test(code) && onCode(code))}>
      <div className={styles.cells}>
        <input
          name="code"
          aria-label="6-digit code"
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            if (v.length === 6 && !busy) onCode(v);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          autoFocus
        />
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`num ${styles.cell}`} data-at={i === Math.min(code.length, 5) || undefined} aria-hidden="true">
            {code[i]}
          </span>
        ))}
      </div>
      {alert}
      <div className={styles.buttons}>
        <button className="button" disabled={busy || code.length < 6}>
          Continue
        </button>
        <div className={styles.more}>
          <button type="button" className={styles.text} disabled={busy || left > 0} onClick={() => onResend(setLeft)}>
            {left > 0 ? (
              <>
                Send a new code in <span className="num">{left}s</span>
              </>
            ) : (
              "Send a new code"
            )}
          </button>
          {other}
        </div>
      </div>
    </form>
  );
}

// What went wrong, just above the step's buttons, as Book's status line (W29): the first sentence bold, the rest quiet
// under it, no error colour (W40). Every message is Orbit's own (the API's, session.ts's, this file's), so curly applies,
// except a suspension's reason, staff-typed in HQ, which said() keeps as sent.
export function Alert({ error }: { error: string | null }) {
  if (!error) return null;
  const [bold, quiet] = said(error);
  return (
    <div role="alert" className={styles.alert}>
      <p className={styles.bold}>{bold}</p>
      {quiet && <p className={styles.quiet}>{quiet}</p>}
    </div>
  );
}
