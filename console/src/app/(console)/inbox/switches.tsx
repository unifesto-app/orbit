"use client";

import { unstable_rethrow } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { QUIET, type SwitchKey } from "../../../inbox";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { setSwitch } from "./actions";
import styles from "./inbox.module.css";

const FAILED = "Couldn't save that. Try again.";
type On = Record<SwitchKey, boolean>;

// Your hosts (Inbox.dc.html): three switches, each sent alone on a flip and flipped back on a refusal. A re-read (another
// tab, a reload) starts them again from the server's, re-synced in render rather than by keying.
export function Switches({ on, pushNote, emailNote, here }: { on: On; pushNote: string; emailNote: string; here: string }) {
  const [state, setState] = useState(on);
  const seenKey = JSON.stringify(on);
  const [seen, setSeen] = useState(seenKey);
  if (seen !== seenKey) {
    setSeen(seenKey);
    setState(on);
  }
  const [error, setError] = useState<SwitchKey | null>(null);
  const [busy, start] = useTransition();
  const id = useId();

  const flip = (key: SwitchKey) => {
    if (busy) return;
    const next = !state[key];
    setError(null);
    setState((s) => ({ ...s, [key]: next }));
    start(async () => {
      let ok = false;
      try {
        ok = (await setSwitch(key, next)).ok;
      } catch (x) {
        unstable_rethrow(x);
      }
      if (ok) return;
      setState((s) => ({ ...s, [key]: !next }));
      setError(key);
    });
  };

  const rows: [SwitchKey, string, string][] = [
    ["push.yourHosts", "Push", pushNote],
    ["email.yourHosts", "Email", emailNote],
    ["quiet", "Quiet hours", QUIET],
  ];

  return (
    <section className={styles.section}>
      <h2 className={`${home.h2} ${styles.h2}`}>Your hosts</h2>
      {rows.map(([key, label, note], n) => (
        <div key={key} className={styles.switchRow}>
          <span className={styles.text}>
            <span id={`${id}-${n}`}>{label}</span>
            <span id={`${id}-${n}-note`} className={home.small}>
              <Figs text={note} />
            </span>
            {error === key && (
              <span role="alert" className={styles.warn}>
                {FAILED}
              </span>
            )}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={state[key]}
            aria-labelledby={`${id}-${n}`}
            aria-describedby={`${id}-${n}-note`}
            aria-disabled={busy || undefined}
            className={styles.switch}
            onClick={() => flip(key)}
          >
            <span aria-hidden="true" className={styles.knob} />
          </button>
        </div>
      ))}
      <span className={`${home.small} ${styles.here}`}>{here}</span>
    </section>
  );
}
