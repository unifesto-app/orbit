"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { signStep } from "../../../../../money";
import { Figs } from "../../figs";
import home from "../../home.module.css";
import { sendCode, signPaper } from "../actions";
import styles from "../money.module.css";

// Signing (Agreement.dc.html, Takes 17 and 19): a typed name, Get the code (WhatsApp), the code, Sign. A wrong or expired
// code puts the API's words on the line in amber and keeps the code in the field. Signed, the page reads again (the
// action revalidates) and shows the signed view.
const SIGNED = "orbit:signed";

// "Payouts are open.": after Sign, the form is gone, so focus lands here (only then, not on every visit).
export function Opened() {
  const p = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sessionStorage.getItem(SIGNED)) {
      sessionStorage.removeItem(SIGNED);
      p.current?.focus();
    }
  }, []);
  return (
    <p ref={p} tabIndex={-1} role="status" className={styles.open}>
      Payouts are open.
    </p>
  );
}

export function Sign({ host, paperId }: { host: string; paperId: string }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  // `sent`: a code is out (or one went under a minute ago, the API's tooSoon), so the Code field shows. `phone`: where.
  const [sent, setSent] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const codeField = useRef<HTMLInputElement>(null);
  const step = signStep(name, code, sent);

  const run = (act: () => Promise<void>, failed: string) => {
    setError("");
    start(async () => {
      try {
        await act();
      } catch (e) {
        unstable_rethrow(e); // Next's redirect (signed out) and navigation errors pass through
        setError(failed);
      }
    });
  };
  const getCode = () =>
    run(async () => {
      const r = await sendCode(host, paperId);
      if (!r.ok) {
        setError(r.message);
        if (r.error !== "tooSoon") return;
      } else {
        setPhone(r.phone);
        setCode("");
      }
      setSent(true);
      requestAnimationFrame(() => codeField.current?.focus());
    }, "Couldn't send the code. Try again.");
  const sign = () =>
    run(async () => {
      sessionStorage.setItem(SIGNED, "1"); // the signed view takes focus once it shows (Opened)
      const r = await signPaper(host, paperId, name.trim(), code);
      if (!r.ok) {
        sessionStorage.removeItem(SIGNED);
        setError(r.message);
      }
    }, "Couldn't sign. Try again.");

  const says = error || (sent && phone ? `Sent on WhatsApp to ${phone}.` : "You sign with your typed name and a code on WhatsApp.");
  return (
    <form
      className={styles.signForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!step.ready || busy) return;
        if (sent) sign();
        else getCode();
      }}
    >
      <label className={styles.signLabel}>
        Your full name
        <input className={styles.signInput} type="text" autoComplete="name" placeholder="As your signature" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </label>
      {sent && (
        <label className={styles.signLabel}>
          Code
          <input
            ref={codeField}
            className={`${styles.signInput} ${styles.code}`}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="6 digits"
            value={code}
            onChange={(e) => {
              setError("");
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
            }}
          />
        </label>
      )}
      <p role="status" className={error ? home.warn : home.small}>
        <Figs text={says} />
      </p>
      {sent && (
        <div>
          <button type="button" className={`${home.btn} ${home.tall}`} disabled={busy} onClick={getCode}>
            Send a new code
          </button>
        </div>
      )}
      <button type="submit" className={`${home.btn} ${home.glass} ${styles.go}`} disabled={busy || !step.ready}>
        {step.label}
      </button>
    </form>
  );
}
