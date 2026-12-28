import type { EventAnswers } from "@orbit/contract";
import { useEffect, useId, useRef, useState } from "react";
import { type AnswerRow, answerRows, SAID } from "../../../../../../event";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import styles from "../event.module.css";

// Attendees' Answers (EVENT18, ConsoleAnswers.dc.html): each question with how many bookings answered it; a choice as
// counts, a typed answer with the booker's name. `capped`: the CSV stops at the guest read's 500, the answers here don't.
export function Answers({ data, capped }: { data: EventAnswers | "failed"; capped: boolean }) {
  if (data === "failed")
    return (
      <p role="alert" className={home.dim}>
        This didn&apos;t load. Reload to try again.
      </p>
    );
  return (
    <>
      <div className={styles.answers}>
        {answerRows(data).map((r) => (
          <Question key={r.id} r={r} />
        ))}
      </div>
      <p className={home.small}>
        <Figs text={`Answers are deleted 30 days after the event. The CSV has them too, so delete your copy.${capped ? " It holds the first 500 bookings by name." : ""}`} />
      </p>
    </>
  );
}

function Question({ r }: { r: AnswerRow }) {
  const [all, setAll] = useState(false);
  const uid = useId();
  // Show all goes with its click: focus to the first answer it showed.
  const reveal = useRef(false);
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    document.getElementById(`${uid}-${SAID}`)?.focus();
  });
  const more = !all && !!r.said && r.said.length > SAID;
  return (
    <section className={styles.section} aria-labelledby={uid}>
      <div className={styles.asked}>
        <h2 id={uid} className={home.h2}>
          {r.ask}
        </h2>
        <span className={home.small}>
          <Figs text={r.line} />
        </span>
      </div>
      {r.counts && (
        <div>
          {r.counts.map((c) => (
            <div key={c.label} className={styles.tally}>
              <span>{c.label}</span>
              <span aria-hidden="true" className={home.bar}>
                <span style={{ width: `${c.pct}%` }} />
              </span>
              <span className="num">{c.n}</span>
            </div>
          ))}
        </div>
      )}
      {r.said?.slice(0, more ? SAID : undefined).map((a, i) => (
        <div key={a.id} className={styles.tname}>
          <span id={`${uid}-${i}`} tabIndex={-1} className={styles.tTitle}>
            {a.text}
          </span>
          <span className={home.small}>{a.name}</span>
        </div>
      ))}
      {more && (
        <button
          type="button"
          className={`${home.btn} ${t.go} ${styles.start}`}
          onClick={() => {
            reveal.current = true;
            setAll(true);
          }}
        >
          <span>
            <Figs text={`Show all ${r.said!.length}`} />
          </span>
        </button>
      )}
    </section>
  );
}
