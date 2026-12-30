"use client";

import { ADULT, ageOn, readContact, readPhone } from "@orbit/contract";
import { unstable_rethrow, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Band } from "../../(home)/band";
import { Mono } from "../../(home)/detail";
import { useTurnstile } from "../../turnstile";
import { addEmail, confirm, keepAccount, type Next, type Outcome, type Question, resendCode, sendCode, signUp, verifyCode } from "./actions";
import styles from "./login.module.css";
import { Scan } from "./scan";
import { DELETED, longDay, said, sentTo, showPhone } from "./words";

// The app's sign-in steps (app/src/app/login.tsx), as the Console runs them (console/src/app/login/form.tsx), drawn in
// the Home look (plan F53 W38; boards Login, LoginCode, LoginPhone, Take 1 and State 1, 16 Dec 2026; W39 LoginWhose,
// LoginAbout, LoginYoung, LoginLink, LoginKeep, States 2–5): each step's title and line on the band, its form in one
// column under it. The send button names WhatsApp or email, the code is six round cells, +91 sits in the WhatsApp field,
// and "Is this you?" shows a monogram. One field takes a phone number or an email, and the API says which step comes
// next: new people add a WhatsApp number if they started by email, then About you. Google, Apple and passkeys stay in
// the app.

type Step = { at: "start" } | Next | Question;

const none = () => () => {};
const today = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now); // "2026-12-06", in India

export function LoginForm({ turnstile, scan }: { turnstile?: string; scan: boolean }) {
  const check = useTurnstile(turnstile);
  return (
    <>
      <Steps take={check.take} scan={scan} />
      {check.widget}
    </>
  );
}

