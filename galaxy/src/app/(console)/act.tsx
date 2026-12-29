"use client";

import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useActionState, useEffect, useEffectEvent, useRef, useState } from "react";
import { dropKey, type Keyed, keyFor, keyTarget } from "../../key";
import { REPEAT } from "@orbit/contract";
import { ui } from "../ui";
import type { Done } from "./actions";
import styles from "./act.module.css";

// One risky action: a button that opens its form, any fields of its own, the reason (which the other side sees) and
// the action itself. It closes once the API has made the change; the API's message shows when it says no. `onDone`
// is for results the page holds itself (People search), which the server's refresh doesn't reach. `keyed` (money
// writes, API28) sends the waiting `key` of what the press is for (key.ts: the payment, or the payout's event or host and
// amount, read from the form at press time), kept in the tab till the API says done (or keyUsed: it went on other
// details), so a press after a lost answer, even after leaving the page and coming back, gets the first one back
// instead of doing it twice. A thrown action (the network dropped, a deploy) is an error like the API's: the key stays.
// A repeat (done earlier, API33) stays open saying so (REPEAT): nothing new was made.
export function Act({
  label,
  action,
  hidden,
  who,
  children,
  onDone,
  optional,
  note,
  keyed,
  title,
}: {
  label: string;
  action: (prev: Done, form: FormData) => Promise<Done>;
  hidden: Record<string, string>;
  who: string; // who sees the reason, e.g. "They see this"
  children?: ReactNode;
  onDone?: () => void;
  optional?: boolean; // the reason may be left empty, and nobody is emailed (Reports)
  note?: string; // what happens with the reason, when it isn't the email to the feature's holders
  keyed?: Keyed;
  title?: string; // what it acts on, where several buttons say the same: heads the open form and names both buttons
}) {
  const box = useRef<HTMLDetailsElement>(null);
  const [state, submit, pending] = useActionState(async (prev: Done, f: FormData): Promise<Done> => {
    try {
      const d = await action(prev, f);
      if (keyed && (d.ok || d.code === "keyUsed")) dropKey(keyTarget(keyed, f)); // spent: the next press is a new one
      return d;
    } catch (e) {
      unstable_rethrow(e); // Next's redirect (signed out) and navigation errors pass through
      return { error: "Couldn't reach Orbit. Try again." };
    }
  }, {});
  const done = useEffectEvent(() => onDone?.());
  useEffect(() => {
    if (!state.ok || state.repeat) return;
    if (box.current) box.current.open = false;
    done();
  }, [state.ok]);
  // Off while the action is on its way: it can't be called back. Closed from inside, so focus goes back to the button that opened it rather than being lost with the form.
  const notNow = () => {
    if (!box.current) return;
    box.current.open = false;
    box.current.querySelector("summary")?.focus();
  };

  return (
    <details ref={box} className={styles.act}>
      <summary className={ui.btn} aria-label={title}>{label}</summary>
      <form
        action={
          keyed
            ? (f) => {
                f.set("key", keyFor(keyTarget(keyed, f)));
                submit(f);
              }
            : submit
        }
        className={styles.form}
      >
        {title && <p className={styles.title}>{title}</p>}
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {children}
        <label className={styles.label}>
          {optional ? "Note (optional)" : "Reason"}
          <textarea name="reason" className={styles.reason} required={!optional} minLength={optional ? undefined : 3} maxLength={optional ? 1000 : 500} placeholder={who} />
        </label>
        <p className={`${ui.secondary} ${styles.note}`}>{note ?? (optional ? "Logged." : "Logged, and everyone with this access is emailed.")}</p>
        {state.error && (
          <p role="alert" className={styles.alert}>
            {state.error}
          </p>
        )}
        {state.repeat && (
          <p role="status" className={ui.secondary}>
            {REPEAT}
          </p>
        )}
        <div className={ui.row}>
          <button className={`${ui.btn} ${ui.primary}`} aria-label={title} disabled={pending}>
            {label}
          </button>
          <button type="button" className={ui.btnLink} onClick={notNow} disabled={pending}>
            Not now
          </button>
        </div>
      </form>
    </details>
  );
}

// An id and a button that copies it. Here, not in ui.tsx: it needs the browser, and ui.tsx is the server's too.
export function Copy({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className={styles.copy}>
      <span className="num">{value}</span>
      <button type="button" aria-label={`Copy ${value}`} onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => setCopied(false))} onBlur={() => setCopied(false)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="8" y="8" width="12" height="12" rx="3" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
        </svg>
      </button>
      <span role="status" className={styles.copied}>
        {copied && "Copied"}
      </span>
    </span>
  );
}
