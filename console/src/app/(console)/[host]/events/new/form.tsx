"use client";

import { useId, useState, useTransition } from "react";
import { Figs } from "../../figs";
import home from "../../home.module.css";
import t from "../../today.module.css";
import { copyEvent, makeDraft } from "../actions";
import ev from "../[id]/event.module.css";
import styles from "../[id]/edit/edit.module.css";
import { tryIt } from "../[id]/edit/try";

// The draft from its name alone. Done: the action goes on to its Edit. A second click while it goes makes nothing.
export function NewForm({ host }: { host: string }) {
  const [title, setTitle] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const fid = useId();
  const named = title.trim().length > 0;
  const make = () => {
    if (!named || busy) return;
    start(async () => {
      setSaid(null);
      const r = await tryIt(() => makeDraft(host, title));
      if (!r.ok) setSaid(r.message);
    });
  };
  return (
    <form
      className={styles.section}
      onSubmit={(e) => {
        e.preventDefault();
        make();
      }}
    >
      <div className={ev.field}>
        <label htmlFor={fid} className={ev.label}>
          Title
        </label>
        <input id={fid} className={ev.input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Open Mic Friday" autoComplete="off" />
        <span id={`${fid}-line`} className={styles.line}>
          Name it first. Everything else can come later.
        </span>
      </div>
      {said && (
        <p role="alert" className={styles.warn}>
          <Figs text={said} />
        </p>
      )}
      <button type="submit" aria-disabled={!named || busy} aria-describedby={named ? undefined : `${fid}-line`} className={`${home.btn} ${home.glass} ${t.go} ${t.start} ${styles.off}`}>
        {busy ? "Making…" : "Make the draft"}
      </button>
    </form>
  );
}

// Or copy one: the page, pictures, tickets and acts, without a date. Each row goes on to the copy's Edit.
export function CopyRows({ host, rows }: { host: string; rows: { id: string; title: string; when: string }[] }) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [going, setGoing] = useState<string | null>(null);
  const copy = (id: string) => {
    if (busy) return;
    setGoing(id);
    start(async () => {
      setSaid(null);
      const r = await tryIt(() => copyEvent(host, id));
      if (!r.ok) setSaid(r.message);
    });
  };
  return (
    <section className={`${styles.section} ${styles.tight}`} aria-labelledby="copy-one">
      <h2 id="copy-one" className={home.h2}>
        Or copy one
      </h2>
      <div className={styles.list}>
        {rows.map((r) => (
          <div key={r.id} className={styles.row}>
            <span className={`${styles.rowTitle} ${styles.wrap}`}>
              {r.title}
              {r.when && <Figs text={` · ${r.when}`} />}
            </span>
            <button type="button" aria-label={`Copy ${r.title}`} aria-disabled={busy} className={`${home.btn} ${t.go} ${styles.off}`} onClick={() => copy(r.id)}>
              {busy && going === r.id ? "Copying…" : "Copy"}
            </button>
          </div>
        ))}
      </div>
      {said && (
        <p role="alert" className={styles.warn}>
          <Figs text={said} />
        </p>
      )}
      <span className={styles.line}>Copies the page and tickets. You pick the date.</span>
    </section>
  );
}
