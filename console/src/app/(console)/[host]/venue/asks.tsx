"use client";

import type { VenueEventAsk } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { askLine } from "../../../../venue";
import { Figs } from "../figs";
import home from "../home.module.css";
import t from "../today.module.css";
import { answerAsk, type Said } from "./actions";
import { useArm } from "./arm";
import styles from "./venue.module.css";

const FAILED = "Couldn't do that. Try again.";
type Verb = "accept" | "decline" | "release";

// At your venue (VenueSetup.dc.html): events asking to be held here, Decline (two clicks) or Accept; and the ones held,
// Let go (two clicks). Neither no can be undone: the host asks again. A refusal is held here, not in its row, so one
// for an ask that has gone meanwhile is still read; the section stays while it shows. Once an answer lands, focus goes
// to the next ask's first button, else the heading, else the page's h1.
export function Asks({ host, asks }: { host: string; asks: VenueEventAsk[] }) {
  const id = useId();
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null);
  const [done, setDone] = useState<{ id: string; at: number } | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!done) return;
    const still = asks.findIndex((a) => a.id === done.id);
    const next = list.current?.children[still < 0 ? done.at : still + 1]?.querySelector("button");
    (next ?? head.current ?? document.querySelector<HTMLElement>("h1"))?.focus();
    setDone(null); // eslint-disable-line react-hooks/set-state-in-effect -- one focus move per answer
  }, [done, asks]);

  const answer = (a: VenueEventAsk, at: number) => (r: Said) => {
    if (r.ok) {
      setSaid(null);
      setDone({ id: a.id, at });
    } else setSaid({ id: a.id, text: r.message });
  };
  const lost = said && !asks.some((a) => a.id === said.id) ? said.text : null;
  if (!asks.length && !lost) return null;

  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 ref={head} id={id} tabIndex={-1} className={`${home.h2} ${styles.h2}`}>
        At your venue
      </h2>
      {lost && (
        <p role="alert" className={home.warn}>
          <Figs text={lost} />
        </p>
      )}
      <div ref={list} className={styles.lines}>
        {asks.map((a, i) => (
          <Ask key={a.id} host={host} a={a} said={said?.id === a.id ? said.text : null} onAnswer={answer(a, i)} onTry={() => setSaid(null)} />
        ))}
      </div>
    </section>
  );
}

function Ask({ host, a, said, onAnswer, onTry }: { host: string; a: VenueEventAsk; said: string | null; onAnswer: (r: Said) => void; onTry: () => void }) {
  const [busy, start] = useTransition();
  const arm = useArm();
  const { title, line } = askLine(a);
  const held = a.status === "held";
  const go = (verb: Verb) =>
    start(async () => {
      let r: Said;
      try {
        r = await answerAsk(host, a.id, verb);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false, message: FAILED };
      }
      onAnswer(r);
    });
  const no = () => {
    if (busy) return;
    onTry();
    if (arm.click()) go(held ? "release" : "decline");
  };

  return (
    <div className={styles.ask}>
      <span className={styles.askText}>
        <span className={styles.title}>{title}</span>
        <span className={home.small}>
          <Figs text={line} />
        </span>
        {a.note && <span className={home.small}>{a.note}</span>}
        {said && (
          <span role="alert" className={home.warn}>
            <Figs text={said} />
          </span>
        )}
      </span>
      <span className={home.btns}>
        <button type="button" className={`${home.btn} ${t.go}`} disabled={busy} onClick={no}>
          {held ? (arm.armed ? "Let go? Click again" : "Let go") : arm.armed ? "Decline? Click again" : "Decline"}
        </button>
        {!held && (
          <button type="button" className={`${home.btn} ${home.glass} ${t.go}`} disabled={busy} onClick={() => (arm.disarm(), onTry(), go("accept"))}>
            Accept
          </button>
        )}
      </span>
    </div>
  );
}
