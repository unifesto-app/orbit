"use client";

import { askView, freeLine, type PlaceCard, type PublicSlots, type TeamEvent, toBox, unitsLine, unitsOf, venueMatch } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ASK_REPEAT, atLine } from "../../../../../../edit";
import { whenLine } from "../../../../../../event";
import { clock } from "../../../../../../home";
import { initials } from "../../../../../../nav";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { askVenue, venueUnits, withdrawAsk } from "../../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

const NO_TIME = "Pick the day and hours first: they're what the venue holds."; // the API's 409 noTime
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Where's Orbit venue (EditVenue.dc.html, B51): when the typed Venue names an Orbit venue, its row, then by the event's
// latest ask the form, Waiting, Holding or Said no. Only a draft asks or withdraws; a published event the venue holds
// shows the hold and the API's line. The ask goes for the saved hours, so unsaved changes keep it off. A draft that
// repeats (WEB26) can't ask: the API's line takes the form's place.
export function Venue({ host, e, typed, dirty, places, now }: { host: string; e: TeamEvent; typed: string; dirty: boolean; places: PlaceCard[]; now: number }) {
  const ask = e.venueAsk;
  const view = askView(e);
  const listed = venueMatch(places, typed);
  const match = listed
    ? { id: listed.id, name: listed.name, line: [[listed.area, listed.city].filter(Boolean).join(", "), "on Orbit"].filter(Boolean).join(" · ") }
    : ask && typed.trim().toLowerCase() === ask.venueName.toLowerCase()
      ? { id: ask.venueHostId, name: ask.venueName, line: "on Orbit" }
      : null;
  const draft = e.status === "draft";
  const savedDay = toBox(e.startsAt ?? undefined).slice(0, 10);

  // The venue's units (and, in its next 14 days, what's free), read when a match shows or the saved day moves.
  const [units, setUnits] = useState<{ key: string; slots: PublicSlots | null; dated: boolean } | null>(null);
  const key = match ? `${match.id}|${savedDay}` : "";
  useEffect(() => {
    if (!key) return;
    let live = true;
    (async () => {
      const [venueId, day] = key.split("|");
      let got: { slots: PublicSlots | null; dated: boolean } = { slots: null, dated: false };
      try {
        const r = await venueUnits(venueId, day || undefined);
        if (r.ok) got = r;
      } catch (x) {
        unstable_rethrow(x);
      }
      if (live) setUnits({ key, ...got });
    })();
    return () => {
      live = false;
    };
  }, [key]);
  const slots = units?.key === key ? units : null;
  const all = slots?.slots ? unitsOf(slots.slots) : undefined;

  const [again, setAgain] = useState(false); // Ask again, after a no
  const [sure, setSure] = useState(false); // Withdraw's confirm
  const [said, setSaid] = useState<string | null>(null);
  const { busy, run } = useWrite();
  const stateRef = useRef<HTMLDivElement>(null);
  const formHead = useRef<HTMLSpanElement>(null);
  const sureRef = useRef<HTMLSpanElement>(null);
  const withdrawRef = useRef<HTMLButtonElement>(null);
  const kept = useRef(false); // Keep it: focus goes back to Withdraw
  const moved = useRef<"asked" | "withdrawn" | null>(null);
  // After an ask the form gives way to Waiting; after a withdraw Waiting gives way to the form: focus follows.
  useEffect(() => {
    if (moved.current === "asked" && view === "asked") stateRef.current?.focus({ preventScroll: true });
    if (moved.current === "withdrawn" && view === "form") formHead.current?.focus({ preventScroll: true });
    moved.current = null;
  }, [view]);
  useEffect(() => {
    if (sure) sureRef.current?.focus();
    else if (kept.current) withdrawRef.current?.focus();
    kept.current = false;
  }, [sure]);

  if (!match || (!draft && view !== "held")) return null;
  const held = ask && view === "held";

  const head = (
    <div className={styles.match}>
      <span aria-hidden="true" className={styles.initials}>
        {initials(match.name)}
      </span>
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{match.name}</span>
        <span className={home.small}>{match.line}</span>
      </span>
    </div>
  );
  const alert = said && (
    <p role="alert" className={styles.warn}>
      <Figs text={said} />
    </p>
  );

  if (ask && view === "asked")
    return (
      <>
        {head}
        <div ref={stateRef} tabIndex={-1} role="status" className={`${styles.ask} ${styles.focus}`}>
          <div className={styles.state}>
            <span aria-hidden="true" className={styles.dot} />
            <span className={styles.rowText}>
              <span className={styles.askHead}>Waiting for {ask.venueName}</span>
              <span className={styles.line}>
                <Figs text={`${cap(unitsLine(ask.units, all))} · ${whenLine(ask)} · asked ${atLine(ask.askedAt, now)}`} />
              </span>
            </span>
          </div>
          {sure ? (
            <span className={styles.sure}>
              <span ref={sureRef} tabIndex={-1} className={styles.focus}>
                Withdraw the ask?
              </span>
              <button
                type="button"
                aria-disabled={busy}
                className={`${home.btn} ${t.go} ${styles.off}`}
                onClick={() => {
                  if (busy) return;
                  kept.current = true;
                  setSure(false);
                }}
              >
                Keep it
              </button>
              <button
                type="button"
                aria-disabled={busy}
                className={`${home.btn} ${t.go} ${styles.off}`}
                onClick={() =>
                  !busy &&
                  run(async () => {
                    setSaid(null);
                    const r = await tryIt(() => withdrawAsk(host, e.id));
                    setSure(false);
                    if (r.ok) moved.current = "withdrawn";
                    else setSaid(r.message);
                  })
                }
              >
                Withdraw
              </button>
            </span>
          ) : (
            <button ref={withdrawRef} type="button" className={`${home.btn} ${t.go} ${t.start}`} onClick={() => setSure(true)}>
              Withdraw
            </button>
          )}
          {alert}
        </div>
      </>
    );

  if (held)
    return (
      <>
        {head}
        <div role="status" className={styles.ask}>
          <div className={styles.state}>
            <span aria-hidden="true" className={styles.dot} data-s="published" />
            <span className={styles.rowText}>
              <span className={styles.askHead}>
                <Figs text={`${ask.venueName} is holding ${unitsLine(ask.units, all)}`} />
              </span>
              <span className={styles.line}>
                <Figs text={`${whenLine(ask)}${ask.answeredAt ? ` · yes ${atLine(ask.answeredAt, now)}` : ""}`} />
              </span>
            </span>
          </div>
          <span className={styles.line}>
            {draft ? "Change the day or hours and you ask again." : `${ask.venueName} is holding these hours for your guests, so the day, hours and place can't change.`}
          </span>
          {alert}
        </div>
      </>
    );

  if (ask && view === "declined" && !again)
    return (
      <>
        {head}
        <div role="status" className={styles.ask}>
          <div className={styles.state}>
            <span aria-hidden="true" className={styles.dot} data-s="cancelled" />
            <span className={styles.rowText}>
              <span className={styles.askHead}>{ask.venueName} can&apos;t hold it</span>
              <span className={styles.line}>
                <Figs text={`Said no${ask.answeredAt ? ` ${atLine(ask.answeredAt, now)}` : ""}. Ask for other hours, or pick another place.`} />
              </span>
            </span>
          </div>
          <button type="button" className={`${home.btn} ${home.glass} ${t.go} ${t.start}`} onClick={() => setAgain(true)}>
            Ask again
          </button>
          {alert}
        </div>
      </>
    );

  if (e.series)
    return (
      <>
        {head}
        <p className={styles.line}>{ASK_REPEAT}</p>
      </>
    );

  return (
    <>
      {head}
      {alert}
      <AskForm
        key={match.id}
        host={host}
        e={e}
        venue={match}
        slots={slots}
        dirty={dirty}
        headRef={formHead}
        focusFirst={again}
        onAsked={() => {
          moved.current = "asked";
          setAgain(false);
        }}
      />
    </>
  );
}

