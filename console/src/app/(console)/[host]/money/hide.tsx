"use client";

import { useId, useSyncExternalStore } from "react";
import { amountsHidden, hideAmounts, onAmounts } from "../../../../amounts";
import inbox from "../../inbox/inbox.module.css";
import styles from "./money.module.css";

// Hide amounts (pattern 33): every ₹ amount in the Console, in this browser (amounts.ts). The switch is the Inbox's.
export function Hide() {
  const on = useSyncExternalStore(onAmounts, amountsHidden, () => false);
  const id = useId();
  return (
    <span className={styles.hide}>
      <span id={id}>Hide amounts</span>
      <button type="button" role="switch" aria-checked={on} aria-labelledby={id} className={inbox.switch} onClick={() => hideAmounts(!on)}>
        <span aria-hidden="true" className={inbox.knob} />
      </button>
    </span>
  );
}
