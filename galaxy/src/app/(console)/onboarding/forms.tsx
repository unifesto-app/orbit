"use client";

import { useActionState } from "react";
import { ui } from "../../ui";
import type { Done } from "../actions";
import act from "../act.module.css";
import { answerInvite } from "./actions";

// Accept, while the invite waits for an answer, and Decline, until it's signed.
export function Answer({ id, accept }: { id: string; accept: boolean }) {
  const [state, answer, pending] = useActionState(answerInvite, {} as Done);
  return (
    <form action={answer} className={act.form}>
      <input type="hidden" name="id" value={id} />
      {state.error && (
        <p role="alert" className={act.alert}>
          {state.error}
        </p>
      )}
      <div className={ui.row}>
        {accept && (
          <button name="answer" value="accept" className={`${ui.btn} ${ui.primary}`} disabled={pending}>
            Accept
          </button>
        )}
        <button name="answer" value="decline" className={ui.btn} disabled={pending}>
          Decline
        </button>
      </div>
    </form>
  );
}
