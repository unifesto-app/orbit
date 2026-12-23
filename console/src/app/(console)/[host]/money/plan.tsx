"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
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
  const pick = (id: string) => {
    setError("");
    start(async () => {
      try {
        const r = await switchPlan(host, id);
        if (!r.ok) setError(r.message);
      } catch (e) {
        unstable_rethrow(e);
        setError("Couldn't switch. Try again.");
      }
    });
  };
  return (
    <section className={home.list}>
      <h2 className={`${home.h2} ${home.listHead}`}>Fee plan</h2>
      {plans.map((p) => (
        <div key={p.id} className={styles.acct}>
          <span className={styles.payoutText}>
            <span className={styles.title}>
              <Figs text={p.label} />
            </span>
            <span className={home.small}>
              <Figs text={p.note} />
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
