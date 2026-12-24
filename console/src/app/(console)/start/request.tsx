"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Card } from "../../../start";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { withdrawRequest } from "./actions";
import styles from "./start.module.css";

const FAILED = "Couldn't withdraw. Try again.";
export type Shown = Card & { name: string; line: string; note: { text: string; at: string } | null };

// The request and Withdraw, or Host on Orbit when there's none (NoHost.dc.html). One component, so once a withdraw has
// read the page again focus can land on Host on Orbit, which replaces the card. Withdraw takes two clicks inside 3
// seconds; a second within 400 ms of the first is the same click.
export function Request({ card }: { card: Shown | null }) {
  const [arming, setArming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const armedAt = useRef(0);
  const withdrew = useRef(false);
  const startRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!arming) return;
    const t = setTimeout(() => setArming(false), 3000);
    return () => clearTimeout(t);
  }, [arming]);
  // Set as the withdraw goes (the page's re-read may land before the action's answer), so focus follows the card out.
  useEffect(() => {
    if (!card && withdrew.current) {
      withdrew.current = false;
      startRef.current?.focus();
    }
  }, [card]);

  const withdraw = () => {
    if (busy) return;
    if (!arming) {
      armedAt.current = Date.now();
      setError(null);
      return setArming(true);
    }
    if (Date.now() - armedAt.current < 400) return;
    setArming(false);
    withdrew.current = true;
    start(async () => {
      let r;
      try {
        r = await withdrawRequest();
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false as const, message: FAILED };
      }
      if (r.ok) return;
      withdrew.current = false;
      setError(r.message);
    });
  };

  if (!card)
    return (
      <section className={styles.section}>
        <h2 ref={startRef} tabIndex={-1} className={home.h2}>
          Host on Orbit
        </h2>
        <span className={home.dim}>Orbit checks it, usually within a day.</span>
        <Link href="/start/request" className={`${home.glass} ${home.tall} ${styles.pillTop}`}>
          Start a request
        </Link>
      </section>
    );

  // See request is a quiet pill beside Withdraw, as the board; Edit request and Start a new request are glass.
  const openLink = (
    <Link href={card.open.href} className={`${card.dot === "ring" ? home.btn : home.glass} ${home.tall}`}>
      {card.open.label}
    </Link>
  );
  return (
    <section className={styles.section}>
      <h2 className={home.h2}>{card.title}</h2>
      <div className={styles.head}>
        <div className={styles.nameRow}>
          <span className={styles.name}>{card.name}</span>
          <span className={styles.state}>
            <span aria-hidden="true" className={styles.dot} data-dot={card.dot} />
            {card.word}
          </span>
        </div>
        <span className={home.dim}>
          <Figs text={card.line} />
        </span>
      </div>
      {card.note && (
        <div role="status" className={styles.nudge}>
          <span aria-hidden="true" className={styles.dot} data-dot={card.dot} data-big />
          <div className={styles.noteText}>
            <p className={styles.note}>{card.note.text}</p>
            <p className={home.dim}>
              <Figs text={card.note.at} />
            </p>
          </div>
          {card.withdraw && openLink}
        </div>
      )}
      <div className={styles.pills}>
        {!(card.note && card.withdraw) && openLink}
        {card.withdraw && (
          <button type="button" className={`${home.btn} ${home.tall}`} aria-disabled={busy || undefined} onClick={withdraw}>
            {busy ? "Withdrawing…" : arming ? "Withdraw? Click again" : "Withdraw"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className={styles.warn}>
          {error}
        </p>
      )}
    </section>
  );
}
