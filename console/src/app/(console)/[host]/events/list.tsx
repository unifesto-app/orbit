"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { type Dot, type EventsView, type Row, settle, shown, type Tab, TABS } from "../../../../events";
import { type Answer, count, rupees } from "../../../../home";
import { askTarget, dropKey, dropsKey, keyFor } from "../../../../key";
import { type AnyTab, type MaybeShows, tabOf } from "../../../../shows";
import ui from "../../../ui.module.css";
import { askPayout } from "../actions";
import { Figs } from "../figs";
import home from "../home.module.css";
import { useReveal } from "../reveal";
import t from "../today.module.css";
import styles from "./events.module.css";
import { EVENTS_TITLE, Shows } from "./shows";

// Events' header, tabs and table (Events.dc.html). The tab, the search and Show older live here; the rows come shaped
// from the server (events.ts). Request settles its row in place: done turns it to Payout requested, a settled answer
// puts the API's reason under the row, a failure the amber line with the pill kept.

const HEADS: Record<Tab, [string, string, string]> = {
  upcoming: ["Sold", "Sales", "Status"],
  drafts: ["Still needs", "Edited", ""],
  past: ["Came", "Sales", "Payout"],
};
const FAILED = "Couldn't request. Try again."; // home.ts's FAILED.request

// The header alone is also the loading state's: the search field is plain until the list is in. New event (WEB19), not
// for a venue, which makes none here.
export function Header({ host, q, onSearch, venue = false }: { host: string; q?: string; onSearch?: (q: string) => void; venue?: boolean }) {
  return (
    <header className={styles.header}>
      <h1 id={EVENTS_TITLE} tabIndex={-1} className={`${ui.h1} ${styles.grow}`}>
        Events
      </h1>
      <label className={styles.search}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <input type="search" aria-label="Search your events" placeholder="Search your events" value={q} onChange={onSearch && ((e) => onSearch(e.target.value))} />
      </label>
      {!venue && (
        <Link href={`/${host}/events/new`} className={`${home.btn} ${home.glass} ${t.go}`}>
          New event
        </Link>
      )}
    </header>
  );
}

// "You left …", read out: here, not beside the rows, as the last show takes its tab with it.
const Left = ({ said }: { said: string }) => (
  <p role="status" className="said">
    {said}
  </p>
);

export function List({ host, view, shows = null }: { host: string; view: EventsView | null; shows?: MaybeShows }) {
  const [picked, setTab] = useState<AnyTab | null>(null);
  const [said, setSaid] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const onAnswer = (id: string, a: Answer | undefined) => setAnswers((x) => settle(x, id, a));
  return (
    <>
      <Header host={host} q={q} onSearch={setQ} />
      <Left said={said} />
      {view ? (
        <Tabs
          host={host} view={view} shows={shows} tab={tabOf(picked, view, shows)} setTab={setTab} say={setSaid} q={q} open={open} setOpen={setOpen} answers={answers} onAnswer={onAnswer}
        />
      ) : (
        <>
          <Failed />
          {shows && shows !== "failed" && <ShowsAlone host={host} shows={shows} q={q} say={setSaid} />}
        </>
      )}
    </>
  );
}

// The shows with no tabs over them: a venue's, and under Take 19's line when the host's own events didn't load.
function ShowsAlone({ host, shows, q, say }: { host: string; shows: MaybeShows; q: string; say: (line: string) => void }) {
  const view = shows && shows !== "failed" ? shows : null;
  return (
    <div className={styles.body}>
      {view && (
        <h2 className={home.h2}>
          Shows you’re on <span className={`num ${home.count}`}>{count(view.upcoming)}</span>
        </h2>
      )}
      <Shows host={host} view={view ?? { rows: [], upcoming: 0 }} q={q} say={say} />
    </div>
  );
}

// A venue's: the shows it's on, no tabs.
export function VenueShows({ host, shows }: { host: string; shows: MaybeShows }) {
  const [q, setQ] = useState("");
  const [said, setSaid] = useState("");
  return (
    <>
      <Header host={host} q={q} onSearch={setQ} venue />
      <Left said={said} />
      {shows === "failed" ? (
        <Failed />
      ) : (
        <ShowsAlone host={host} shows={shows} q={q} say={setSaid} />
      )}
    </>
  );
}

function Tabs({
  host, view, shows, tab, setTab, say, q, open, setOpen, answers, onAnswer,
}: {
  host: string; view: EventsView; shows: MaybeShows; tab: AnyTab; setTab: (t: AnyTab) => void; say: (line: string) => void; q: string; open: boolean; setOpen: (o: boolean) => void;
  answers: Record<string, Answer>; onAnswer: (id: string, a: Answer | undefined) => void;
}) {
  return (
    <div className={styles.body}>
      <div role="group" aria-label="Which events" className={styles.tabs}>
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label} <span className={styles.count}><Figs text={view.counts[id]} /></span>
          </button>
        ))}
        {shows && shows !== "failed" && (
          <button type="button" aria-pressed={tab === "shows"} onClick={() => setTab("shows")}>
            Shows you’re on <span className={styles.count}><Figs text={count(shows.upcoming)} /></span>
          </button>
        )}
      </div>
      {tab !== "shows" ? (
        <Own host={host} view={view} tab={tab} q={q} open={open} setOpen={setOpen} answers={answers} onAnswer={onAnswer} />
      ) : (
        shows && shows !== "failed" && <Shows host={host} view={shows} q={q} say={say} />
      )}
      {shows === "failed" && (
        <p role="alert" className={ui.secondary}>
          The shows you’re on didn’t load. Reload to try again.
        </p>
      )}
    </div>
  );
}

