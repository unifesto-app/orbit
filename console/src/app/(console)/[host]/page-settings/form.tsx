"use client";

import { CLIP_WHY, hasClip, type HostPage } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState, useTransition } from "react";
import {
  canSave, changesOf, CITY_NAMES, clipOk, confirmRename, type Draft, draftOf, editable, EVENT_KINDS, nameLine, RENAME, SEEN, slugLine, viewable, WEBSITE, websiteOk,
} from "../../../../hostpage";
import ui from "../../../ui.module.css";
import { Figs } from "../figs";
import home from "../home.module.css";
import { saveHost } from "./actions";
import styles from "./page.module.css";

const FAILED = "Couldn't save. Try again.";
const SAVED = "Saved. The page shows it now.";
const CITY = "Pick a city from the list"; // the contract's CityName message

// The header (View page, Save changes), the rename confirm, and the fields (HostPage.dc.html). Save sends only what
// changed; a verified host's rename asks first. The pictures and the aside come from the page, rendered on the server.
// An archived or suspended host can't be edited (the API refuses): its fields and Save are off. Paused stays editable.
export function HostForm({ host, h, pictures, aside }: { host: string; h: HostPage; pictures: ReactNode; aside: ReactNode }) {
  const [d, setD] = useState<Draft>(() => draftOf(h));
  // A re-read host (a save, an upload, another Admin's edit) starts the draft again rather than reverting it. Done in
  // render, not by keying the form: a remount would drop the Saved line and its focus.
  const savedKey = JSON.stringify([draftOf(h), h.status]);
  const [seen, setSeen] = useState(savedKey);
  if (seen !== savedKey) {
    setSeen(savedKey);
    setD(draftOf(h));
  }
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<{ text: string; warn: boolean; link?: true } | null>(null);
  const [busy, start] = useTransition();
  const id = useId();
  const noteRef = useRef<HTMLParagraphElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLSpanElement>(null);
  // Set when a save answers: its button is gone (the confirm) or off (Save), so focus goes to what replaced it.
  const answered = useRef(false);

  useEffect(() => {
    if (confirming) askRef.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (!answered.current || !note) return;
    answered.current = false;
    (note.link ? slugRef : noteRef).current?.focus();
  }, [note]);

  const open = editable(h.status);
  const c = changesOf(h, d);
  const ok = open && canSave(c) && !busy;
  const venue = h.kind === "venue";
  // Any edit clears the last answer and closes the rename confirm (what it asked about has changed).
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setNote(null);
    setConfirming(false);
    setD((x) => ({ ...x, [k]: v }));
  };
  const field = (k: "name" | "website" | "clip") => (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value);

  const commit = () => {
    start(async () => {
      let r;
      try {
        r = await saveHost(host, c);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false as const, message: FAILED };
      }
      setConfirming(false);
      answered.current = true;
      if (r.ok) setNote({ text: SAVED, warn: false });
      else if (r.error === "linkTaken") setNote({ text: r.message, warn: true, link: true });
      else setNote({ text: r.message, warn: true });
    });
  };
  const save = () => {
    if (!ok) return;
    if (confirmRename(h, c)) setConfirming(true);
    else commit();
  };

  const slug = slugLine(h, d.slug);
  const webOk = websiteOk(d.website);
  const clipFine = clipOk(d.clip);
  const cityOk = d.city === h.city || CITY_NAMES.includes(d.city);
  const named = nameLine(h);

  return (
    <>
      <div className={styles.top}>
        <header className={styles.header}>
          <h1 className={ui.h1}>Host page</h1>
          <span className={home.btns}>
            {viewable(h) && (
              <a href={`https://heyorbit.in/h/${h.slug}`} target="_blank" rel="noopener noreferrer" className={`${home.glass} ${home.tall}`}>
                View page
                <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            )}
            <button ref={saveRef} type="button" aria-disabled={!ok} className={`${home.btn} ${home.glass} ${home.tall} ${styles.save}`} onClick={save}>
              Save changes
            </button>
          </span>
        </header>
        {confirming && (
          <div className={styles.confirm}>
            <span className={styles.confirmText}>
              <span ref={askRef} tabIndex={-1} className={styles.confirmTitle}>
                Change the name?
              </span>
              <span className={home.small}>{RENAME}</span>
            </span>
            <span className={home.btns}>
              <button
                type="button"
                className={`${home.btn} ${home.glass} ${home.tall}`}
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  saveRef.current?.focus();
                }}
              >
                Cancel
              </button>
              <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={commit}>
                Change it
              </button>
            </span>
          </div>
        )}
        {note && !note.link && (
          <p ref={noteRef} tabIndex={-1} role={note.warn ? "alert" : "status"} className={note.warn ? styles.warn : home.small}>
            <Figs text={note.text} />
          </p>
        )}
      </div>

      <div className={home.body}>
        <div className={home.main}>
          {pictures}

          <fieldset disabled={!open} className={styles.fieldset}>
            <section className={styles.about}>
              <h2 className={home.h2}>About</h2>
              <div className={styles.field}>
                <label htmlFor={`${id}-name`} className={styles.label}>
                  Name
                </label>
                <input id={`${id}-name`} className={styles.input} value={d.name} onChange={field("name")} maxLength={100} aria-describedby={named ? `${id}-named` : undefined} />
                {named && (
                  <span id={`${id}-named`} className={styles.line}>
                    <span aria-hidden="true" className={styles.amber} />
                    <span>{named}</span>
                  </span>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor={`${id}-slug`} className={styles.label}>
                  Link
                </label>
                <span className={styles.input}>
                  <span className={home.dim}>heyorbit.in/h/</span>
                  <input
                    ref={slugRef}
                    id={`${id}-slug`}
                    className={styles.bare}
                    value={d.slug}
                    onChange={(e) => set("slug", e.target.value.toLowerCase())}
                    maxLength={100}
                    autoCapitalize="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={slug.warn || !!note?.link}
                    aria-describedby={`${id}-slugline`}
                  />
                </span>
                <span id={`${id}-slugline`} role={note?.link ? "alert" : undefined} className={slug.warn || note?.link ? styles.warn : home.small}>
                  <Figs text={note?.link ? note.text : slug.text} />
                </span>
              </div>

              <div className={styles.field}>
                <label htmlFor={`${id}-about`} className={styles.label}>
                  What you do
                </label>
                <textarea id={`${id}-about`} rows={4} maxLength={2000} className={styles.area} value={d.about} onChange={(e) => set("about", e.target.value)} />
              </div>

              <div className={styles.field}>
                <span id={`${id}-kind`} className={styles.label}>
                  Kind
                </span>
                {venue ? (
                  <span>Venue</span>
                ) : (
                  <div role="group" aria-labelledby={`${id}-kind`} className={styles.pills}>
                    {EVENT_KINDS.map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={d.kind === k} className={styles.pill} onClick={() => set("kind", k)}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor={`${id}-city`} className={styles.label}>
                  City
                </label>
                <input
                  id={`${id}-city`}
                  list={`${id}-cities`}
                  className={styles.input}
                  value={d.city}
                  onChange={(e) => set("city", e.target.value)}
                  autoComplete="off"
                  aria-invalid={!cityOk}
                  aria-describedby={cityOk ? undefined : `${id}-cityline`}
                />
                <datalist id={`${id}-cities`}>
                  {CITY_NAMES.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
                {!cityOk && (
                  <span id={`${id}-cityline`} className={styles.warn}>
                    {CITY}
                  </span>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor={`${id}-web`} className={styles.label}>
                  Website
                </label>
                <input
                  id={`${id}-web`}
                  type="url"
                  inputMode="url"
                  className={styles.input}
                  value={d.website}
                  onChange={field("website")}
                  maxLength={200}
                  placeholder="https://"
                  aria-invalid={!webOk}
                  aria-describedby={webOk ? undefined : `${id}-webline`}
                />
                {!webOk && (
                  <span id={`${id}-webline`} className={styles.warn}>
                    {WEBSITE}
                  </span>
                )}
              </div>

              {hasClip(d.kind) && (
                <div className={styles.field}>
                  <label htmlFor={`${id}-clip`} className={styles.label}>
                    Clip
                  </label>
                  <input
                    id={`${id}-clip`}
                    type="url"
                    inputMode="url"
                    className={styles.input}
                    value={d.clip}
                    onChange={field("clip")}
                    maxLength={500}
                    placeholder="Spotify, YouTube or Instagram link"
                    aria-invalid={!clipFine}
                    aria-describedby={clipFine ? undefined : `${id}-clipline`}
                  />
                  {!clipFine && (
                    <span id={`${id}-clipline`} className={styles.warn}>
                      {CLIP_WHY}
                    </span>
                  )}
                </div>
              )}
            </section>

            <section className={styles.seen}>
              <h2 id={`${id}-seen`} className={home.h2}>
                Who can find it
              </h2>
              <div role="group" aria-labelledby={`${id}-seen`} className={styles.pills}>
                {(["public", "private"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={d.visibility === v} className={styles.pill} onClick={() => set("visibility", v)}>
                    {SEEN[v].label}
                  </button>
                ))}
              </div>
              <span className={home.small}>{SEEN[d.visibility].line}</span>
            </section>
          </fieldset>
        </div>

        {aside}
      </div>
    </>
  );
}
