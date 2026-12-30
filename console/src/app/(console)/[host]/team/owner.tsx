"use client";

import {
  askNote, confirmOwner, HAND_NOTE, type HostOwnership, type HostStatus, type OwnerCode, ownerCant, type OwnerDoes, type OwnerGot, ownerView, OWNER_WHYS, type OwnerWhy, type OwnerWrite,
  type Security, sendOwner,
} from "@orbit/contract";
import Link from "next/link";
import { type ReactNode, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { sentTo, type Via } from "../../../../account";
import { ownerDone, ownerNotice, ownerSent, WHYS, yoursLine } from "../../../../owner";
import { Alert, Code, useTurnstile } from "../../../login/form";
import { confirmFresh, sendFreshCode } from "../../account/actions";
import { tryIt, useWrite } from "../events/[id]/edit/try";
import { Figs } from "../figs";
import home from "../home.module.css";
import t from "../today.module.css";
import { changeOwner } from "./actions";
import { SaysCtx } from "./people";
import styles from "./team.module.css";

// Changing the host's owner on Team (EVENT27; ConsoleOwner, ConsoleOwnerStop, Take 31): what waits on the reader over the
// lists (Notice), and Hand over or Ask to be the owner on the owner's row, in place (OwnerPart). The steps are Event
// Partner's sheet's (host/src/launch/ownerSheet.tsx). One that takes the host needs a sign-in or a code under 10 minutes
// old: the page read whether there is one (`ways.fresh`), and the API says so again. Stopping one never asks.

export type Owning = { host: string; name: string; o: HostOwnership; owner: boolean; now: number; ways: Pick<Security, "phone" | "email" | "fresh" | "heldUntil"> | null; turnstile?: string };
const FAILED = "Couldn't do that. Try again.";
const NO_WAYS = "Your account didn't load. Reload to try again.";
const button = `${home.btn} ${home.glass} ${t.go}`;

// A step, and the code it may need first (the contract's sendOwner and confirmOwner). `landed` runs once it's done; the page
// has read again by then. `back()`: once after the code step closed with its step not sent, when its place takes focus.
function useOwner({ host, o, owner, ways }: Owning, take: () => Promise<string | undefined>, landed?: (w: OwnerWrite, now: HostOwnership) => void) {
  const [code, setCode] = useState<OwnerCode | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { say } = useContext(SaysCtx);
  const { busy, run } = useWrite();
  const tried = useRef({ emailed: false });
  const returning = useRef(false);

  const sendCode = async (via: Via) => {
    const r = await tryIt(async () => sendFreshCode(via, await take()), FAILED);
    return r.ok ? { ok: true as const, wait: r.wait ?? 30 } : { ok: false as const, message: r.message };
  };
  const does = (): OwnerDoes => ({
    write: async (w) => {
      const r = await tryIt(() => changeOwner(host, w), FAILED);
      return r.ok ? { ok: true, now: r.o } : { ok: false, error: "code" in r ? r.code : undefined, message: r.message };
    },
    ways: async () => (ways ? { ok: true, ways } : { ok: false, message: NO_WAYS }),
    sendCode,
    confirm: async (via, digits) => tryIt(() => confirmFresh(via, digits), FAILED),
    tried: tried.current,
  });
  const go = (w: OwnerWrite, got: () => Promise<OwnerGot>) =>
    run(async () => {
      setSaid(null);
      const g = await got();
      if (g.at === "wrong") return setSaid(g.said);
      if (g.at === "code") {
        setCode(g.code);
        return setSaid(g.said);
      }
      if (g.at === "stuck") {
        returning.current = !!code;
        setCode(null);
        return setSaid(g.said);
      }
      setCode(null);
      // Said on the page's own line, as what was here may be gone.
      if (g.at === "refused") return say({ ok: false, text: g.said }, true);
      say(w.does === "accept" ? null : { ok: true, text: ownerDone(w, o, g.now, owner, Date.now()) }, true);
      landed?.(w, g.now);
    });
  // Fresh, or nothing that needs it: at once. Else the code first, as the button says.
  const start = (w: OwnerWrite) => go(w, () => sendOwner(w, does(), w.does !== "stop" && !ways?.fresh));
  const confirm = (digits: string) => code && go(code.for, () => confirmOwner(code, digits, does()));
  const resend = (setLeft: (s: number) => void) =>
    run(async () => {
      if (!code) return;
      setSaid(null);
      const r = await sendCode(code.via);
      if (r.ok) setLeft(r.wait);
      else setSaid(r.message);
    });
  const drop = () => {
    setCode(null);
    setSaid(null);
    tried.current.emailed = false;
  };
  const cancel = () => {
    returning.current = true;
    drop();
  };
  const back = () => {
    const was = returning.current;
    returning.current = false;
    return was;
  };
  return { code, said, busy, start, confirm, resend, drop, cancel, back };
}

const GO: Record<OwnerWrite["does"], string> = { offer: "Hand over", ask: "Ask Orbit", accept: "Accept", stop: "Stop it" };
function CodeStep({ step, ways, onCancel }: { step: ReturnType<typeof useOwner>; ways: Owning["ways"]; onCancel: () => void }) {
  const { code, busy, said } = step;
  if (!code) return null;
  return (
    <div className={styles.code}>
      <div className={styles.text}>
        <h3 className={home.h2}>Confirm it’s you</h3>
        <span className={home.small}>
          <Figs text={sentTo(code.via, ways ?? { phone: null, email: null })} />
        </span>
      </div>
      <Code key={code.via} phone={code.via === "phone"} wait={code.wait} busy={busy} alert={<Alert error={said} />} onCode={step.confirm} onResend={step.resend} onChange={onCancel} back="Cancel" go={GO[code.for.does]} />
    </div>
  );
}

// What waits on the reader: an offer to accept or turn down, or another Admin's ask to stop. Accepted, it says so where it
// stood, with the agreement to sign. Always mounted, as what it says last outlives the change.
export function Notice(p: Owning & { venue: boolean }) {
  const { host, name, o, owner, now, ways, venue } = p;
  const [yours, setYours] = useState<HostOwnership | null>(null);
  const notice = ownerNotice(o, name);
  const check = useTurnstile(notice?.view === "offer" ? p.turnstile : undefined);
  const step = useOwner(p, check.take, (w, after) => w.does === "accept" && setYours(after));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (yours) box.current?.focus();
  }, [yours]);
  const accept = useRef<HTMLButtonElement>(null);
  const { code: asking, back } = step;
  useEffect(() => {
    if (!asking && back()) accept.current?.focus();
  }, [asking, back]);
  // Leaving the page hides it (cacheComponents keeps it alive): a return starts from where the change stands.
  const { drop } = step;
  const reset = useRef(drop);
  useEffect(() => {
    reset.current = drop;
  });
  useLayoutEffect(
    () => () => {
      setYours(null);
      reset.current();
    },
    [],
  );

  const shown = yours ? { title: `${name} is yours`, line: yoursLine(yours, venue, now) } : notice;
  if (!shown) return check.widget;
  const { busy, said, code } = step;
  return (
    <section aria-label={shown.title} className={styles.form}>
      <div ref={box} tabIndex={-1} role="status" className={styles.notice}>
        <div className={styles.text}>
          <h2 className={home.h2}>{shown.title}</h2>
          <span className={home.dim}>
            <Figs text={shown.line} />
          </span>
          {said && !code && (
            <span role="alert" className={home.warn}>
              <Figs text={said} />
            </span>
          )}
        </div>
        {yours ? (
          !venue && (
            <Link href={`/${host}/money/agreement`} className={button}>
              Sign the agreement
            </Link>
          )
        ) : notice?.view === "stop" ? (
          <button type="button" aria-disabled={busy} className={button} onClick={() => !busy && step.start({ does: "stop" })}>
            {owner ? "Stay the owner" : "Stop it"}
          </button>
        ) : (
          !code && (
            <span className={styles.pills}>
              <button type="button" aria-disabled={busy} className={`${home.btn} ${t.go}`} onClick={() => !busy && step.start({ does: "stop" })}>
                No thanks
              </button>
              <button ref={accept} type="button" aria-disabled={busy} className={button} onClick={() => !busy && step.start({ does: "accept" })}>
                Accept
              </button>
            </span>
          )
        )}
      </div>
      {!yours && <CodeStep step={step} ways={ways} onCancel={step.cancel} />}
      {check.widget}
    </section>
  );
}

