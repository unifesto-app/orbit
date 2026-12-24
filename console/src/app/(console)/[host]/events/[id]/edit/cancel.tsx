"use client";

import { type EventStats, type FeePlan, type HostEventMoney, indiaDay, type TeamEvent } from "@orbit/contract";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { type Before, cancelledEarnings, cancelledLine, cancelRows, type Line, reasonOk } from "../../../../../../edit";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { cancelEvent } from "../../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

const TOLD = "Every ticket holder is told, with your reason. This can’t be undone.";

// Cancel event (EditEvent.dc.html at cancel, EditCancelFee, EditCancelledFee): a reason, then a confirm with the statement
// from the stats read before it (buyers, then the host's earnings, B50), then the cancelled state. Its money line shows
// only in the visit that cancelled (after it, the stats read 0); the earnings after it come from the Money read. One write
// at a time: Keep does nothing while it goes. The cancel sends the amounts the confirm showed (API27): 409 changed brings
// the stats as they are now, the confirm redraws with them and the API's line, and the host confirms again. A refusal is
// held by EditForm (`said`), so one that ends the Cancel section (ended, notNow) still shows.
export function Cancel({
  host, e, stats, plan, money, now, onDone, said, setSaid,
}: {
  host: string; e: TeamEvent; stats: EventStats | null; plan: FeePlan | null; money: HostEventMoney | undefined; now: number; onDone: (b: Before) => void;
  said: string | null; setSaid: (s: string | null) => void;
}) {
  const [step, setStep] = useState<"start" | "confirm">("start");
  const [reason, setReason] = useState("");
  const [before, setBefore] = useState<Before | null>(null);
  const [fresh, setFresh] = useState<EventStats | null>(null); // the stats a 409 changed brought: shown and sent from then on
  const { busy, run } = useWrite();
  const hid = useId();
  const fid = useId();
  const ask = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  const saidRef = useRef<HTMLParagraphElement>(null);
  const [changed, setChanged] = useState(0); // a 409 changed: focus goes to the API's line
  useEffect(() => {
    if (changed) saidRef.current?.focus();
  }, [changed]);
  useEffect(() => {
    if (step === "confirm") ask.current?.focus();
    else if (back.current) opener.current?.focus();
    back.current = false;
  }, [step]);
  const cancelled = e.status === "cancelled";
  useEffect(() => {
    if (cancelled && before) done.current?.focus();
  }, [cancelled, before]);

  const shown = fresh ?? stats;
  const sold = shown ? shown.types.reduce((n, x) => n + x.sold, 0) : 0;
  const head = (
    <h2 id={hid} className={home.h2}>
      Cancel event
    </h2>
  );

  if (cancelled) {
    const line = cancelledLine(e.cancelledAt ?? e.updatedAt, before, now);
    const earned = cancelledEarnings(money);
    return (
      <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
        {head}
        <div ref={done} tabIndex={-1} role="status" className={`${styles.done} ${styles.focus}`}>
          <span className={styles.askHead}>
            <Figs text={line.head} />
          </span>
          {line.money && (
            <span className={styles.line}>
              <Figs text={line.money} />
            </span>
          )}
        </div>
        <div className={styles.statement}>
          {e.cancelReason && (
            <div className={styles.srow} data-gap="">
              <span>Reason, sent to every ticket holder</span>
              <span className={`${styles.sval} ${styles.long}`}>
                {e.cancelReason}
              </span>
            </div>
          )}
          {earned && (
            <div className={styles.srow} data-total="">
              <span className={styles.rowText}>
                <span>Your earnings from it</span>
                {earned.owes && (
                  <Link href={`/${host}/money`} className={`${home.small} ${styles.link}`}>
                    Taken from your next payouts · see Money
                  </Link>
                )}
              </span>
              <span className={styles.sval} data-owes={earned.owes ? "" : undefined}>
                <Figs text={earned.value} />
              </span>
            </div>
          )}
        </div>
        {said && !before && (
          <p role="alert" className={styles.warn}>
            <Figs text={said} />
          </p>
        )}
      </section>
    );
  }

  if (!shown)
    return (
      <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
        {head}
        <p role="alert" className={styles.line}>
          Couldn&apos;t load what goes back.
        </p>
      </section>
    );

  const { paid } = shown;
  const rows = cancelRows(paid, sold, plan);
  const ok = reasonOk(reason) && !busy;
  const go = () => {
    if (busy) return;
    const b = { sold, tickets: paid.tickets, backPaise: paid.backPaise };
    run(async () => {
      setSaid(null);
      const r = await tryIt(
        () => cancelEvent(host, e.id, reason, { backPaise: paid.backPaise, chargePaise: paid.chargePaise }),
        "Couldn't reach Orbit. Reload to see if it went through.",
      );
      if (r.ok) {
        setBefore(b);
        onDone(b);
        return;
      }
      setSaid(r.message);
      if ("stats" in r && r.stats) {
        setFresh(r.stats);
        setChanged((n) => n + 1);
      }
    });
  };
  const row = (l: Line, key: string, gap = false) => (
    <div key={key} className={styles.srow} data-total={l.total ? "" : undefined} data-gap={gap ? "" : undefined}>
      <span className={styles.rowText}>
        <span>{l.label}</span>
        {l.note &&
          (l.owes ? (
            <Link href={`/${host}/money`} className={`${home.small} ${styles.link}`}>
              {l.note}
            </Link>
          ) : (
            <span className={home.small}>
              <Figs text={l.note} />
            </span>
          ))}
      </span>
      <span className={styles.sval} data-owes={l.owes ? "" : undefined}>
        <Figs text={l.value} />
      </span>
    </div>
  );

  return (
    <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
      {head}
      {step === "start" ? (
        <>
          <div className={ev.field}>
            <label htmlFor={fid} className={ev.label}>
              Reason, sent to every ticket holder
            </label>
            <input id={fid} className={ev.input} value={reason} onChange={(x) => setReason(x.target.value)} maxLength={500} placeholder="The venue closed for repairs" autoComplete="off" />
          </div>
          <span className={styles.line}>Its bookings are cancelled. {TOLD}</span>
          {!reasonOk(reason) && (
            <span id={`${fid}-why`} className={t.hidden}>
              Type a reason first.
            </span>
          )}
          <button
            ref={opener}
            type="button"
            aria-disabled={!reasonOk(reason)}
            aria-describedby={reasonOk(reason) ? undefined : `${fid}-why`}
            className={`${home.btn} ${t.go} ${t.start} ${styles.off}`}
            onClick={() => reasonOk(reason) && setStep("confirm")}
          >
            Cancel event
          </button>
        </>
      ) : (
        <>
          <p ref={ask} tabIndex={-1} className={styles.question}>
            <Figs text={`Cancel ${e.title}${e.startsAt ? `, ${indiaDay(e.startsAt)}` : ""}?`} />
          </p>
          <div className={styles.statement}>
            {rows.buyers.map((l, i) => row(l, `b${i}`))}
            {rows.earnings?.map((l, i) => row(l, `e${i}`, i === 0))}
          </div>
          {rows.nothing && <span className={styles.line}>{rows.nothing}</span>}
          <span className={styles.line}>{TOLD}</span>
          <span className={home.btns}>
            <button
              type="button"
              aria-disabled={busy}
              className={`${home.btn} ${t.go} ${styles.off}`}
              onClick={() => {
                if (busy) return;
                back.current = true;
                setStep("start");
              }}
            >
              Keep event
            </button>
            <button type="button" aria-disabled={!ok} className={`${home.btn} ${t.go} ${styles.off} ${styles.long}`} onClick={go}>
              {busy ? "Cancelling…" : `Cancel ${e.title}`}
            </button>
          </span>
        </>
      )}
      {said && (
        <p ref={saidRef} tabIndex={-1} role="alert" className={`${styles.warn} ${styles.focus}`}>
          <Figs text={said} />
        </p>
      )}
    </section>
  );
}
