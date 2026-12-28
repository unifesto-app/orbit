"use client";

import type { TicketType } from "@orbit/contract";
import { useEffect, useId, useRef, useState } from "react";
import { MAX_TICKETS, ticketRow } from "../../../../../../edit";
import { type EventTeam, teamTicketLine, ticketBody, type TicketDraft, ticketDraft } from "../../../../../../event";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { useArm } from "../../../venue/arm";
import { addTicket, removeTicket, saveTicket } from "../actions";
import ev from "../event.module.css";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

// Tickets (EditEvent.dc.html): a row a type, "General · ₹199" over "60 tickets · up to 10 a booking", with Edit; Add a
// ticket type opens the form under the rows. One form open at a time, each writing at once through WEB17's actions and
// event.ts's ticketBody (the sales window stays as it is: it's the Tickets tab's). A refusal is held here, so one for a
// type gone on the re-read still shows, above the rows. `locked`: why nothing can change (cancelled, ended), else null.
// `team`: a hackathon's team size, for Team ticket (APP23).
export function Tickets({ host, id, types, team, locked }: { host: string; id: string; types: TicketType[] | null; team: EventTeam | null; locked: string | null }) {
  const [open, setOpen] = useState<string | null>(null); // a type's id, or "new"
  const [said, setSaid] = useState<{ key: string; text: string } | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const hid = useId();
  // The button that opened a form is gone while it's open: its key is kept and taken by the button that mounts with it.
  const refocus = useRef<string | null>(null);
  const mount = (key: string) => (el: HTMLButtonElement | null) => {
    if (el && refocus.current === key) {
      refocus.current = null;
      el.focus();
    }
  };
  const close = (key: string, removed = false) => {
    setOpen(null);
    if (removed) head.current?.focus({ preventScroll: true });
    else refocus.current = key;
  };
  const start = (key: string) => {
    setSaid(null);
    setOpen(key);
  };
  const list = types ?? [];
  const byId = new Map(list.map((x) => [x.id, x]));
  const orphan = said && said.key !== "new" && !byId.has(said.key) ? said.text : null;
  const form = (key: string, was?: TicketType) => (
    <TicketForm
      key={key}
      host={host}
      id={id}
      was={was}
      team={team}
      said={said?.key === key ? said.text : null}
      onSaid={(text) => setSaid(text === null ? null : { key, text })}
      onClose={(removed) => close(key, removed)}
    />
  );

  return (
    <section className={`${styles.section} ${styles.tight}`} aria-labelledby={hid}>
      <h2 id={hid} ref={head} tabIndex={-1} className={`${home.h2} ${styles.focus}`}>
        Tickets
      </h2>
      {orphan && (
        <p role="alert" className={styles.warn}>
          <Figs text={orphan} />
        </p>
      )}
      {!types ? (
        <p role="alert" className={styles.line}>
          This didn&apos;t load. Reload to try again.
        </p>
      ) : list.length === 0 && open !== "new" ? (
        <p className={styles.line}>No ticket types yet.</p>
      ) : (
        <div className={styles.list}>
          {list.map((x) => {
            const r = ticketRow(x, team);
            return open === x.id ? (
              <div key={x.id} className={styles.ruled}>
                {form(x.id, x)}
              </div>
            ) : (
              <div key={x.id} className={styles.row}>
                <span className={styles.rowText}>
                  <span className={styles.rowTitle}>
                    <Figs text={r.title} />
                  </span>
                  <span className={home.small}>
                    <Figs text={r.line} />
                  </span>
                </span>
                {!locked && (
                  <button ref={mount(x.id)} type="button" aria-label={`Edit ${x.name}`} className={`${home.btn} ${t.go}`} onClick={() => start(x.id)}>
                    Edit
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {locked ? (
        <p className={styles.line}>{locked}</p>
      ) : !types ? null : open === "new" ? (
        <div className={styles.ruled}>{form("new")}</div>
      ) : (
        list.length < MAX_TICKETS && (
          <button ref={mount("new")} type="button" className={`${home.btn} ${home.glass} ${t.go} ${t.start}`} onClick={() => start("new")}>
            Add a ticket type
          </button>
        )
      )}
    </section>
  );
}

// The board's five fields. Add or Save is off until it reads right and (for an edit) something changed; the line says
// why. A re-read type starts the draft again, done in render (WEB22's way).
function TicketForm({
  host, id, was, team, said, onSaid, onClose,
}: { host: string; id: string; was?: TicketType; team: EventTeam | null; said: string | null; onSaid: (text: string | null) => void; onClose: (removed?: boolean) => void }) {
  const blank = ticketDraft(was);
  const key = JSON.stringify(blank);
  const [seen, setSeen] = useState(key);
  const [d, setD] = useState<TicketDraft>(blank);
  if (seen !== key) {
    setSeen(key);
    setD(blank);
  }
  const [tried, setTried] = useState(false);
  const { busy, run } = useWrite();
  const arm = useArm();
  const fid = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);

  const set = (k: keyof TicketDraft, v: string | boolean) => {
    onSaid(null);
    setD((x) => ({ ...x, [k]: v }));
  };
  const made = ticketBody(d, was);
  const changed = JSON.stringify(d) !== key;
  const ok = (changed || !was) && "body" in made && !busy;
  const why = (changed || tried) && "why" in made ? made.why : null;

  const go = (act: () => ReturnType<typeof addTicket>, removed = false) =>
    run(async () => {
      const r = await tryIt(act);
      if (r.ok) onClose(removed);
      else onSaid(r.message);
    });
  const save = () => {
    if (busy) return;
    if (!ok || !("body" in made)) return setTried(true);
    go(() => (was ? saveTicket(host, id, was.id, made.body) : addTicket(host, id, made.body)));
  };
  const remove = () => {
    if (!was || busy) return;
    onSaid(null);
    if (arm.click()) go(() => removeTicket(host, id, was.id), true);
  };

  const field = (k: Exclude<keyof TicketDraft, "team">, label: string, o: { max?: number; mode?: "decimal" | "numeric"; placeholder?: string } = {}) => (
    <div className={ev.field}>
      <label htmlFor={`${fid}-${k}`} className={ev.label}>
        <Figs text={label} />
      </label>
      <input
        ref={k === "name" ? nameRef : undefined}
        id={`${fid}-${k}`}
        className={ev.input}
        value={d[k]}
        onChange={(e) => set(k, e.target.value)}
        maxLength={o.max}
        inputMode={o.mode}
        placeholder={o.placeholder}
        autoComplete="off"
      />
    </div>
  );

  return (
    <form
      className={ev.form}
      aria-label={was ? `Edit ${was.name}` : "New ticket type"}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className={ev.grid}>
        {field("name", "Name", { max: 60 })}
        {field("price", "Price in ₹, 0 for free", { mode: "decimal" })}
        {field("quantity", "How many", { mode: "numeric", placeholder: "No limit" })}
        {!(team && d.team) && (
          <div className={ev.field}>
            <label htmlFor={`${fid}-per`} className={ev.label}>
              Most in one booking
            </label>
            <select id={`${fid}-per`} className={ev.input} value={d.per} onChange={(e) => set("per", e.target.value)}>
              {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {team && (
        <>
          <label className={ev.check}>
            <input type="checkbox" role="switch" checked={d.team} onChange={(e) => set("team", e.target.checked)} />
            Team ticket
          </label>
          {d.team && (
            <p className={home.small}>
              <Figs text={teamTicketLine(team)} />
            </p>
          )}
        </>
      )}
      {field("note", "Note, optional", { max: 200, placeholder: "One ticket covers four people" })}
      {why && (
        <p id={`${fid}-why`} className={styles.warn}>
          <Figs text={why} show />
        </p>
      )}
      {said && (
        <p role="alert" className={styles.warn}>
          <Figs text={said} />
        </p>
      )}
      <div className={ev.btns}>
        <button type="submit" aria-disabled={!ok} aria-describedby={why ? `${fid}-why` : undefined} className={`${home.btn} ${home.glass} ${t.go} ${ev.save}`}>
          {was ? "Save" : "Add"}
        </button>
        <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.save}`} onClick={() => !busy && onClose()}>
          Not now
        </button>
        {was && (
          <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${ev.remove} ${ev.save}`} onClick={remove}>
            {arm.armed ? "Remove? Click again" : "Remove"}
          </button>
        )}
      </div>
    </form>
  );
}
