"use client";

import { createContext, type ReactNode, useContext, useEffect, useId, useRef, useState } from "react";
import { type Act, ASK, doneLine, type List, ROLE_LABEL, ROLE_NOTE, type Role, type Row, WITHDRAW_ASK } from "../../../../team";
import ui from "../../../ui.module.css";
import { Choices } from "../counter";
import { tryIt, useWrite } from "../events/[id]/edit/try";
import { Figs } from "../figs";
import home from "../home.module.css";
import t from "../today.module.css";
import { confirmEventSeat, confirmSeat, endEventSeat, endSeat, invite, inviteToEvent } from "./actions";
import styles from "./team.module.css";

// Team's client parts (WEB21), on Team and an event's Team tab: a list of people with their pills, and the add form.
// `event`: the event's id on its Team tab. `under`: the owner's row's own part (owner.tsx), after what every row has. Remove and Withdraw ask once on the row; Confirm is one click. One write at a
// time; each answer reads the page again, so a done row drops off or moves on its own.

type Line = { ok: boolean; text: string } | null;
const WORD: Record<Act, string> = { confirm: "Confirm", remove: "Remove", withdraw: "Withdraw" };

// One line per page for what the latest write did (as inbox/invites.tsx): always mounted, so a screen reader hears it
// fill; focus goes to it after a write, as the row or form it came from is gone. Empty, it's hidden but still there.
type Says = { line: Line; say: (l: Line, focus?: boolean) => void; focus: boolean };
export const SaysCtx = createContext<Says>({ line: null, say: () => {}, focus: false });

export function Says({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ line: Line; focus: boolean }>({ line: null, focus: false });
  return <SaysCtx.Provider value={{ ...state, say: (line, focus = false) => setState({ line, focus }) }}>{children}</SaysCtx.Provider>;
}

export function SaysLine() {
  const { line, focus } = useContext(SaysCtx);
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus && line) ref.current?.focus();
  }, [line, focus]);
  return (
    <p ref={ref} tabIndex={-1} role="status" className={`${styles.said} ${line && !line.ok ? home.warn : home.dim}`}>
      {line && <Figs text={line.text} />}
    </p>
  );
}

