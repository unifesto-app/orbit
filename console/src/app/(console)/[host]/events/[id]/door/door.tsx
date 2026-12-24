"use client";

import type { DoorGuest, DoorGuests } from "@orbit/contract";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import { admitBody, afterAdmit, afterFail, afterUndo, comingLine, countLine, lastIn, merged, type Mine, nameOf, stillToCome, undoBody } from "../../../../../../event";
import { count } from "../../../../../../home";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { type DoorSaid, findGuests, letIn, undoIn } from "../actions";
import styles from "../event.module.css";

type Found = { ok: true; data: DoorGuests } | { ok: false; status: number };

// Find and Search: the API's rows for what's typed, 250 ms after the last key, from 2 characters. The last rows stay
// while the next are asked for, and when a search gets no answer ("Couldn't search"). Focus stays in the box.
export function useFind(host: string, id: string, q: string, onAnswer?: (r: Found) => void) {
  const [got, setGot] = useState<{ q: string; rows: DoorGuest[] | null; failed: boolean } | null>(null);
  const text = q.trim();
  const done = useEffectEvent((asked: string, r: Found) => {
    setGot((was) => (r.ok ? { q: asked, rows: r.data.guests, failed: false } : { q: was?.q ?? asked, rows: was?.rows ?? null, failed: true }));
    onAnswer?.(r);
  });
  useEffect(() => {
    if (text.length < 2) return;
    let on = true;
    const timer = setTimeout(async () => {
      let r: Found;
      try {
        r = await findGuests(host, id, text);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false, status: 0 };
      }
      if (on) done(text, r);
    }, 250);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [host, id, text]);
  const on = text.length >= 2 && got;
  return { rows: on ? got.rows : null, q: on ? got.q : "", failed: !!on && got.failed };
}

