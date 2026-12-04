"use client";

import { startTransition, useActionState } from "react";
import { ui } from "../../ui";
import type { Done } from "../actions";
import act from "../act.module.css";
import { type Coded, sendPaperCode, signPaper } from "./actions";

// Signing: a code on WhatsApp first, then the name and the code. The sign form is sent by hand, so a wrong code keeps
// the name typed.
export function SignForm({ id }: { id: string }) {
  const [sent, send, sending] = useActionState(sendPaperCode, {} as Coded);
  const [signed, sign, signing] = useActionState(signPaper, {} as Done);
  return (
    <>
      <form action={send} className={act.form}>
        <input type="hidden" name="id" value={id} />
        <p className={ui.secondary}>
          {sent.sentTo ? `A 6-digit code is on its way to ${sent.sentTo} on WhatsApp.` : "We send a 6-digit code on WhatsApp to the verified phone on your account."}
        </p>
        {sent.error && (
          <p role="alert" className={act.alert}>
            {sent.error}
          </p>
        )}
        <div>
          <button className={sent.sentTo ? ui.btn : `${ui.btn} ${ui.primary}`} disabled={sending}>
            {sent.sentTo ? "Send a new code" : "Send code"}
          </button>
        </div>
      </form>
      {sent.sentTo && (
        <form
          className={act.form}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            startTransition(() => sign(f));
          }}
        >
          <input type="hidden" name="id" value={id} />
          <label className={act.label}>
            Your full name
            <input name="name" className={ui.input} required minLength={2} maxLength={120} autoComplete="name" />
          </label>
          <label className={act.label}>
            Code
            <input name="code" className={ui.input} required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" />
          </label>
          <p className={ui.secondary}>
            Typing your name and the code signs this version as shown above. Your phone, address, browser and the time are kept with it.
          </p>
          {signed.error && (
            <p role="alert" className={act.alert}>
              {signed.error}
            </p>
          )}
          <div>
            <button className={`${ui.btn} ${ui.primary}`} disabled={signing}>
              Sign
            </button>
          </div>
        </form>
      )}
    </>
  );
}