export function People({ host, event, list, title, rows, empty, under }: { host: string; event?: string; list: List; title: string; rows: Row[]; empty?: string; under?: { row: string; part: ReactNode } }) {
  const [asked, setAsked] = useState<{ id: string; act: Act } | null>(null);
  const { say } = useContext(SaysCtx);
  const { busy, run } = useWrite();
  const hid = useId();
  // The ask's confirming pill takes focus when it opens.
  const askPill = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asked) askPill.current?.focus();
  }, [asked]);

  const go = (r: Row, act: Act) => {
    if (act !== "confirm" && (asked?.id !== r.id || asked.act !== act)) {
      say(null);
      return setAsked({ id: r.id, act });
    }
    run(async () => {
      const write =
        act === "confirm"
          ? event
            ? () => confirmEventSeat(host, event, r.id)
            : () => confirmSeat(host, r.id)
          : event
            ? () => endEventSeat(host, event, r.id, act === "withdraw")
            : () => endSeat(host, r.id, act === "withdraw");
      const a = await tryIt(write);
      setAsked(null);
      say(a.ok ? { ok: true, text: doneLine(list, act, r.who) } : { ok: false, text: a.message }, true);
    });
  };

  return (
    <section aria-labelledby={hid} className={styles.section}>
      <h2 id={hid} className={home.h2}>
        {title}
      </h2>
      {rows.length === 0 && empty && <p className={home.dim}>{empty}</p>}
      {rows.map((r) => {
        const ask = asked?.id === r.id ? asked.act : null;
        return (
          <div key={r.id} className={styles.row}>
            <span aria-hidden="true" data-invite={r.invite || undefined} className={styles.av}>
              {r.initials}
            </span>
            <span className={styles.text}>
              <span className={styles.name}>
                <Figs text={r.name} />
              </span>
              <span className={home.small}>
                <Figs text={r.line} />
              </span>
            </span>
            {(ask || r.acts.length > 0) && (
              <span className={styles.acts}>
                {ask ? (
                  <>
                    <span className={home.small}>{ask === "withdraw" ? WITHDRAW_ASK : ASK[list]}</span>
                    <button ref={askPill} type="button" aria-disabled={busy} aria-label={`${WORD[ask]} ${r.name}`} className={`${home.btn} ${home.glass} ${t.go}`} onClick={() => !busy && go(r, ask)}>
                      {WORD[ask]}
                    </button>
                    <button type="button" aria-label={`Cancel, keep ${r.name}`} className={`${home.btn} ${t.go}`} onClick={() => setAsked(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  r.acts.map((a) => (
                    <button
                      key={a}
                      type="button"
                      aria-disabled={busy}
                      aria-label={`${WORD[a]} ${a === "confirm" ? r.who : r.name}`}
                      className={`${home.btn} ${a === "confirm" ? home.glass : ""} ${t.go}`}
                      onClick={() => !busy && go(r, a)}
                    >
                      {WORD[a]}
                    </button>
                  ))
                )}
              </span>
            )}
            {under?.row === r.id && under.part}
          </div>
        );
      })}
    </section>
  );
}

// The pills that open the add form: one per role on an event's tab (Add Crew, Add Event lead); one with an As choice on
// a venue's Team (Add someone: Admin or Desk). With `h1` the pills sit beside the page's title, and the form under it.
export type Pill = { label: string; roles: Role[] };

export function Add({ host, event, pills, h1 }: { host: string; event?: string; pills: Pill[]; h1?: string }) {
  const [open, setOpen] = useState<Pill | null>(null);
  const [role, setRole] = useState<Role>("admin");
  const [to, setTo] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  const { say } = useContext(SaysCtx);
  const { busy, run } = useWrite();
  const fid = useId();

  const send = () =>
    run(async () => {
      const r = await tryIt(() => (event ? inviteToEvent(host, event, to, role) : invite(host, to, role)), "Couldn't send. Try again.");
      if (!r.ok) return setRefused(r.message);
      setOpen(null);
      setTo("");
      say({ ok: true, text: "Invite sent." }, true);
    });

  const buttons = !open && (
    <div className={`${styles.pills} ${h1 ? "" : styles.under}`}>
      {pills.map((p) => (
        <button
          key={p.label}
          type="button"
          className={`${home.btn} ${home.glass} ${t.go}`}
          onClick={() => {
            setOpen(p);
            setRole(p.roles[0]);
            setRefused(null);
            say(null);
          }}
        >
          {p.label}
        </button>
      ))}
    </div>
  );

  return (
    <>
      {h1 ? (
        <header className={styles.head}>
          <h1 className={ui.h1}>{h1}</h1>
          {buttons}
        </header>
      ) : (
        buttons
      )}
      {open && (
        <section aria-labelledby={`${fid}-h`} className={`${styles.form} ${h1 ? "" : styles.under}`}>
          <h2 id={`${fid}-h`} className={home.h2}>
            {open.label}
          </h2>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) send();
            }}
          >
            {open.roles.length > 1 && <Choices label="As" value={role} options={open.roles.map((r) => [r, ROLE_LABEL[r]] as const)} onPick={(v) => setRole(v as Role)} />}
            <div className={styles.field}>
              <label htmlFor={`${fid}-to`} className={styles.label}>
                Their phone or email
              </label>
              <input
                id={`${fid}-to`}
                type="text"
                autoComplete="off"
                autoFocus
                maxLength={254}
                placeholder="+91 98765 43210 or name@example.com"
                aria-describedby={`${fid}-note`}
                className={styles.input}
                value={to}
                onChange={(e) => {
                  setRefused(null);
                  setTo(e.target.value);
                }}
              />
            </div>
            <p id={`${fid}-note`} className={home.small}>
              <Figs text={ROLE_NOTE[role]} />
            </p>
            {refused && (
              <p role="alert" className={home.warn}>
                <Figs text={refused} />
              </p>
            )}
            <div className={styles.pills}>
              <button type="submit" aria-disabled={busy} className={`${home.btn} ${home.glass} ${t.go}`}>
                {busy ? "Sending…" : "Send invite"}
              </button>
              <button
                type="button"
                aria-disabled={busy}
                className={`${home.btn} ${t.go}`}
                onClick={() => {
                  if (busy) return; // a send in flight: its answer shows here
                  setOpen(null);
                  setTo("");
                  setRefused(null);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
