"use client";

import { opensWord, plural, type StationRow, type Week } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { closesWord, kindBody, type KindDraft, kindDraft, kindLine, slotsLine } from "../../../../venue";
import { Choices } from "../counter";
import { Figs } from "../figs";
import home from "../home.module.css";
import t from "../today.module.css";
import { addKind, archiveKind, saveKind, type Said } from "./actions";
import { useArm } from "./arm";
import styles from "./venue.module.css";

const FAILED = "Couldn't save. Try again.";
const TILES = [
  ["gaming", "Gaming"],
  ["sports", "Sports"],
] as const;

async function tryIt(act: () => Promise<Said>): Promise<Said> {
  try {
    return await act();
  } catch (x) {
    unstable_rethrow(x);
    return { ok: false, message: FAILED };
  }
}

// What you rent out (VenueSetup.dc.html): a row a kind with Edit, one open at a time; archived kinds with Restore; Add a
// kind, the same form blank with Kind and One is called.
export function Kinds({ host, stations, week }: { host: string; stations: StationRow[]; week: Week }) {
  const [open, setOpen] = useState<string | null>(null); // a kind's id, or "new"
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null);
  const [busy, start] = useTransition();
  // The button that opened a form is gone while it's open (and Edit becomes Restore on Archive): the key to focus is kept
  // and taken by whichever button mounts with it.
  const refocus = useRef<string | null>(null);
  const mount = (key: string) => (el: HTMLButtonElement | null) => {
    if (el && refocus.current === key) {
      refocus.current = null;
      el.focus();
    }
  };
  const id = useId();
  const live = stations.filter((s) => !s.archived);
  const gone = stations.filter((s) => s.archived);
  const close = (which: string) => {
    refocus.current = which;
    setOpen(null);
  };
  const restore = (s: StationRow) =>
    start(async () => {
      const r = await tryIt(() => archiveKind(host, s.id, false));
      setSaid(r.ok ? null : { id: s.id, text: r.message });
      if (r.ok) refocus.current = s.id;
    });

  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={`${home.headRow} ${home.listHead}`}>
        <h2 id={id} className={home.h2}>
          What you rent out
        </h2>
        <span className={home.small}>New prices are for new bookings</span>
      </div>
      {live.map((s) => (
        <div key={s.id} className={styles.kind}>
          <div className={styles.kindRow}>
            <span className={styles.text}>
              <span className={styles.title}>{s.name}</span>
              <span className={home.small}>
                <Figs text={kindLine(s)} />
              </span>
            </span>
            {open !== s.id && (
              <button
                ref={mount(s.id)}
                type="button"
                className={`${home.btn} ${t.go}`}
                onClick={() => setOpen(s.id)}
              >
                Edit
              </button>
            )}
          </div>
          {open === s.id && <KindForm host={host} was={s} week={week} onClose={() => close(s.id)} />}
        </div>
      ))}
      {gone.map((s) => (
        <div key={s.id} className={styles.kind}>
          <div className={styles.kindRow}>
            <span className={styles.text}>
              <span className={styles.title}>{s.name} · archived</span>
              {said?.id === s.id && (
                <span role="alert" className={home.warn}>
                  {said.text}
                </span>
              )}
            </span>
            <button ref={mount(s.id)} type="button" aria-label={`Restore ${s.name}`} className={`${home.btn} ${t.go}`} disabled={busy} onClick={() => restore(s)}>
              Restore
            </button>
          </div>
        </div>
      ))}
      {open === "new" ? (
        <div className={styles.kind}>
          <KindForm host={host} week={week} onClose={() => close("new")} />
        </div>
      ) : (
        <button
          ref={mount("new")}
          type="button"
          className={`${home.btn} ${home.glass} ${t.go} ${styles.add}`}
          onClick={() => setOpen("new")}
        >
          Add a kind
        </button>
      )}
    </section>
  );
}

