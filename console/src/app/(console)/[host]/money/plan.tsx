"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Figs } from "../figs";
import home from "../home.module.css";
import { switchPlan } from "./actions";
import styles from "./money.module.css";

type PlanLine = { id: string; label: string; note: string; mine: boolean };

// Fee plan: both plans, Yours on the host's, Switch on the other. Done, the page reads again; a failure shows the API's
// message under the plans.
export function Plan({ host, plans }: { host: string; plans: PlanLine[] }) {
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  // Switch goes with the switch, so focus moves to the row that's now Yours once the page has read again.
  const want = useRef<string | null>(null);
  const rows = useRef<Record<string, HTMLDivElement | null>>({});
  const mine = plans.find((p) => p.mine)?.id;
  useEffect(() => {
    if (mine && want.current === mine) {
      rows.current[mine]?.focus();
      want.current = null;
    }
  }, [mine]);
  const pick = (id: string) => {
    setError("");
    want.current = id;
    start(async () => {
      try {
        const r = await switchPlan(host, id);
        if (!r.ok) {
          want.current = null;
          setError(r.message);
        }
      } catch (e) {
        unstable_rethrow(e);
        want.current = null;
        setError("Couldn't switch. Try again.");
      }
    });
  };
  return (
    <section className={home.list}>
      <h2 className={`${home.h2} ${home.listHead}`}>Fee plan</h2>
      {plans.map((p) => (
        <div
          key={p.id}
          ref={(el) => {
            rows.current[p.id] = el;
          }}
          tabIndex={-1}
          className={styles.acct}
        >
          <span className={styles.payoutText}>
            <span className={styles.title}>
              <Figs text={p.label} />
            </span>
            <span className={home.small}>
              <Figs text={p.note} show />
            </span>
          </span>
          {p.mine ? (
            <span className={styles.yours}>
              <span aria-hidden="true" className={`${styles.sw} ${styles.bank}`} />
              Yours
            </span>
          ) : (
            <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => pick(p.id)} aria-label={`Switch to ${p.label}`}>
              Switch
            </button>
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className={home.warn}>
          {error}
        </p>
      )}
      <span className={`${home.small} ${styles.under}`}>For every event you run. A switch counts for sales from now on; each sale so far keeps its plan.</span>
    </section>
  );
}
