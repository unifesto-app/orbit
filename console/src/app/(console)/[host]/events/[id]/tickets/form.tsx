"use client";

import type { RefundCutoff, TicketType } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { type EventTeam, refundRule, type RefundRow, teamTicketLine, ticketBody, type TicketDraft, ticketDraft, type TicketLine } from "../../../../../../event";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { useArm } from "../../../venue/arm";
import { Row } from "../../../waiting";
import { addTicket, removeTicket, type Said, saveTicket } from "../actions";
import styles from "../event.module.css";

const FAILED = "Couldn't save. Try again.";

async function tryIt(act: () => Promise<Said>): Promise<Said> {
  try {
    return await act();
  } catch (x) {
    unstable_rethrow(x);
    return { ok: false, message: FAILED };
  }
}

// Ticket types (Event.dc.html, tab tickets): a row a type with Edit; Edit opens the form in place of its row, Add a
// ticket type under the table; one open at a time. A cancelled or ended event shows the API's line instead of the
// buttons. `team`: a hackathon's team size, for Team ticket (APP23). A refusal is held here, so one
// for a type gone on the re-read still shows, above the table.
export function TicketTypes({ host, id, types, rows, team, locked }: { host: string; id: string; types: TicketType[]; rows: TicketLine[]; team: EventTeam | null; locked: string | null }) {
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
    if (removed) head.current?.focus();
    else refocus.current = key;
  };
  const start = (key: string) => {
    setSaid(null);
    setOpen(key);
  };
  const byId = new Map(types.map((x) => [x.id, x]));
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
    <section className={styles.section} aria-labelledby={hid}>
      <h2 id={hid} ref={head} tabIndex={-1} className={home.h2}>
        Ticket types
      </h2>
      {orphan && (
        <p role="alert" className={home.warn}>
          <Figs text={orphan} />
        </p>
      )}
      {rows.length === 0 ? (
        <p className={home.dim}>No ticket types yet.</p>
      ) : (
        <div className={styles.table}>
          <div aria-hidden="true" className={`${styles.trow} ${styles.thead}`}>
            <span>Ticket</span>
            <span>Price</span>
            <span>Sold</span>
            <span>Sales close</span>
            <span />
          </div>
          {rows.map((r) =>
            open === r.id && byId.has(r.id) ? (
              <div key={r.id} className={styles.tform}>
                {form(r.id, byId.get(r.id))}
              </div>
            ) : (
              <div key={r.id} className={styles.trow}>
                <span className={styles.tname}>
                  <span className={styles.tTitle}>{r.name}</span>
                  {r.note && <span className={home.small}>{r.note}</span>}
                </span>
                <span className={styles.cell}>
                  <span className={styles.cellLabel}>Price</span>
                  <span>
                    <Figs text={r.price} />
                  </span>
                </span>
                <span className={styles.cell}>
                  <span className={styles.cellLabel}>Sold</span>
                  <span className={styles.soldCell}>
                    <span>
                      <Figs text={r.sold} />
                    </span>
                    {r.pct !== null && (
                      <span aria-hidden="true" className={`${home.thin} ${styles.soldBar}`}>
                        <span style={{ width: `${r.pct}%` }} />
                      </span>
                    )}
                  </span>
                </span>
                <span className={styles.cell}>
                  <span className={styles.cellLabel}>Sales close</span>
                  <span>
                    <Figs text={r.closes} />
                  </span>
                </span>
                <span className={styles.editCell}>
                  {!locked && (
                    <button ref={mount(r.id)} type="button" aria-label={`Edit ${r.name}`} className={`${home.btn} ${t.go}`} onClick={() => start(r.id)}>
                      Edit
                    </button>
                  )}
                </span>
              </div>
            ),
          )}
        </div>
      )}
      {locked ? (
        <p className={home.dim}>{locked}</p>
      ) : open === "new" ? (
        <div className={styles.tform}>{form("new")}</div>
      ) : (
        <button ref={mount("new")} type="button" className={`${home.btn} ${home.glass} ${t.go} ${styles.start}`} onClick={() => start("new")}>
          Add a ticket type
        </button>
      )}
    </section>
  );
}

