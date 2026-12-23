"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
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
      if (a.state !== "failed") setAsking(false);
    });
  };

  return (
    <>
      <div className={styles.hero}>
        <div className={styles.figure}>
          <span className={`num ${home.big}`}>{hero.amount}</span>
          <span className={styles.heroLine}>
            <Figs text={hero.line} />
          </span>
        </div>
        {request && !asking && (
          <button type="button" className={`${home.btn} ${home.glass} ${styles.huge}`} onClick={() => setAsking(true)}>
            Request payout
          </button>
        )}
      </div>
      {request && asking && (
        <div className={styles.confirm}>
          <span className={styles.confirmText}>
            <span className={styles.blockTitle}>
              <Figs text={request.title} />
            </span>
            <span className={home.small}>
              <Figs text={request.from} />
            </span>
            {answer?.state === "failed" && (
              <span role="alert" className={home.warn}>
                <Figs text={answer.line} />
              </span>
            )}
          </span>
          <span className={home.btns}>
            <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={() => setAsking(false)}>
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
          <Figs text={answer.line} />
        </p>
      )}
    </>
  );
}
