"use client";

import type { Audience, AutoMessages } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { AUDIENCE_LABELS, canSend, leftLine, MAYBE_SENT, reachOf } from "../../../../../../event";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { announce, type Said, saveAuto } from "../actions";
import styles from "../event.module.css";

async function tryIt(act: () => Promise<Said>, failed: string): Promise<Said> {
  try {
    return await act();
  } catch (x) {
    unstable_rethrow(x);
    return { ok: false, message: failed };
  }
}

// Announce (EventMessages.dc.html): the message, who it goes to with how many that is, Send. Send is off with nothing
// typed, nobody to reach or none of today's 3 left, and says which. A sent message clears the box; a refused one keeps it.
export function Announce({ host, id, left, holders, notIn }: { host: string; id: string; left: number; holders: number; notIn: number }) {
  const [text, setText] = useState("");
  const [audience, setAudience] = useState<Audience>("everyone");
  const [tried, setTried] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const fid = useId();
  const reach = reachOf({ holders, notIn }, audience);
  // After a send the button stays, but the page re-reads under it: focus goes to the "Sent." line, else Sent's heading.
  const done = useRef<HTMLParagraphElement>(null);
  const [sentAt, setSentAt] = useState(0);
  useEffect(() => {
    if (sentAt) (done.current ?? document.getElementById("event-sent"))?.focus();
  }, [sentAt]);
  const ok = canSend(text, left, reach) && !busy;
  const why = ok ? null : left <= 0 ? "left" : reach <= 0 ? "reach" : tried && !text.trim() ? "text" : null;

  const send = () => {
    if (!ok) return setTried(true);
    setSaid(null);
    start(async () => {
      const r = await tryIt(() => announce(host, id, { text, audience }), MAYBE_SENT);
      if (!r.ok) return setSaid(r.message);
      setText("");
      setTried(false);
      setSaid("Sent.");
      setSentAt(Date.now());
    });
  };

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className={styles.field}>
        <label htmlFor={`${fid}-text`} className={styles.label}>
          Message
        </label>
        <textarea
          id={`${fid}-text`}
          className={`${styles.input} ${styles.area}`}
          rows={4}
          maxLength={500}
          placeholder="The second half starts at 9:15. Grab a seat."
          value={text}
          onChange={(e) => {
            setSaid(null);
            setText(e.target.value);
          }}
        />
      </div>
      <fieldset className={styles.choice}>
        <legend className={styles.label}>Send to</legend>
        {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
          <label key={a} className={styles.check}>
            <input type="radio" name={`${fid}-audience`} value={a} checked={audience === a} onChange={() => setAudience(a)} />
            <span>
              <Figs text={`${AUDIENCE_LABELS[a]} · ${reachOf({ holders, notIn }, a)}`} />
            </span>
          </label>
        ))}
      </fieldset>
      {why === "reach" && (
        <p id={`${fid}-why`} className={home.warn}>
          {audience === "everyone" ? "Nobody holds a ticket yet." : "Everyone holding a ticket is in."}
        </p>
      )}
      {why === "text" && (
        <p id={`${fid}-why`} className={home.warn}>
          Write the message first.
        </p>
      )}
      {said && (
        <p
          ref={said === "Sent." ? done : undefined}
          tabIndex={said === "Sent." ? -1 : undefined}
          role={said === "Sent." ? "status" : "alert"}
          className={said === "Sent." ? home.dim : home.warn}
        >
          <Figs text={said} />
        </p>
      )}
      <div className={styles.sendRow}>
        <button
          type="submit"
          aria-disabled={!ok}
          aria-describedby={why === "left" ? `${fid}-left` : why ? `${fid}-why` : undefined}
          className={`${home.btn} ${home.glass} ${t.go} ${styles.save}`}
        >
          {busy ? "Sending…" : "Send"}
        </button>
        <span id={`${fid}-left`} className={home.small}>
          <Figs text={leftLine(left)} />
        </span>
      </div>
    </form>
  );
}

const SWITCHES: { key: keyof AutoMessages; label: string }[] = [
  { key: "tomorrow", label: "A day before: when and where" },
  { key: "startingSoon", label: "An hour before: starting soon" },
  { key: "thanks", label: "After it ends: thanks for coming" },
];

// Sent on their own: the three switches and Save ("Saved" after). Fresh switches from the server start the draft again,
// done in render.
export function AutoSwitches({ host, id, now }: { host: string; id: string; now: AutoMessages }) {
  const key = JSON.stringify(now);
  const [seen, setSeen] = useState(key);
  const [d, setD] = useState(now);
  if (seen !== key) {
    setSeen(key);
    setD(now);
  }
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const hid = useId();
  const save = () =>
    start(async () => {
      const r = await tryIt(() => saveAuto(host, id, d), "Couldn't save. Try again.");
      setSaid(r.ok ? "Saved" : r.message);
    });
  return (
    <section className={styles.section} aria-labelledby={hid}>
      <h2 id={hid} className={home.h2}>
        Sent on their own
      </h2>
      {SWITCHES.map((s) => (
        <label key={s.key} className={styles.check}>
          <input
            type="checkbox"
            checked={d[s.key]}
            onChange={(e) => {
              setSaid(null);
              setD((x) => ({ ...x, [s.key]: e.target.checked }));
            }}
          />
          {s.label}
        </label>
      ))}
      <div className={styles.sendRow}>
        <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go}`} onClick={() => !busy && save()}>
          {busy ? "Saving…" : "Save"}
        </button>
        <span aria-live="polite" className={said && said !== "Saved" ? home.warn : home.small}>
          {said}
        </span>
      </div>
    </section>
  );
}