function AskForm({
  host, e, venue, slots, dirty, headRef, focusFirst, onAsked,
}: {
  host: string; e: TeamEvent; venue: { id: string; name: string }; slots: { slots: PublicSlots | null; dated: boolean } | null; dirty: boolean;
  headRef: React.RefObject<HTMLSpanElement | null>; focusFirst: boolean; onAsked: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const { busy, run } = useWrite();
  const fid = useId();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusFirst) (first.current ?? headRef.current)?.focus();
  }, [focusFirst, headRef]);

  const all = slots?.slots ? unitsOf(slots.slots) : [];
  const timed = !!(e.startsAt && e.endsAt);
  const free = timed ? freeLine(slots?.dated ? slots.slots : null, picked, e.startsAt!, e.endsAt!, clock) : null;
  const why = dirty ? "Save your changes first." : !timed ? NO_TIME : null;
  const ok = !why && picked.length > 0 && !busy;
  const toggle = (id: string) => {
    setSaid(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };
  const go = () => {
    if (!ok) return;
    run(async () => {
      setSaid(null);
      const r = await tryIt(() => askVenue(host, e.id, { venueHostId: venue.id, unitIds: picked, ...(note.trim() ? { note: note.trim() } : {}) }));
      if (r.ok) onAsked();
      else setSaid(r.message);
    });
  };

  return (
    <div className={styles.ask}>
      <span className={styles.rowText}>
        <span ref={headRef} tabIndex={-1} className={styles.askHead}>
          Ask {venue.name} to hold it
        </span>
        <span className={styles.line}>Players can&apos;t book what they hold for you.</span>
      </span>
      <fieldset className={styles.group}>
        <legend>What you need</legend>
        {!slots ? (
          <p className={styles.line}>Loading…</p>
        ) : !slots.slots ? (
          <p role="alert" className={styles.line}>
            Couldn&apos;t load what {venue.name} has. Reload to try again.
          </p>
        ) : (
          <div className={styles.pills}>
            {all.map((u, i) => (
              <button key={u.id} ref={i === 0 ? first : undefined} type="button" aria-pressed={picked.includes(u.id)} className={styles.pill} onClick={() => toggle(u.id)}>
                <Figs text={u.name} />
              </button>
            ))}
          </div>
        )}
      </fieldset>
      <div className={styles.hours}>
        <span className={styles.rowText}>
          <span>
            <Figs text={timed ? whenLine(e) : "No day or hours yet"} />
          </span>
          {free && (
            <span id={`${fid}-free`} className={free.warn ? styles.warn : home.small}>
              <Figs text={free.text} />
            </span>
          )}
        </span>
        <span className={styles.line}>From Basics</span>
      </div>
      <div className={ev.field}>
        <label htmlFor={`${fid}-note`} className={ev.label}>
          Note to {venue.name} <span className={styles.opt}>optional</span>
        </label>
        <input id={`${fid}-note`} className={ev.input} value={note} onChange={(x) => setNote(x.target.value)} maxLength={300} placeholder="About 40 runners. We start and finish on pitch 1." autoComplete="off" />
      </div>
      {why && (
        <p id={`${fid}-why`} className={home.small}>
          {why}
        </p>
      )}
      {said && (
        <p role="alert" className={styles.warn}>
          <Figs text={said} />
        </p>
      )}
      <button
        type="button"
        aria-disabled={!ok}
        aria-describedby={why ? `${fid}-why` : !picked.length && free ? `${fid}-free` : undefined}
        className={`${home.btn} ${home.glass} ${t.go} ${t.start} ${styles.off}`}
        onClick={go}
      >
        Ask {venue.name}
      </button>
    </div>
  );
}