function Steps({ take, scan }: { take: () => Promise<string | undefined>; scan: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/account";
  // The day their account goes, when Delete on the account page just sent them here (none while the server renders).
  const deleted = useSyncExternalStore(none, () => sessionStorage.getItem(DELETED), () => null);
  const [step, go] = useState<Step>({ at: "start" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useSend(setError);
  const later = useRef<Question[]>([]); // the questions after signing in still to ask
  const goTo = useRef("/account"); // where to go once they're answered (the server checked it)

  // Next keeps a page it leaves alive and hidden (React's Activity), so coming back to sign in would open on the last
  // visit's step: a question, or "Is this you?" with a spent ticket. Hidden, it starts over.
  useLayoutEffect(
    () => () => {
      go({ at: "start" });
      setError(null);
      later.current = [];
    },
    [],
  );

  const show = (s: Step) => {
    setError(null);
    go(s);
  };
  // The questions after signing in, one by one, then where they were going.
  const advance = () => {
    const q = later.current.shift();
    if (q) show(q);
    else router.replace(goTo.current);
  };

  // One request at a time (the buttons are busy meanwhile). Signed in with nothing to ask, the action itself goes on.
  const run = (request: () => Promise<Outcome>, then?: (o: Outcome) => void) =>
    start(async () => {
      const o = await request();
      if (o.error) {
        // A step that took too long can't be finished: start again, with the API's word why. Not at the questions after
        // signing in: they're signed in by then, and Not now still goes on.
        if (o.expired && step.at !== "link" && step.at !== "keep") go({ at: "start" });
        setError(o.error);
        return;
      }
      if (o.questions) {
        later.current = [...o.questions];
        goTo.current = o.go ?? "/account";
        return advance();
      }
      if (o.next) return show(o.next);
      then?.(o);
    });

  const send = (to: string, signup?: string) => {
    sessionStorage.removeItem(DELETED); // said once
    run(async () => sendCode(to, signup, await take()));
  };
  const alert = <Alert error={error} />;

  switch (step.at) {
    case "start":
      return (
        <Screen
          title="Sign in or sign up"
          note={
            deleted && !Number.isNaN(Date.parse(deleted)) ? (
              <>
                Your account will be deleted on <span className={styles.day}>{longDay(deleted)}</span>.
                <br />
                Sign in before then to keep it.
              </>
            ) : (
              HELLO
            )
          }
        >
          <div className={scan ? styles.ways : undefined}>
            <Start busy={busy} alert={alert} onContact={(to) => send(to)} />
            {/* Held while a code is being sent; gone once there's another step */}
            {scan && <Scan next={next} paused={busy} onOutcome={(o) => run(async () => o)} />}
          </div>
        </Screen>
      );
    case "code":
      return (
        <Screen
          title="Enter the code"
          note={
            step.to.startsWith("+") ? (
              <>
                On WhatsApp to <span className="num">{showPhone(step.to)}</span>
              </>
            ) : (
              sentTo(step.to)
            )
          }
        >
          <Code
            key={step.to}
            wait={step.wait}
            busy={busy}
            alert={alert}
            onCode={(code) => run(() => verifyCode(step.to, code, step.signup, next))}
            onResend={(setLeft) =>
              start(async () => {
                const o = await resendCode(step.to, await take());
                setError(o.error ?? null);
                if (o.retryIn !== undefined) setLeft(o.retryIn);
              })
            }
            other={
              <button type="button" className={styles.text} onClick={() => show(step.signup ? { at: "phone", signup: step.signup } : { at: "start" })}>
                {step.to.startsWith("+") ? "Change number" : "Use a different email"}
              </button>
            }
          />
        </Screen>
      );
    case "phone":
      return (
        <Screen title="Your WhatsApp number" note="Every Orbit account has one. We’ll send it a code." pretty>
          <Phone busy={busy} alert={alert} onPhone={(e164) => send(e164, step.signup)} />
        </Screen>
      );
    case "whose":
      return (
        <Screen title="Is this you?">
          <Choice
            yes="Yes, sign in"
            no="Not me, start fresh"
            busy={busy}
            alert={alert}
            onYes={() => run(() => confirm(step.ticket, true, next))}
            onNo={() => run(() => confirm(step.ticket, false, next))}
          >
            <div className={styles.who}>
              <Mono name={step.name.trim().charAt(0)} round size={64} />
              <p>
                <strong>{step.name}</strong>
                <span>On Orbit since {step.since}</span>
              </p>
            </div>
            <p className={styles.hint}>Numbers change hands. If this isn’t your account, start fresh.</p>
          </Choice>
        </Screen>
      );
    case "about":
      return (
        <Screen title="About you">
          <About name={step.name} busy={busy} alert={alert} onDone={(name, dob) => run(() => signUp(step.signup, name, dob, next))} />
        </Screen>
      );
    // Both questions come after signing in: Not now still goes on, signed in.
    case "link":
      return (
        <Screen title="Add this email to your account?" note="Your number is already on Orbit.">
          <Choice yes="Add email" no="Not now" busy={busy} alert={alert} onYes={() => run(() => addEmail(step.token), advance)} onNo={advance}>
            <p className={styles.value}>{step.email}</p>
          </Choice>
        </Screen>
      );
    case "keep":
      return (
        <Screen
          title="Keep your account?"
          note={
            <>
              It’s set to be deleted on <span className={styles.day}>{longDay(step.due)}</span>.
            </>
          }
        >
          <Choice yes="Keep my account" no="Not now" busy={busy} alert={alert} onYes={() => run(keepAccount, advance)} onNo={advance} />
        </Screen>
      );
  }
}

const HELLO = "One account for the Orbit app and this site. We’ll send you a code.";

// A step's title and the line under it, on the band.
function Top({ title, note, pretty }: { title: string; note?: ReactNode; pretty?: boolean }) {
  return (
    <Band title={title} className={styles.top}>
      {note && <p className={pretty ? `${styles.note} ${styles.pretty}` : styles.note}>{note}</p>}
    </Band>
  );
}

// The first step's band, drawn before the form arrives (the page's Suspense fallback).
export function Opening() {
  return <Top title="Sign in or sign up" note={HELLO} />;
}

// Each step: its band, then its form in one column on Charcoal.
function Screen({ children, ...top }: { title: string; note?: ReactNode; pretty?: boolean; children: ReactNode }) {
  return (
    <>
      <Top {...top} />
      <div className={styles.body}>{children}</div>
    </>
  );
}

// Every step's form says method="post": sent before the page is ready, a form falls back to the browser's own submit,
// and a GET would put the typed phone or email in the address, Caddy's access log and the browser's history.
const submit = (then: (form: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  then(new FormData(e.currentTarget));
};

function Start({ busy, alert, onContact }: { busy: boolean; alert: ReactNode; onContact: (to: string) => void }) {
  const [text, setText] = useState("");
  const read = readContact(text);
  const contact = read && read !== "abroad" ? read : null;
  return (
    <form method="post" aria-busy={busy || undefined} className={styles.form} onSubmit={submit(() => contact && onContact(contact.kind === "phone" ? contact.e164 : contact.email))}>
      <label className={styles.label}>
        Phone number or email
        <input
          className={styles.input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="98765 43210 or you@example.com"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
        />
      </label>
      {read === "abroad" && <p className={styles.line}>Orbit takes Indian (+91) numbers only.</p>}
      {alert}
      <div className={styles.buttons}>
        <button className="button" disabled={!contact || busy}>
          {contact?.kind === "phone" ? "Send code on WhatsApp" : contact?.kind === "email" ? "Send code by email" : "Continue"}
        </button>
      </div>
    </form>
  );
}

// One request at a time, busy meanwhile. A request that throws (offline, or the server fell over) says so in the alert
// rather than Next's error screen; Next's own redirect, thrown the same way, goes on through.
export function useSend(setError: (e: string) => void) {
  const [busy, start] = useTransition();
  const send = (job: () => Promise<unknown>) =>
    start(async () => {
      try {
        await job();
      } catch (e) {
        unstable_rethrow(e);
        console.error(e);
        setError("Can’t reach Orbit right now. Check your connection and try again.");
      }
    });
  return [busy, send] as const;
}

// The 6-digit code in six cells: one real field under them, so typing, pasting and the browser's offer all work. Filling
// the sixth digit sends it. A new code waits out the API's resend time, counted down on its word. `other` is the word
// beside that (sign-in's Change number); the account page's "Confirm it's you" passes Cancel.
export function Code({
  wait,
  busy,
  alert,
  onCode,
  onResend,
  other,
}: {
  wait: number;
  busy: boolean;
  alert: ReactNode;
  onCode: (code: string) => void;
  onResend: (setLeft: (s: number) => void) => void;
  other?: ReactNode;
}) {
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(wait);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <form method="post" aria-busy={busy || undefined} className={styles.form} onSubmit={submit(() => !busy && /^\d{6}$/.test(code) && onCode(code))}>
      <div className={styles.cells}>
        <input
          name="code"
          aria-label="6-digit code"
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            if (v.length === 6 && !busy) onCode(v);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          autoFocus
        />
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`num ${styles.cell}`} data-at={i === Math.min(code.length, 5) || undefined} aria-hidden="true">
            {code[i]}
          </span>
        ))}
      </div>
      {alert}
      <div className={styles.buttons}>
        <button className="button" disabled={busy || code.length < 6}>
          Continue
        </button>
        <div className={styles.more}>
          <button type="button" className={styles.text} disabled={busy || left > 0} onClick={() => onResend(setLeft)}>
            {left > 0 ? (
              <>
                Send a new code in <span className="num">{left}s</span>
              </>
            ) : (
              "Send a new code"
            )}
          </button>
          {other}
        </div>
      </div>
    </form>
  );
}