// The form, for a type (`was`) or a new one. Save is off until something changed and it reads right; the line says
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
  const [busy, start] = useTransition();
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

  const go = (act: () => Promise<Said>, removed = false) =>
    start(async () => {
      const r = await tryIt(act);
      if (r.ok) onClose(removed);
      else onSaid(r.message);
    });
  const save = () => {
    if (!ok || !("body" in made)) return setTried(true);
    go(() => (was ? saveTicket(host, id, was.id, made.body) : addTicket(host, id, made.body)));
  };
  const remove = () => {
    if (!was || busy) return;
    onSaid(null);
    if (arm.click()) go(() => removeTicket(host, id, was.id), true);
  };

  const field = (k: Exclude<keyof TicketDraft, "team">, label: string, o: { max?: number; mode?: "decimal" | "numeric"; placeholder?: string; type?: string } = {}) => (
    <div className={styles.field}>
      <label htmlFor={`${fid}-${k}`} className={styles.label}>
        {label}
      </label>
      <input
        ref={k === "name" ? nameRef : undefined}
        id={`${fid}-${k}`}
        type={o.type ?? "text"}
        className={styles.input}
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
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className={styles.grid}>
        {field("name", "Name", { max: 60 })}
        {field("price", "Price, ₹", { mode: "decimal", placeholder: "0 for free" })}
        {field("quantity", "How many", { mode: "numeric", placeholder: "No limit" })}
        {!(team && d.team) && (
          <div className={styles.field}>
            <label htmlFor={`${fid}-per`} className={styles.label}>
              Most per booking
            </label>
            <select id={`${fid}-per`} className={styles.input} value={d.per} onChange={(e) => set("per", e.target.value)}>
              {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        )}
        {field("opens", "Sales open", { type: "datetime-local" })}
        {field("closes", "Sales close", { type: "datetime-local" })}
      </div>
      {team && (
        <>
          <label className={styles.check}>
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
      {field("note", "Note, optional", { max: 200, placeholder: "One ticket covers four" })}
      {why && (
        <p id={`${fid}-why`} className={home.warn}>
          <Figs text={why} show />
        </p>
      )}
      {said && (
        <p role="alert" className={home.warn}>
          <Figs text={said} />
        </p>
      )}
      <div className={styles.btns}>
        <button type="submit" aria-disabled={!ok} aria-describedby={why ? `${fid}-why` : undefined} className={`${home.btn} ${home.glass} ${t.go} ${styles.save}`}>
          {was ? "Save ticket" : "Add ticket"}
        </button>
        <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go} ${styles.save}`} onClick={() => !busy && onClose()}>
          Cancel
        </button>
        {was && (
          <button type="button" className={`${home.btn} ${t.go} ${styles.remove}`} onClick={remove}>
            {arm.armed ? "Remove? Click again" : "Remove ticket"}
          </button>
        )}
      </div>
    </form>
  );
}

// Refunds (Event.dc.html, tab tickets): every ask on the event, newest first. One that's the host's to answer is Home's
// row with Approve and Decline; any other says where it stands. Then who decides, and till when.
export function Refunds({ host, rows, cutoff }: { host: string; rows: RefundRow[]; cutoff?: RefundCutoff }) {
  const [done, setDone] = useState<Record<string, string>>({});
  const hid = useId();
  return (
    <section className={styles.section} aria-labelledby={hid}>
      <h2 id={hid} className={`${home.h2} ${home.listHead}`}>
        Refunds <span className={`num ${home.count}`}>{rows.length}</span>
      </h2>
      <div className={home.list}>
        {rows.map((r) =>
          r.answer ? (
            <Row key={r.id} host={host} row={r.answer} done={done[r.id]} onDone={(line) => setDone((x) => ({ ...x, [r.id]: line }))} />
          ) : (
            <div key={r.id} className={styles.refund}>
              <span className={styles.refundText}>
                <span className={home.rowTitle}>
                  <Figs text={r.text} />
                </span>
                <span className={home.small}>
                  <Figs text={r.line} />
                </span>
              </span>
              <span className={styles.state}>{r.state}</span>
            </div>
          ),
        )}
      </div>
      <p className={home.small}>
        <Figs text={refundRule(cutoff)} />
      </p>
    </section>
  );
}