// One of the host's own tabs: its table, or the grey line, and Show older.
function Own({
  host, view, tab, q, open, setOpen, answers, onAnswer,
}: {
  host: string; view: EventsView; tab: Tab; q: string; open: boolean; setOpen: (o: boolean) => void;
  answers: Record<string, Answer>; onAnswer: (id: string, a: Answer | undefined) => void;
}) {
  const { rows, older, line } = shown(view.rows[tab], tab, q, open);
  const heads = HEADS[tab];
  return (
    <>
      {rows.length > 0 && (
        <div className={styles.scroll}>
          <div className={styles.grid}>
            <span className={styles.head}>Event</span>
            <span className={styles.head}>When</span>
            {heads.map((h, i) => (
              <span key={i} className={styles.head}>
                {h}
              </span>
            ))}
            {rows.map((r) => (
              <EventLine key={r.id} host={host} row={r} tab={tab} answer={answers[r.id]} onAnswer={(a) => onAnswer(r.id, a)} />
            ))}
          </div>
        </div>
      )}
      {line && <p className={q.trim() ? ui.secondary : styles.empty}>{line}</p>}
      {older > 0 && (
        <button type="button" className={`${home.btn} ${home.tall} ${styles.older}`} onClick={() => setOpen(true)}>
          <span>
            <Figs text={`Show ${older} older`} />
          </span>
        </button>
      )}
    </>
  );
}

const dotClass: Record<Dot, string> = { open: styles.open, soon: styles.soon, closed: styles.closed };

// One row's five cells, and the line under it after a Request. A flex cell's text and its Figs sit in one span, so the
// spaces between them stay.
function EventLine({ host, row, tab, answer, onAnswer }: { host: string; row: Row; tab: Tab; answer?: Answer; onAnswer: (a: Answer | undefined) => void }) {
  const [busy, start] = useTransition();
  const { show, seen } = useReveal(); // nobody asks for money they can't see
  const said = useRef<HTMLSpanElement>(null);
  const done = answer?.state === "done";
  const [status, dot] = done ? ["Payout requested", "soon" as const] : [row.status, row.dot];
  const pill = row.ask !== null && answer?.state !== "done" && answer?.state !== "settled";
  // A thrown action (the network dropped, a deploy changed the action's id) is a failure like any other.
  // The pill goes once answered, so focus moves to the row's status (as Home's waiting list does). Its key (API28) is
  // the event and amount's (key.ts), kept in the tab till an ask or keyUsed, even after leaving and coming back.
  const request = () => {
    if (!seen()) return;
    onAnswer(undefined);
    const target = askTarget(host, row.id, row.ask);
    start(async () => {
      let a: Answer;
      try {
        a = await askPayout(host, row.ask, row.id, keyFor(target));
      } catch (e) {
        unstable_rethrow(e); // Next's redirect (signed out) and navigation errors pass through
        a = { state: "failed", line: FAILED };
      }
      if (dropsKey(a)) dropKey(target);
      onAnswer(a);
      if (a.state !== "failed") said.current?.focus();
    });
  };
  // A draft opens its Edit (WEB19), with Continue in the last cell.
  const draft = tab === "drafts";
  const href = `/${host}/events/${row.id}${draft ? "/edit" : ""}`;
  return (
    <>
      <Link href={href} className={`${styles.cell} ${styles.event}`}>
        {row.picture ? (
          // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
          <img src={row.picture} alt="" className={styles.pic} />
        ) : (
          <span aria-hidden="true" className={styles.pic} />
        )}
        <span className={styles.names}>
          <span className={styles.title}>{row.title}</span>
          {row.sub && <span className={styles.sub}>{row.sub}</span>}
        </span>
      </Link>
      <span className={`${styles.cell} ${styles.nowrap}`}>
        <span>
          <Figs text={row.when} />
        </span>
      </span>
      <span className={`${styles.cell} ${styles.c3}`}>
        <span>
          <Figs text={row.c3} />
        </span>
        {row.pct !== null && (
          <span aria-hidden="true" className={`${home.thin} ${styles.bar}`}>
            <span style={{ width: `${row.pct}%` }} />
          </span>
        )}
      </span>
      <span className={`${styles.cell} ${styles.nowrap} ${tab === "drafts" ? ui.secondary : ""}`}>
        <span>
          <Figs text={row.c4} />
        </span>
      </span>
      <span className={`${styles.cell} ${styles.last}`}>
        <span ref={said} tabIndex={-1} className={styles.status} aria-live="polite">
          {dot && <span aria-hidden="true" className={`${styles.dot} ${dotClass[dot]}`} />}
          <span>
            <Figs text={status} />
          </span>
        </span>
        {pill && (
          <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={request} aria-live="polite">
            {show && row.ask !== null ? <span><Figs text={`Request ${rupees(row.ask)}`} show /></span> : "Request"}
          </button>
        )}
        {draft && (
          <Link href={href} aria-label={`Continue ${row.title}`} className={`${home.btn} ${home.glass} ${t.go}`}>
            Continue
          </Link>
        )}
      </span>
      {answer && (answer.state !== "done" || answer.repeat) && (
        <p role={answer.state === "failed" ? "alert" : undefined} className={answer.state === "failed" ? styles.warn : styles.note}>
          <Figs text={answer.line} show />
        </p>
      )}
    </>
  );
}

// Take 19: Orbit didn't answer. Try again reads the page again.
function Failed() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <div role="alert" className={styles.failed}>
      <span aria-hidden="true" className={styles.amber} />
      <div className={styles.failedText}>
        <p className={styles.failedTitle}>Couldn’t load your events</p>
        <p className={ui.secondary}>Orbit didn’t answer.</p>
      </div>
      <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={() => start(() => router.refresh())}>
        Try again
      </button>
    </div>
  );
}
