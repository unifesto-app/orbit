"use client";

import type { DoorGuests, EventAnswers } from "@orbit/contract";
import { useEffect, useId, useRef, useState } from "react";
import { capped, peopleLine, peopleRows, SHOWN } from "../../../../../../event";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { SearchBox, useFind } from "../door/door";
import styles from "../event.module.css";
import { Answers } from "./answers";

// Attendees (EventAttendees.dc.html): the search asks the API (part of a name, a whole code), the counts in seats,
// Export CSV, then the table: Name (and a hackathon team's), Tickets, In, Checked in; 50 rows, then Show all. At 390 a person is two lines.
// `answers`: with some, or a read that failed, People / Answers (ConsoleAnswers.dc.html); null, the people alone.
export function People({ host, id, data, now, answers }: { host: string; id: string; data: DoorGuests; now: number; answers: EventAnswers | "failed" | null }) {
  const [picked, setPicked] = useState(false);
  const told = picked && answers; // the Answers view
  const [q, setQ] = useState("");
  const find = useFind(host, id, q);
  const [all, setAll] = useState(false);
  const uid = useId();
  // Show all goes with its click: focus to the first row it showed.
  const reveal = useRef(false);
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    document.getElementById(`${uid}-${SHOWN}`)?.focus();
  });

  if (data.booked === 0 && data.guests.length === 0) return <p className={`${home.dim} ${styles.under}`}>Nobody has booked yet.</p>;
  const rows = peopleRows(find.rows ?? data.guests, now);
  const more = !find.rows && !all && rows.length > SHOWN;
  const shown = more ? rows.slice(0, SHOWN) : rows;

  return (
    <div className={`${styles.section} ${styles.under}`}>
      <div className={styles.bar}>
        {answers && (
          <div role="group" aria-label="Show" className={home.range}>
            <button type="button" aria-pressed={!told} onClick={() => setPicked(false)}>
              People
            </button>
            <button type="button" aria-pressed={!!told} onClick={() => setPicked(true)}>
              Answers
            </button>
          </div>
        )}
        {!told && <SearchBox label="Search people" placeholder="Name or ticket code" value={q} onChange={setQ} />}
        <span className={styles.barLine}>
          <Figs text={peopleLine(data)} />
        </span>
        <a href={`/${host}/events/${id}/attendees/csv`} download className={`${home.btn} ${home.glass} ${t.go}`}>
          Export CSV
        </a>
      </div>
      {told ? (
        <Answers data={told} capped={capped(data.guests)} />
      ) : (
        <>
          {find.failed && (
            <p role="alert" className={home.warn}>
              Couldn&apos;t search. Try again.
            </p>
          )}
          {find.rows && rows.length === 0 ? (
            <p className={home.dim}>Nobody matches “{find.q}”.</p>
          ) : (
            <div className={styles.table}>
              <div aria-hidden="true" className={`${styles.prow} ${styles.thead}`}>
                <span>Name</span>
                <span>Tickets</span>
                <span>In</span>
                <span>Checked in</span>
              </div>
              {shown.map((r, i) => (
                <div key={r.id} className={styles.prow}>
                  <span className={styles.tname}>
                    <span id={`${uid}-${i}`} tabIndex={-1} className={styles.tTitle}>
                      {r.name}
                      {r.team && <span className={home.small}> · {r.team}</span>}
                    </span>
                    <span className={`${home.small} ${styles.pline}`}>
                      <Figs text={r.line} />
                    </span>
                  </span>
                  <span className={styles.pcell}>
                    <span className={styles.cellLabel}>Tickets</span>
                    <span>
                      <Figs text={r.tickets} />
                    </span>
                  </span>
                  <span className={styles.pcell} data-dim={r.out ? "" : undefined}>
                    <span className={styles.cellLabel}>In</span>
                    <span>
                      <Figs text={r.in} />
                    </span>
                  </span>
                  <span className={styles.pcell}>
                    <span className={styles.cellLabel}>Checked in</span>
                    <span>
                      <Figs text={r.at} />
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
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
                <Figs text={`Show all ${rows.length}`} />
              </span>
            </button>
          )}
          {!find.rows && capped(data.guests) && <p className={home.small}>First 500 bookings by name. Search finds anyone else.</p>}
        </>
      )}
    </div>
  );
}