function Phone({ busy, alert, onPhone }: { busy: boolean; alert: ReactNode; onPhone: (e164: string) => void }) {
  const [text, setText] = useState("");
  const read = readPhone(text);
  const e164 = read && read !== "abroad" ? read : null;
  return (
    <form method="post" aria-busy={busy || undefined} className={styles.form} onSubmit={submit(() => e164 && onPhone(e164))}>
      <label className={styles.label}>
        WhatsApp number
        <span className={styles.phone}>
          <span aria-hidden="true">+91</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="98765 43210"
            inputMode="tel"
            autoComplete="tel-national"
            required
            autoFocus
          />
        </span>
      </label>
      {read === "abroad" && <p className={styles.line}>Orbit takes Indian (+91) numbers only.</p>}
      {alert}
      <div className={styles.buttons}>
        <button className="button" disabled={!e164 || busy}>
          Send code on WhatsApp
        </button>
      </div>
    </form>
  );
}

// About you, the last sign-up step: Continue makes the account. The date can't be changed afterwards except by support,
// so the age shows back under it. Under 18, no account: a host can add them as a guest (User doc, decision 5).
function About({ name: given, busy, alert, onDone }: { name: string | null; busy: boolean; alert: ReactNode; onDone: (name: string, dob: string) => void }) {
  const [name, setName] = useState(given ?? "");
  const [dob, setDob] = useState("");
  const [now] = useState(() => Date.now()); // the step's moment, read once
  const max = today(now);
  const age = /^\d{4}-\d{2}-\d{2}$/.test(dob) && dob >= "1900-01-01" && dob <= max ? ageOn(dob, now) : null;
  const ok = !!name.trim() && age !== null && age >= ADULT;
  return (
    <form method="post" aria-busy={busy || undefined} className={styles.form} onSubmit={submit(() => ok && onDone(name.trim(), dob))}>
      <label className={styles.label}>
        Name
        <input
          className={styles.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your full name"
          autoComplete="name"
          maxLength={100}
          required
          autoFocus
        />
      </label>
      {/* The age under the date, outside its label so it isn't the field's name */}
      <div className={styles.date}>
        <label className={styles.label}>
          Date of birth
          <input className={styles.input} type="date" value={dob} onChange={(e) => setDob(e.target.value)} min="1900-01-01" max={max} autoComplete="bday" required />
        </label>
        {age !== null && (
          <p className={styles.age}>
            {age < ADULT ? (
              <>
                Orbit is for people <span className="num">18</span> and over. A host can still add you to their event as a guest.
              </>
            ) : (
              <>
                You’re <span className="num">{age}</span>
              </>
            )}
          </p>
        )}
      </div>
      <div className={styles.end}>
        <p className={styles.terms}>
          By continuing you agree to the{" "}
          {/* A new tab: the step's token lives only on this page. */}
          <a href="/terms" target="_blank">
            Terms
          </a>{" "}
          and{" "}
          <a href="/privacy" target="_blank">
            Privacy&nbsp;Policy
          </a>
          .
        </p>
        {alert}
        <div className={styles.buttons}>
          <button className="button" disabled={!ok || busy}>
            Create account
          </button>
        </div>
      </div>
    </form>
  );
}

// A two-answer question: "Is this you?", and the questions after signing in.
function Choice({
  yes,
  no,
  busy,
  alert,
  onYes,
  onNo,
  children,
}: {
  yes: string;
  no: string;
  busy: boolean;
  alert: ReactNode;
  onYes: () => void;
  onNo: () => void;
  children?: ReactNode;
}) {
  return (
    <form method="post" aria-busy={busy || undefined} className={styles.form} onSubmit={submit(onYes)}>
      {children}
      {alert}
      <div className={styles.buttons}>
        <button className="button" disabled={busy}>
          {yes}
        </button>
        <button type="button" className={styles.text} disabled={busy} onClick={onNo}>
          {no}
        </button>
      </div>
    </form>
  );
}

// What went wrong, just above the step's buttons, as Book's status line (W29): the first sentence bold, the rest quiet
// under it, no error colour (W40). Every message is Orbit's own (the API's, session.ts's, this file's), so curly applies,
// except a suspension's reason, staff-typed in HQ, which said() keeps as sent.
export function Alert({ error }: { error: string | null }) {
  if (!error) return null;
  const [bold, quiet] = said(error);
  return (
    <div role="alert" className={styles.alert}>
      <p className={styles.bold}>{bold}</p>
      {quiet && <p className={styles.quiet}>{quiet}</p>}
    </div>
  );
}