export function SearchBox({ label, placeholder, value, onChange, wide }: { label: string; placeholder: string; value: string; onChange: (v: string) => void; wide?: boolean }) {
  return (
    <label className={`${t.search} ${wide ? styles.wide : ""}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input type="search" aria-label={label} placeholder={placeholder} value={value} maxLength={100} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

type Line = { name: string; text: string };

// The door (EventDoor.dc.html, PhoneDoor, PhoneDoorOffline): the count, Last in and Still to come with Find. Let in
// admits everyone still out on a ticket; Undo, on this visit's rows, goes back to the count before. A row settles in
// place from the API's answer (event.ts afterAdmit, afterFail); the read comes again when the window regains focus.
export function Door({ host, id, data, shut, now }: { host: string; id: string; data: DoorGuests; shut: string | null; now: number }) {
  const router = useRouter();
  useEffect(() => {
    const back = () => router.refresh();
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [router]);

  // A fresh read starts the list again, done in render.
  const key = JSON.stringify(data);
  const [seen, setSeen] = useState(key);
  const [d, setD] = useState(data);
  if (seen !== key) {
    setSeen(key);
    setD(data);
  }
  const [mine, setMine] = useState<Mine[]>([]);
  const [said, setSaid] = useState<Record<string, Line>>({}); // "c:<id>" a Let in's, "l:<id>" an Undo's
  const [noPill, setNoPill] = useState<ReadonlySet<string>>(new Set());
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [, start] = useTransition();
  const [q, setQ] = useState("");
  const find = useFind(host, id, q, (r) => {
    setOffline(!r.ok && r.status === 0);
    if (r.ok) setD((x) => merged(x, r.data));
  });

  // A pill that went with its write leaves focus nowhere: it goes to the row's line where the row is now, else to
  // Still to come's heading. A pill still there keeps it.
  const uid = useId();
  const focusTo = useRef<string[] | null>(null);
  useEffect(() => {
    if (pending || !focusTo.current) return;
    const ids = focusTo.current;
    focusTo.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const el = ids.map((x) => document.getElementById(x)).find(Boolean) ?? document.getElementById(`${uid}-stc`);
    el?.focus();
  });

  const write = (g: DoorGuest, action: "admit" | "undo", m?: Mine) => {
    if (pending) return;
    const mark = `${action === "admit" ? "c" : "l"}:${g.id}`;
    setPending(g.id);
    setSaid((s) => {
      const n = { ...s };
      delete n[`c:${g.id}`];
      delete n[`l:${g.id}`];
      return n;
    });
    start(async () => {
      let r: DoorSaid;
      try {
        const b = action === "admit" ? admitBody(g) : undoBody(g, m!);
        r = await (action === "admit" ? letIn : undoIn)(host, g.id, b.from, b.total);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false, status: 0, code: "offline", message: "" };
      }
      setPending(null);
      const lines = [`${uid}-l-${g.id}`, `${uid}-c-${g.id}`];
      focusTo.current = action === "admit" ? lines : lines.reverse();
      if (r.ok) {
        const fresh = r.guest;
        setOffline(false);
        setD((x) => (action === "admit" ? afterAdmit : afterUndo)(x, fresh));
        setMine((ms) => [...(action === "admit" ? [{ id: g.id, before: g.admitted }] : []), ...ms.filter((x) => x.id !== g.id)]);
        return;
      }
      const f = afterFail(r, action);
      setOffline(f.offline);
      if (f.guest) setD((x) => afterAdmit(x, f.guest!));
      setSaid((s) => ({ ...s, [mark]: { name: nameOf(g), text: f.line } }));
      if (!f.pill) setNoPill((s) => new Set(s).add(mark));
    });
  };

  const byId = new Map(d.guests.map((g) => [g.id, g]));
  const coming = find.rows ? find.rows.map((g) => byId.get(g.id) ?? g) : stillToCome(d.guests);
  const last = lastIn(d.guests, mine, now);
  const inC = new Set(coming.map((g) => g.id));
  const inL = new Set(last.map((r) => r.id));
  // A line for a row that's no longer shown (gone on a re-read, or moved by another door) is held above the list.
  const held = Object.entries(said).filter(([k]) => !(k.startsWith("c:") ? inC : inL).has(k.slice(2)));
  const empty = find.rows
    ? coming.length === 0 && `Nobody matches “${find.q}”.`
    : d.booked === 0 && d.guests.length === 0
      ? "Nobody has booked yet."
      : coming.length === 0 && d.in >= d.booked && "Everyone’s in.";

  return (
    <div className={styles.door}>
      <div className={styles.doorL}>
        <div aria-live="polite" aria-atomic="true" className={styles.countBox}>
          <span className={styles.huge}>
            <Figs text={count(d.in)} />
          </span>
          <span className={home.small}>
            <Figs text={countLine(d, offline)} />
          </span>
        </div>
        {shut && <p className={home.dim}>{shut}</p>}
        {last.length > 0 && (
          <section className={styles.lastIn} aria-labelledby={`${uid}-last`}>
            <h2 id={`${uid}-last`} className={home.h2}>
              Last in
            </h2>
            {last.map((r) => {
              const g = byId.get(r.id)!;
              const s = said[`l:${r.id}`];
              const busy = pending === r.id;
              return (
                <div key={r.id} className={styles.drow}>
                  <span className={styles.dtext}>
                    <span className={styles.dname}>
                      <Figs text={r.name} />
                    </span>
                    <span id={`${uid}-l-${r.id}`} tabIndex={-1} className={home.small}>
                      <Figs text={r.what} />
                    </span>
                    {s && (
                      <span role="alert" className={home.warn}>
                        <Figs text={s.text} />
                      </span>
                    )}
                  </span>
                  {r.undo && !shut && !noPill.has(`l:${r.id}`) && (
                    <button
                      type="button"
                      aria-label={`Undo ${nameOf(g)}`}
                      aria-disabled={!!pending}
                      className={`${home.btn} ${t.go} ${styles.pill}`}
                      onClick={() => write(g, "undo", r.undo!)}
                    >
                      {busy ? "Undoing…" : "Undo"}
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </div>

      <section className={styles.stc} aria-labelledby={`${uid}-stc`}>
        <h2 id={`${uid}-stc`} tabIndex={-1} className={home.h2}>
          Still to come
        </h2>
        <SearchBox label="Find someone" placeholder="Find by name or ticket code" value={q} onChange={setQ} wide />
        {find.failed && (
          <p role="alert" className={home.warn}>
            Couldn&apos;t search. Try again.
          </p>
        )}
        {held.map(([k, s]) => (
          <p key={k} role="alert" className={`${home.warn} ${styles.held}`}>
            <Figs text={`${s.name} · ${s.text}`} />
          </p>
        ))}
        {empty && <p className={home.dim}>{empty}</p>}
        <div className={styles.dlist}>
          {coming.map((g) => {
            const s = said[`c:${g.id}`];
            const busy = pending === g.id;
            const name = nameOf(g);
            return (
              <div key={g.id} className={styles.drow}>
                <span className={styles.dtext}>
                  <span className={styles.dname}>{name}</span>
                  <span id={`${uid}-c-${g.id}`} tabIndex={-1} className={home.small}>
                    <Figs text={comingLine(g, now)} />
                  </span>
                  {s && (
                    <span role="alert" className={home.warn}>
                      <Figs text={s.text} />
                    </span>
                  )}
                </span>
                {g.admitted < g.quantity && !shut && !noPill.has(`c:${g.id}`) && (
                  <button
                    type="button"
                    aria-label={busy ? `Letting in ${name}` : `Let in ${name}`}
                    aria-disabled={!!pending}
                    className={`${home.btn} ${home.glass} ${t.go} ${styles.pill}`}
                    onClick={() => write(g, "admit")}
                  >
                    {busy ? "Letting in…" : "Let in"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
