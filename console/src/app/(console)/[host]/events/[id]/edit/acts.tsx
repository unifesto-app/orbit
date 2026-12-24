"use client";

import { type HostCard, MAX_EVENT_ACTS, type TeamAct } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { actName, actsBody, pickable } from "../../../../../../edit";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { findHosts, setActs } from "../../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

// With (EditEvent.dc.html; Event Partner's acts.ts): the acts in order, each with Remove; then Find a host on Orbit, its
// results with Add. Each add or remove sends the whole list (PUT), `shown` the list as loaded. `locked`: started
// (a draft too, as the API locks them), cancelled or ended: the rows alone. One write at a time.
export function Acts({ host, id, ownHostId, acts, locked }: { host: string; id: string; ownHostId: string; acts: TeamAct[] | null; locked: boolean }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; hosts: HostCard[] | null } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { busy, run } = useWrite();
  const head = useRef<HTMLHeadingElement>(null);
  const added = useRef<string | null>(null); // the act just added: its row takes focus when it mounts
  const hid = useId();
  const fid = useId();

  // The one read that follows typing: 2 letters at least, after a 300 ms pause.
  const text = q.trim();
  useEffect(() => {
    if (text.length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      let hosts: HostCard[] | null = null;
      try {
        const r = await findHosts(text);
        hosts = r.ok ? r.hosts : null;
      } catch (x) {
        unstable_rethrow(x);
      }
      if (live) setFound({ q: text, hosts });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);

  const list = acts ?? [];
  const full = list.length >= MAX_EVENT_ACTS;
  const results = found && found.q === text && text.length >= 2 ? found.hosts : undefined;
  const send = (next: { hostId: string }[], after: () => void) => {
    if (busy || !acts) return false;
    setSaid(null);
    return run(async () => {
      const r = await tryIt(() => setActs(host, id, actsBody(acts, next)));
      if (r.ok) after();
      else {
        added.current = null;
        setSaid(r.message);
      }
    });
  };
  // The new row takes focus when it mounts with the re-read list; marked before the write, cleared if refused.
  const add = (h: HostCard) => {
    if (busy || !acts) return;
    const was = added.current;
    added.current = h.id.toLowerCase();
    if (!send([...list, { hostId: h.id }], () => {})) added.current = was;
  };
  const remove = (i: number) => send(list.filter((_, k) => k !== i), () => head.current?.focus({ preventScroll: true }));
  const mount = (hostId: string) => (el: HTMLSpanElement | null) => {
    if (el && added.current === hostId.toLowerCase()) {
      added.current = null;
      el.focus({ preventScroll: true });
    }
  };

  return (
    <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
      <h2 id={hid} ref={head} tabIndex={-1} className={`${home.h2} ${styles.focus}`}>
        With <span className={styles.opt}>optional</span>
      </h2>
      {!acts && (
        <p role="alert" className={styles.line}>
          This didn&apos;t load. Reload to try again.
        </p>
      )}
      {list.length > 0 && (
        <div className={styles.list}>
          {list.map((a, i) => (
            <div key={a.hostId} className={styles.row}>
              <span className={styles.rowText}>
                <span ref={mount(a.hostId)} tabIndex={-1} className={styles.rowTitle}>
                  {actName(a)}
                </span>
                {!a.shown && <span className={home.small}>Not public now</span>}
              </span>
              {!locked && (
                <button type="button" aria-label={`Remove ${actName(a)}`} aria-disabled={busy} className={`${home.btn} ${t.go} ${styles.off}`} onClick={() => remove(i)}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {said && (
        <p role="alert" className={styles.warn}>
          <Figs text={said} />
        </p>
      )}
      {!locked && acts && !full && (
        <>
          <div className={ev.field}>
            <label htmlFor={fid} className={ev.label}>
              Find a host on Orbit
            </label>
            <input id={fid} type="search" className={ev.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="A performer, a band, another host" maxLength={100} autoComplete="off" />
          </div>
          {results === null && (
            <p role="alert" className={styles.warn}>
              Couldn&apos;t search. Try again.
            </p>
          )}
          {results && (
            <div className={styles.list} aria-live="polite">
              {pickable(results, list, ownHostId).length === 0 ? (
                <p className={styles.line}>Nobody new by that name.</p>
              ) : (
                pickable(results, list, ownHostId).map((h) => (
                  <div key={h.id} className={styles.row}>
                    <span className={styles.rowText}>
                      <span className={styles.rowTitle}>{h.name}</span>
                      {h.city && <span className={home.small}>{h.city}</span>}
                    </span>
                    <button type="button" aria-label={`Add ${h.name}`} aria-disabled={busy} className={`${home.btn} ${home.glass} ${t.go} ${styles.off}`} onClick={() => add(h)}>
                      Add
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
      {!locked && full && (
        <p className={styles.line}>
          <Figs text={`That’s ${MAX_EVENT_ACTS}, the most an event can have.`} />
        </p>
      )}
      {!locked && <span className={styles.line}>They show on the event page.</span>}
    </section>
  );
}
