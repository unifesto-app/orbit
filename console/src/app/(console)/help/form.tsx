"use client";

import { SUPPORT_BODY_MAX, type SupportApp } from "@orbit/contract";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { tryIt, useWrite } from "../[host]/events/[id]/edit/try";
import ev from "../[host]/events/[id]/event.module.css";
import home from "../[host]/home.module.css";
import { sendSupport } from "./actions";
import styles from "./help.module.css";

// Write to us (Help.dc.html). Sent: the field clears, the page reads the thread again, and focus goes to "Sent." Refused:
// the API's words, and what was typed stays. One send at a time (useWrite).
export function Write({ app }: { app: SupportApp }) {
  const [text, setText] = useState("");
  const [said, setSaid] = useState<{ ok: true } | { ok: false; message: string } | null>(null);
  const { busy, run } = useWrite();
  const router = useRouter();
  const fid = useId();
  const sent = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (said?.ok) sent.current?.focus({ preventScroll: true });
  }, [said]);

  const off = busy || !text.trim();
  const send = () => {
    if (off) return;
    run(async () => {
      setSaid(null);
      const r = await tryIt(() => sendSupport(app, text), "Couldn't send. Try again.");
      if (r.ok) {
        setText("");
        router.refresh();
      }
      setSaid(r);
    });
  };

  return (
    <form
      className={styles.write}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className={ev.field}>
        <label htmlFor={fid} className={ev.label}>
          Write to us
        </label>
        <textarea
          id={fid}
          rows={5}
          className={`${ev.input} ${ev.area}`}
          value={text}
          onChange={(e) => {
            setSaid(null);
            setText(e.target.value);
          }}
          readOnly={busy}
          maxLength={SUPPORT_BODY_MAX}
          placeholder="What happened? Name the event or the day if it’s about one."
        />
      </div>
      <div className={styles.foot}>
        <button type="submit" aria-disabled={off} className={`${home.btn} ${home.glass} ${home.tall} ${styles.send}`}>
          {busy ? "Sending…" : "Send"}
        </button>
        {said?.ok && (
          <span ref={sent} tabIndex={-1} role="status" className={`${home.small} ${styles.sent}`}>
            Sent.
          </span>
        )}
      </div>
      {said && !said.ok && (
        <p role="alert" className={styles.warn}>
          {said.message}
        </p>
      )}
    </form>
  );
}
