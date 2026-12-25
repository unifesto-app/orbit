"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Answer } from "../../../../home";
import type { Hero } from "../../../../money";
import { Figs } from "../figs";
import home from "../home.module.css";
import { requestPayout } from "./actions";
import styles from "./money.module.css";

const FAILED = "Couldn't request. Try again."; // home.ts's FAILED.request; copied so the client doesn't load the contract

// The hero (Money.dc.html): the amount, its line and Request payout, which opens the confirm in place. Done, the page
// reads again (the action revalidates) and the hero turns to Asked; settled (the API's reason: already asked, nothing
// ready) puts that reason under the hero; a failure keeps the confirm with the amber line.
export function Ask({ host, hero }: { host: string; hero: Hero }) {
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, start] = useTransition();
  const request = hero.ask;
  const line = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  // Focus stays on the hero: back on Request payout after Not now; on the hero's line once answered (the pill is gone).
  const closing = useRef<"pill" | "line" | null>(null);
  useEffect(() => {
    if (asking || !closing.current) return;
    (closing.current === "pill" ? pill : line).current?.focus();
    closing.current = null;
  }, [asking]);
  const close = (to: "pill" | "line") => {
    closing.current = to;
    setAsking(false);
  };

  const ask = () => {
    if (!request) return;
    setAnswer(null);
    start(async () => {
      let a: Answer;
      try {
        a = await requestPayout(host, request.amountPaise);
      } catch (e) {
        unstable_rethrow(e); // Next's redirect (signed out) and navigation errors pass through
        a = { state: "failed", line: FAILED };
      }
      setAnswer(a);
      if (a.state !== "failed") close("line");
    });
  };

  return (
    <>
      <div className={styles.hero}>
        <div className={styles.figure}>
          <span className={`num ${home.big}${hero.owe ? ` ${styles.oweAmount}` : ""}`}><Figs text={hero.amount} big /></span>
          <span ref={line} tabIndex={-1} className={styles.heroLine}>
            <Figs text={hero.line} />
          </span>
        </div>
        {request && !asking && (
          <button ref={pill} type="button" className={`${home.btn} ${home.glass} ${styles.huge}`} onClick={() => setAsking(true)}>
            Request payout
          </button>
        )}
      </div>
      {request && asking && (
        <div className={styles.confirm}>
          <span className={styles.confirmText}>
            <span className={styles.blockTitle}>
              <Figs text={request.title} show />
            </span>
            <span className={home.small}>
              <Figs text={request.from} show />
            </span>
            {answer?.state === "failed" && (
              <span role="alert" className={home.warn}>
                <Figs text={answer.line} show />
              </span>
            )}
          </span>
          <span className={home.btns}>
            <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={() => close("pill")}>
              Not now
            </button>
            <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={ask}>
              Request
            </button>
          </span>
        </div>
      )}
      {answer?.state === "settled" && (
        <p role="status" className={home.small}>
          <Figs text={answer.line} show />
        </p>
      )}
    </>
  );
}
