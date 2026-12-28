"use client";

import type { DoorGuest, DoorGuests } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import {
  admitBody, afterAdmit, afterFail, afterUndo, capped, comingLine, countLine, lastIn, merged, type Mine, nameOf, pruneMine, stillToCome, undoBody,
} from "../../../../../../event";
import { count } from "../../../../../../home";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { type DoorSaid, findGuests, letIn, readGuests, undoIn } from "../actions";
import styles from "../event.module.css";

type Found = { ok: true; data: DoorGuests } | { ok: false; status: number };

// Find and Search: the API's rows for what's typed, 250 ms after the last key, from 2 characters. The last rows stay
// while the next are asked for, and when a search gets no answer ("Couldn't search"). Focus stays in the box.
export function useFind(host: string, id: string, q: string, onAnswer?: (r: Found) => void) {
  const [got, setGot] = useState<{ q: string; rows: DoorGuest[] | null; failed: boolean } | null>(null);
  const text = q.trim();
  // Under 2 characters the results go, so they never come back stale with the next search.
  if (text.length < 2 && got) setGot(null);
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
type Read = { ok: true; data: DoorGuests } | { ok: false; status: number };

// The door (EventDoor.dc.html, PhoneDoor, PhoneDoorOffline): the count, Still to come with Find, Last in. Let in admits
// everyone still out on a ticket; Undo, on this visit's rows, goes back to the count before. A row settles in place
// from the API's answer (event.ts afterAdmit, afterFail). The list is read again, in place, when the page comes back
// into view and after an answer that shows it was stale; a read that fails keeps everything and says No connection.
export function Door({ host, id, data, shut, now }: { host: string; id: string; data: DoorGuests; shut: string | null; now: number }) {
  const [d, setD] = useState(data);
  const [mine, setMine] = useState<Mine[]>([]);
  const [said, setSaid] = useState<Record<string, Line>>({}); // "c:<id>" a Let in's, "l:<id>" an Undo's
  const [noPill, setNoPill] = useState<ReadonlySet<string>>(new Set());
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState<{ id: string; n: number } | null>(null);
  const [late, setLate] = useState(0); // the write that has waited 10 seconds
  const seq = useRef(0);
  const unanswered = useRef(new Set<string>()); // Let ins sent that got no answer: the next is a retry
  const [, start] = useTransition();
  const [q, setQ] = useState("");
  const find = useFind(host, id, q, (r) => {
    setOffline(!r.ok && r.status === 0);
    if (r.ok) setD((x) => merged(x, r.data));
  });

  // A fresh read: the list and counts as the API has them; this visit's Undos, lines and dropped pills only for rows
  // still there.
  const reread = async () => {
    let r: Read;
    try {
      r = await readGuests(host, id);
    } catch (x) {
      unstable_rethrow(x);
      r = { ok: false, status: 0 };
    }
    if (!r.ok) return setOffline(true);
    const fresh = r.data;
    const ids = new Set(fresh.guests.map((g) => g.id));
    setD(fresh);
    setOffline(false);
    setMine((ms) => pruneMine(ms, fresh.guests));
    setSaid((s) => Object.fromEntries(Object.entries(s).filter(([k]) => ids.has(k.slice(2)))));
    setNoPill((s) => new Set([...s].filter((k) => ids.has(k.slice(2)))));
  };
  const back = useEffectEvent(() => void reread());
  useEffect(() => {
    const onFocus = () => back();
    const onShow = () => document.visibilityState === "visible" && back();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);

  // A write with no answer after 10 seconds: the head says No connection until it comes.
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setLate(pending.n), 10_000);
    return () => clearTimeout(t);
  }, [pending]);
  const noLine = offline || (!!pending && late === pending.n);

  // A pill that went with its write leaves focus nowhere: it goes to the row's line where the row is now, else to
  // Still to come's heading, without scrolling. A pill still there keeps it.
  const uid = useId();
  const focusTo = useRef<string[] | null>(null);
  useEffect(() => {
    if (pending || !focusTo.current) return;
    const ids = focusTo.current;
    focusTo.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const el = ids.map((x) => document.getElementById(x)).find(Boolean) ?? document.getElementById(`${uid}-stc`);
    el?.focus({ preventScroll: true });
  });

  const write = (g: DoorGuest, action: "admit" | "undo", m?: Mine) => {
    if (pending) return;
    const mark = `${action === "admit" ? "c" : "l"}:${g.id}`;
    setPending({ id: g.id, n: ++seq.current });
    setSaid((s) => {
      const n = { ...s };
      delete n[`c:${g.id}`];
      delete n[`l:${g.id}`];
      return n;
    });
    start(async () => {
      let r: DoorSaid;
      const retry = unanswered.current.has(g.id);
      try {
        if (action === "admit") {
          const b = admitBody(g);
          r = await letIn(host, g.id, b.from, b.total, retry);
        } else {
          const b = undoBody(g, m!);
          r = await undoIn(host, g.id, b.from, b.total);
        }
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false, status: 0, code: "offline", message: "" };
      }
      setPending(null);
      if (action === "admit") {
        if (!r.ok && (r.status === 0 || r.status >= 500)) unanswered.current.add(g.id);
        else unanswered.current.delete(g.id);
      }
      const lines = [`${uid}-l-${g.id}`, `${uid}-c-${g.id}`];
      focusTo.current = action === "admit" ? lines : lines.reverse();
      if (r.ok) {
        const fresh = r.guest;
        setOffline(false);
        setD((x) => (action === "admit" ? afterAdmit : afterUndo)(x, fresh));
        setMine((ms) => [...(action === "admit" ? [{ id: g.id, before: g.admitted }] : []), ...ms.filter((x) => x.id !== g.id)]);
        return;
      }
      const f = afterFail(r, action, now);
      setOffline(f.offline);
      if (f.guest) setD((x) => afterAdmit(x, f.guest!));
      setSaid((s) => ({ ...s, [mark]: { name: nameOf(g), text: f.line } }));
      if (!f.pill) setNoPill((s) => new Set(s).add(mark));
      // Another door moved this ticket: the rest of the list and the count may be stale too.
      if (f.guest) void reread();
    });
  };

  const byId = new Map(d.guests.map((g) => [g.id, g]));
  const coming = find.rows ? find.rows.map((g) => byId.get(g.id) ?? g) : stillToCome(d.guests);
  const last = lastIn(d.guests, mine, now);
  const inC = new Set(coming.map((g) => g.id));
  const inL = new Set(last.map((r) => r.id));
  // A line for a row that's no longer shown (moved by another door, or past the list) is held above the list.
  const held = Object.entries(said).filter(([k]) => !(k.startsWith("c:") ? inC : inL).has(k.slice(2)));
  const empty = find.rows
    ? coming.length === 0 && `Nobody matches “${find.q}”.`
    : d.booked === 0 && d.guests.length === 0
      ? "Nobody has booked yet."
      : coming.length === 0 && (d.in >= d.booked ? "Everyone’s in." : "Everyone listed is in.");

  return (
    <div className={styles.door}>
      <div className={styles.doorCount}>
        <div aria-live="polite" aria-atomic="true" className={styles.countBox}>
          <span className={styles.huge}>
            <Figs text={count(d.in)} />
          </span>
          <span className={home.small}>
            <Figs text={countLine(d, noLine)} />
          </span>
        </div>
        {/* 18+ and 21+ (APP17): this door is where it's checked */}
        {data.minAge && (
          <p className={home.warn}>
            <Figs text={`${data.minAge}+ · check everyone’s ID`} />
          </p>
        )}
        {shut && <p className={home.dim}>{shut}</p>}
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
            const busy = pending?.id === g.id;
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
        {!find.rows && capped(d.guests) && <p className={home.small}>First 500 bookings by name. Search finds anyone else.</p>}
      </section>

      {last.length > 0 && (
        <section className={styles.lastIn} aria-labelledby={`${uid}-last`}>
          <h2 id={`${uid}-last`} className={home.h2}>
            Last in
          </h2>
          {last.map((r) => {
            const g = byId.get(r.id)!;
            const s = said[`l:${r.id}`];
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
                    {pending?.id === r.id ? "Undoing…" : "Undo"}
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
