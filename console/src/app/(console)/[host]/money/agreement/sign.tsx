"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { signStep } from "../../../../../money";
import { Figs } from "../../figs";
import home from "../../home.module.css";
import { sendCode, signPaper } from "../actions";
import styles from "../money.module.css";

// Signing (Agreement.dc.html, Takes 17 and 19): a typed name, Get the code (WhatsApp), the code, Sign. A wrong or expired
// code puts the API's words on the line in amber and keeps the code in the field. Signed, the page reads again (the
// action revalidates) and shows the signed view.
export function Sign({ host, paperId }: { host: string; paperId: string }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const codeField = useRef<HTMLInputElement>(null);
  const step = signStep(name, code, phone !== null);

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
      if (!r.ok) return setError(r.message);
      setPhone(r.phone);
      setCode("");
      requestAnimationFrame(() => codeField.current?.focus());
    }, "Couldn't send the code. Try again.");
  const sign = () =>
    run(async () => {
      const r = await signPaper(host, paperId, name.trim(), code);
      if (!r.ok) setError(r.message);
    }, "Couldn't sign. Try again.");

  const says = error || (phone ? `Sent on WhatsApp to ${phone}.` : "You sign with your typed name and a code on WhatsApp.");
  return (
    <form
      className={styles.signForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!step.ready || busy) return;
        if (phone) sign();
        else getCode();
      }}
    >
      <label className={styles.signLabel}>
        Your full name
        <input className={styles.signInput} type="text" autoComplete="name" placeholder="As your signature" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </label>
      {phone && (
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
      {phone && (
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
