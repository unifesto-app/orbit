"use client";

import { type EventDetails, type EventLanguage, FEST_TYPES, LANGUAGES, languagesLine, NO_WORDS, type StaffEvent, toggleLanguage } from "@orbit/contract";
import { type ReactNode, useActionState, useEffect, useLayoutEffect, useRef, useState } from "react";
import { boxOf, DETAIL_LABELS as LABELS, isLong, keysOf } from "@orbit/contract";
import { sendKeeping, useCleared } from "../../live-search";
import { Pairs, ui } from "../../ui";
import { type Done, setEventDetails } from "../actions";
import styles from "../act.module.css";

// An event's kind details (kind details plan): what its category's page shows, the meetup's inRoom switch, the age
// and the languages.
// Shown as the category reads them.
export function KindDetails({ event: e }: { event: StaffEvent["event"] }) {
  const keys = keysOf(e.category);
  const meetup = e.category === "meetups";
  const shown = (k: keyof EventDetails) => <span key={k} style={{ whiteSpace: "pre-line" }}>{boxOf(k, e.details) || null}</span>;
  return (
    <Pairs
      pairs={[
        ...keys.map((k): [string, ReactNode, boolean] => [LABELS[k], e.details[k] === undefined ? null : shown(k), isLong(k)]),
        ...(meetup ? [["Guests meet in the app", e.inRoom ? "Yes" : "No"] as [string, string]] : []),
        ["Age", e.minAge ? `${e.minAge}+` : "Any"],
        ["Language", languagesLine(e.languages) || (e.category === "comedy" && e.details.language) || null],
      ]}
    />
  );
}

// Edit saves the category's boxes whole. A select is keyed by what's saved: React never updates a select's default, so the
// form's reset after a save would put the old choice back, and the next save would send it. Staff may flip inRoom after
// the start, which hosts can't.
export function EditKindDetails({ event: e }: { event: StaffEvent["event"] }) {
  const [state, submit, pending] = useActionState<Done, FormData>(setEventDetails, {});
  const form = useCleared(state, (s) => s.ok);
  const keys = keysOf(e.category);
  const meetup = e.category === "meetups";
  return (
    <details>
      <summary className={ui.btn}>Edit</summary>
      <form ref={form} action={submit} onSubmit={sendKeeping(submit)} className={styles.form}>
        <input type="hidden" name="id" value={e.id} />
        <input type="hidden" name="category" value={e.category ?? ""} />
        {keys.map((k) => (
          <label key={k} className={styles.label}>
            {LABELS[k]}
            {k === "festType" ? (
              <select key={e.details.festType} name={k} defaultValue={e.details.festType ?? ""} className={ui.input}>
                <option value="">None</option>
                {FEST_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            ) : k === "teamMin" || k === "teamMax" ? (
              <input name={k} type="number" min={1} max={10} defaultValue={boxOf(k, e.details)} className={ui.input} />
            ) : isLong(k) ? (
              <textarea name={k} defaultValue={boxOf(k, e.details)} className={styles.reason} />
            ) : (
              <input name={k} defaultValue={boxOf(k, e.details)} maxLength={120} className={ui.input} />
            )}
          </label>
        ))}
        {meetup && (
          <label className={styles.label}>
            <span>
              <input type="checkbox" name="inRoom" defaultChecked={e.inRoom} /> Let checked-in guests meet in the app
            </span>
          </label>
        )}
        <label className={styles.label}>
          Age
          <select key={e.minAge} name="minAge" defaultValue={e.minAge ?? ""} className={ui.input}>
            <option value="">Any</option>
            <option value="18">18+</option>
            <option value="21">21+</option>
          </select>
        </label>
        <Languages held={e.languages ?? []} />
        <button className={`${ui.btn} ${ui.primary}`} disabled={pending}>
          Save
        </button>
        {state.error && (
          <p role="alert" className={styles.alert}>
            {state.error}
          </p>
        )}
      </form>
    </details>
  );
}

// Any of the four, or No words alone. The ticks are state, so the form's reset (after a save) puts them back to
// the event's own, as staff/pages-field.tsx.
function Languages({ held }: { held: readonly EventLanguage[] }) {
  const [on, setOn] = useState(held);
  const box = useRef<HTMLDivElement>(null);
  // Read at the reset itself: sent before hydration, React resets the form before the effects of the render that brought
  // the saved ones. A new list each time, or a reset with nothing changed would leave the boxes as the browser put them.
  const now = useRef(held);
  useLayoutEffect(() => {
    now.current = held;
  });
  useEffect(() => {
    const form = box.current?.closest("form");
    const reset = () => queueMicrotask(() => setOn([...now.current]));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  return (
    <div ref={box} role="group" aria-labelledby="languages" className={styles.label}>
      <span id="languages">Language</span>
      <input type="hidden" name="languagesWas" value={held.join()} />
      {[...LANGUAGES, NO_WORDS].map((l) => (
        <label key={l.slug}>
          <input type="checkbox" name="languages" value={l.slug} checked={on.includes(l.slug)} onChange={() => setOn(toggleLanguage(on, l.slug))} /> {l.label}
        </label>
      ))}
    </div>
  );
}
