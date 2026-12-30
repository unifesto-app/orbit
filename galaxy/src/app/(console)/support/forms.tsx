"use client";

import { SUPPORT_BODY_MAX } from "@orbit/contract";
import { useActionState } from "react";
import { sendKeeping, useCleared } from "../../live-search";
import { ui } from "../../ui";
import type { Done } from "../actions";
import { replySupport, setSupportStatus } from "../actions";
import styles from "../act.module.css";

// The reply box: sent, it clears and the page reads again with the reply in it. When the API says no, its message
// shows and the reply stays.
export function Reply({ id }: { id: string }) {
  const [state, submit, pending] = useActionState(replySupport, {} as Done);
  const form = useCleared(state, (s) => s.ok);
  return (
    <form ref={form} action={submit} onSubmit={sendKeeping(submit)}>
      <input type="hidden" name="id" value={id} />
      <label className={styles.label}>
        Reply
        <textarea name="body" className={styles.reason} required maxLength={SUPPORT_BODY_MAX} placeholder="They see this in the app, and get a push and an email saying Orbit replied" />
      </label>
      <p className={`${ui.secondary} ${styles.note}`}>Logged. Marks the thread answered.</p>
      {state.error && (
        <p role="alert" className={styles.alert}>
          {state.error}
        </p>
      )}
      <button className={`${ui.btn} ${ui.primary}`} disabled={pending}>
        Send reply
      </button>
    </form>
  );
}

// Close, or Reopen a closed thread: beside Send reply (support.module.css), though a form of its own.
export function SetStatus({ id, closed }: { id: string; closed: boolean }) {
  const [state, submit, pending] = useActionState(setSupportStatus, {} as Done);
  return (
    <form action={submit}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={closed ? "open" : "closed"} />
      <button className={ui.btn} disabled={pending}>
        {closed ? "Reopen" : "Close"}
      </button>
      {state.error && (
        <p role="alert" className={styles.alert}>
          {state.error}
        </p>
      )}
    </form>
  );
}