// On the owner's row: its button at the right, then what it opened under the name (or what the reader sent, waiting).
// `others`: Admins of the host besides the reader. `ownerName`: whose row it is.
export function OwnerPart(p: Owning & { status: HostStatus; others: number; ownerName: string | null }) {
  const { o, owner, now, ways, status, others, ownerName } = p;
  const view = ownerView(o, owner);
  const starts = view === "hand" || view === "ask";
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [why, setWhy] = useState<OwnerWhy>(OWNER_WHYS[1]);
  const check = useTurnstile(starts ? p.turnstile : undefined);
  const close = () => {
    setOpen(false);
    step.drop();
  };
  const step = useOwner(p, check.take, () => setOpen(false));
  const { busy, code, said, drop, back } = step;
  const id = useId();
  // Focus follows the panel: into it when it opens (or the code is cancelled), back on its button once it's shut by hand.
  const field = useRef<HTMLSelectElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const shut = useRef(false);
  useEffect(() => {
    if (open) (field.current ?? line.current)?.focus();
    else if (shut.current) pill.current?.focus();
    shut.current = false;
  }, [open]);
  useEffect(() => {
    if (!code && back()) (field.current ?? line.current)?.focus();
  }, [code, back]);
  const reset = useRef(drop);
  useEffect(() => {
    reset.current = drop;
  });
  useLayoutEffect(
    () => () => {
      setOpen(false);
      reset.current();
    },
    [],
  );

  const cant = starts ? ownerCant(o, { owner, status, others }, now) : null;
  const sent = ownerSent(o);
  const picked = o.admins.some((a) => a.id === to) ? to : (o.admins[0]?.id ?? "");
  const label = view === "hand" ? "Hand over" : "Ask to be the owner";
  const notNow = (word: string) => (
    <button
      type="button"
      aria-disabled={busy}
      className={`${home.btn} ${t.go}`}
      onClick={() => {
        if (busy) return;
        shut.current = true;
        close();
      }}
    >
      {word}
    </button>
  );
  const alert = said && !code && (
    <span role="alert" className={home.warn}>
      <Figs text={said} />
    </span>
  );

  let panel: ReactNode = null;
  if (sent)
    panel = (
      <span className={styles.waits}>
        <span role="status" className={styles.text}>
          <span>
            <Figs text={sent} />
          </span>
          {alert}
        </span>
        <button type="button" aria-disabled={busy} className={button} onClick={() => !busy && step.start({ does: "stop" })}>
          Withdraw
        </button>
      </span>
    );
  else if (starts && open)
    panel = code ? (
      <CodeStep step={step} ways={ways} onCancel={step.cancel} />
    ) : cant ? (
      <>
        <span ref={line} tabIndex={-1} className={home.dim}>
          <Figs text={cant} />
        </span>
        {alert}
        <span className={styles.pills}>{notNow("Close")}</span>
      </>
    ) : (
      <form
        className={styles.hand}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) step.start(view === "hand" ? { does: "offer", to: picked } : { does: "ask", why });
        }}
      >
        <label htmlFor={`${id}-pick`} className={styles.label}>
          {view === "hand" ? "New owner" : `Why isn’t ${ownerName ?? "the owner"} doing this?`}
        </label>
        {view === "hand" ? (
          <select ref={field} id={`${id}-pick`} aria-describedby={`${id}-note`} className={styles.input} value={picked} onChange={(e) => setTo(e.target.value)}>
            {o.admins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name ?? "No name yet"}
              </option>
            ))}
          </select>
        ) : (
          <select ref={field} id={`${id}-pick`} aria-describedby={`${id}-note`} className={styles.input} value={why} onChange={(e) => setWhy(e.target.value as OwnerWhy)}>
            {WHYS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        )}
        <span id={`${id}-note`} className={home.dim}>
          <Figs text={view === "hand" ? HAND_NOTE : askNote(ownerName, others - 1)} />
        </span>
        {alert}
        <span className={styles.pills}>
          <button type="submit" aria-disabled={busy} className={button}>
            {ways?.fresh ? (view === "hand" ? "Hand over" : "Ask Orbit") : "Send me a code"}
          </button>
          {notNow("Not now")}
        </span>
      </form>
    );

  return (
    <>
      {starts && !open && (
        <span className={styles.acts}>
          <button ref={pill} type="button" className={button} onClick={() => setOpen(true)}>
            {label}
          </button>
        </span>
      )}
      {panel && <div className={styles.panel}>{panel}</div>}
      {check.widget}
    </>
  );
}