// The edit form (or Add's, `was` undefined). Save is off until something changed and it reads right; the line says why.
// A re-read kind starts the draft again, done in render as WEB22's form.
function KindForm({ host, was, week, onClose }: { host: string; was?: StationRow; week: Week; onClose: () => void }) {
  const blank = kindDraft(was, week);
  const key = JSON.stringify(blank);
  const [seen, setSeen] = useState(key);
  const [d, setD] = useState<KindDraft>(blank);
  if (seen !== key) {
    setSeen(key);
    setD(blank);
  }
  const [said, setSaid] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, start] = useTransition();
  const arm = useArm();
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);

  const set = <K extends keyof KindDraft>(k: K, v: KindDraft[K]) => {
    setSaid(null);
    setD((x) => ({ ...x, [k]: v }));
  };
  const made = kindBody(d, week, was);
  const changed = JSON.stringify(d) !== key;
  const ok = changed && "body" in made && (!was || Object.keys(made.body).length > 0) && !busy;
  // Save is off: the first check's line, once something's typed or Save was tried.
  const why = (changed || tried) && "why" in made ? made.why : null;
  const gaming = (was?.tile ?? d.tile) === "gaming";
  const unit = (was?.unit ?? d.unit).trim();

  const go = (act: () => Promise<Said>) =>
    start(async () => {
      const r = await tryIt(act);
      if (r.ok) onClose();
      else setSaid(r.message);
    });
  const save = () => {
    if (!ok || !("body" in made)) return setTried(true);
    go(() => (was ? saveKind(host, was.id, made.body) : addKind(host, made.body)));
  };
  const archive = () => {
    if (!was || busy) return;
    setSaid(null);
    if (arm.click()) go(() => archiveKind(host, was.id, true));
  };

  const text = (k: "name" | "unit" | "price" | "off" | "coop" | "games", label: string, o: { max?: number; money?: true; placeholder?: string } = {}) => (
    <div className={styles.field}>
      <label htmlFor={`${id}-${k}`} className={styles.label}>
        {label}
      </label>
      <input
        ref={k === "name" ? nameRef : undefined}
        id={`${id}-${k}`}
        className={styles.input}
        value={d[k]}
        onChange={(e) => set(k, e.target.value)}
        maxLength={o.max}
        inputMode={o.money ? "decimal" : undefined}
        placeholder={o.placeholder}
        autoComplete="off"
      />
    </div>
  );
  const hour = (k: "from" | "to", label: string, hours: number[]) => (
    <div className={styles.field}>
      <label htmlFor={`${id}-${k}`} className={styles.label}>
        {label}
      </label>
      <select id={`${id}-${k}`} className={styles.input} value={d[k]} onChange={(e) => set(k, Number(e.target.value))}>
        {hours.map((h) => (
          <option key={h} value={h}>
            {h === 24 ? closesWord(24) : opensWord(h)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className={styles.form}>
      {!was && <Choices label="Kind" value={d.tile} options={TILES} onPick={(v) => set("tile", v as KindDraft["tile"])} />}
      <div className={styles.grid}>
        {text("name", "Name", { max: 60 })}
        {!was && text("unit", "One is called", { max: 30, placeholder: gaming ? "PC" : "pitch" })}
        <div className={styles.field}>
          <label htmlFor={`${id}-count`} className={styles.label}>
            {unit ? `How many ${plural(unit)}` : "How many"}
          </label>
          <input id={`${id}-count`} type="number" min={1} max={200} className={styles.input} value={d.count} onChange={(e) => set("count", e.target.value)} />
        </div>
        {text("price", "Price an hour, ₹", { money: true })}
        {text("off", "Off-peak price, ₹", { money: true, placeholder: "Same price all day" })}
        {hour("from", "Off-peak from", Array.from({ length: 24 }, (_, h) => h))}
        {hour("to", "Off-peak until", Array.from({ length: 24 }, (_, h) => h + 1))}
        {gaming && text("coop", "Co-op price, ₹", { money: true, placeholder: "Optional" })}
        {gaming && text("games", "Games", { max: 300 })}
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={d.weekdays} onChange={(e) => set("weekdays", e.target.checked)} />
        Off-peak on weekdays only
      </label>
      <span className={home.dim}>
        <Figs text={slotsLine(gaming, unit, Number(d.count) || 1)} />
      </span>
      {why && (
        <p id={`${id}-why`} className={home.warn}>
          <Figs text={why} show />
        </p>
      )}
      {said && (
        <p role="alert" className={home.warn}>
          <Figs text={said} />
        </p>
      )}
      <div className={styles.btns}>
        <button type="button" aria-disabled={!ok} aria-describedby={why ? `${id}-why` : undefined} className={`${home.btn} ${home.glass} ${t.go} ${styles.save}`} onClick={save}>
          Save
        </button>
        <button type="button" className={`${home.btn} ${t.go}`} onClick={onClose}>
          Not now
        </button>
        {was && (
          <button type="button" className={`${home.btn} ${t.go} ${styles.archive}`} disabled={busy} onClick={archive}>
            {arm.armed ? "Archive? Click again" : "Archive"}
          </button>
        )}
      </div>
    </div>
  );
}
