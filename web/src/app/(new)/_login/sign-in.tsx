"use client";

import { CONTACT, readContact, readPhone } from "@orbit/contract";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, Suspense, use, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { initials } from "../../format";
import { useTurnstile } from "../../turnstile";
import { DELETED, longDay, PAYING, payingAt, showPhone } from "../../words";
import glass from "../_shell/glass.module.css";
import { forgetTickets } from "../_ticket/forget";
import { addEmail, confirm, keepAccount, type Next, type Outcome, type Question, resendCode, sendCode, signOut, signUp, verifyCode } from "./actions";
import { Born, Line, Person, Still } from "./field";
import { ASK, ASK_SHORT, atOf, backTo, bornSays, CARRY_ON, onwards, type Refusal, type Says, saysOf, type Shut, shutOf, sinceLine, welcome } from "./rules";
import { Scan } from "./scan";
import s from "./sign-in.module.css";
import { useSend } from "./use-send";

// Sign-in (docs/design/website/login/): one big field that never moves. Each thing is asked and answered in it, and the
// question turns into the answer; what's said of it stands under it. The steps are the app's (app/src/app/login.tsx), and
// the API says which comes next (actions.ts). The name and the date of birth are asked one at a time, and sent together.

type Step =
  | { at: "start" }
  | Exclude<Next, { at: "about" }>
  | { at: "name" | "born"; signup: string }
  | Question
  | { at: "in" } // signed in, with nothing more to ask
  | { at: "shut"; used: string; shut: Shut }; // an account that can't be signed in to

const BLANK = { contact: "", number: "", code: "", name: "", dob: "" };
const NO_DATE = { bad: false, left: false };
const HINT = "We’ll send you a code. If you’re new, it makes your account too.";
const STAYS = 1380; // the field lights up in 380 ms, then stays a second
const SHAKES = 320;
const write = (about: string) => `mailto:${CONTACT}?subject=${encodeURIComponent(about)}`;

// What this tab was told before it came here, never the address: anyone could put it in a link.
const none = () => () => {};
const useNote = (read: () => string | null) => useSyncExternalStore(none, read, () => null);
const deletedOn = () => sessionStorage.getItem(DELETED);
const payingFor = () => payingAt(sessionStorage.getItem(PAYING), Date.now());

/** Seconds left, counted down to a moment, so a phone that was in WhatsApp meanwhile comes back to the right number. */
function useCount() {
  const [until, setUntil] = useState(0);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => {
      const n = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(n);
      if (!n) clearInterval(t);
    }, 500);
    return () => clearInterval(t);
  }, [until]);
  const count = useCallback((seconds: number) => {
    setLeft(seconds);
    setUntil(seconds > 0 ? Date.now() + seconds * 1000 : 0);
  }, []);
  return [left, count] as const;
}

/** A title that waits for a read: the plainest one stands till then. */
const Late = ({ title }: { title: Promise<string> }) => use(title);

/** A way on, in words. `busy`: a request is running, so it waits, looking as it did. */
function Way({ off, busy, press, className = "", children }: { off?: boolean; busy: boolean; press: () => void; className?: string; children: ReactNode }) {
  return (
    <button type="button" className={`${glass.word} ${className}`} disabled={off} aria-disabled={busy || undefined} onClick={() => !busy && press()}>
      {children}
    </button>
  );
}

type Main = { label: string; spoken?: string; off?: boolean; press: () => void };
type Props = {
  next: string;
  title: string | Promise<string>; // what they came for
  done: string; // said once they're in
  turnstile?: string;
  scan: boolean;
  children: ReactNode; // its photo and its words (came.tsx)
};

export function SignIn({ next, title, done, turnstile, scan, children }: Props) {
  const router = useRouter();
  const { take, widget, asking } = useTurnstile(turnstile, "dark");
  const deleted = useNote(deletedOn); // the day their account goes, when Delete on the account page just sent them here
  const paying = useNote(payingFor) === next; // their payment was being confirmed when they were sent here
  const [step, setStep] = useState<Step>({ at: "start" });
  const [typed, setTyped] = useState(BLANK);
  const [heard, setHeard] = useState<Says | null>(null); // what the last answer says
  const [waiting, setWaiting] = useState(false); // the field waits, with no ring, until it's tapped
  const [wrong, setWrong] = useState(""); // a refused code, on its way out
  const [left, setLeft] = useCount(); // until a new code can be asked for
  const [held, setHeld] = useCount(); // until Send comes back, while a lot of codes are going out
  const [turn, setTurn] = useState(0); // how many questions so far, for how the field moves
  const [gone, setGone] = useState(""); // the last answer, rising out of the field
  const [date, setDate] = useState(NO_DATE); // what the date field says of what's typed in it
  const [now, setNow] = useState(0); // the step's moment
  const [who, setWho] = useState<Outcome["me"]>();
  const [doing, setDoing] = useState<"send" | "check" | "other">("other");
  const [anew, setAnew] = useState(0); // new codes sent: each gives the field its cursor back
  const [later, setLater] = useState<Question[]>([]); // the questions after signing in still to ask
  const [onTo, setOnTo] = useState("/account"); // where to go once they're answered: only ever what the server said
  const [sent, setSent] = useState(""); // where this sign-in's code went
  const field = useRef<HTMLInputElement>(null);
  const birthday = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const typing = step.at === "start" || step.at === "code" || step.at === "phone" || step.at === "name" || step.at === "born";
  const contact = readContact(typed.contact);
  const known = contact && contact !== "abroad" ? contact : null;
  const number = readPhone(typed.number);
  const born = bornSays(typed.dob, date.bad, date.left, now);

  // Next keeps a page it leaves alive and hidden (React's Activity), so coming back to sign in would open on the last
  // visit's step: a question, or "Is this you?" with a spent ticket. Hidden, it starts over, with nothing typed.
  useLayoutEffect(
    () => () => {
      setStep({ at: "start" });
      setTyped(BLANK);
      setHeard(null);
      setWaiting(false);
      setWrong("");
      setLeft(0);
      setHeld(0);
      setTurn(0);
      setGone("");
      setDate(NO_DATE);
      setWho(undefined);
      setLater([]);
      setSent("");
    },
    [setLeft, setHeld],
  );

  // The cursor goes with the question: to the field when it can be typed in, else to the title, so an Enter meant for the
  // code never answers "Is this you?". Before paint, so a phone's keyboard stays up from one question to the next.
  useLayoutEffect(() => {
    const to = !typing || waiting ? heading : step.at === "born" ? birthday : field;
    to.current?.focus({ preventScroll: true });
  }, [step, heard, waiting, typing, anew]);

  // Typed before the page was ready: the field has it, and nobody told the page.
  useEffect(() => {
    const early = field.current?.value;
    if (early) setTyped((t) => (t.contact ? t : { ...t, contact: early }));
  }, []);

  // A refused code shakes its head, then goes.
  useEffect(() => {
    if (!wrong) return;
    const t = setTimeout(() => setWrong(""), SHAKES);
    return () => clearTimeout(t);
  }, [wrong]);

  // Signed in, and nothing more to ask: their name, for a second, then on.
  useEffect(() => {
    if (step.at !== "in") return;
    const t = setTimeout(() => router.replace(onTo), STAYS);
    return () => clearTimeout(t);
  }, [step.at, onTo, router]);

  // ---------- From one step to the next ----------

  const hear = (x: Says | null) => {
    setHeard(x);
    setWaiting(!!x?.still);
    if (x?.wait) setHeld(x.wait);
  };
  const show = (to: Step, x: Says | null = null) => {
    setGone(step.at === "start" ? typed.contact : step.at === "phone" ? typed.number : step.at === "name" ? typed.name : "");
    setTurn((n) => n + 1);
    setDate(NO_DATE);
    setNow(Date.now());
    setStep(to);
    hear(x);
  };
  /** Back to the first question, with nothing typed. */
  const restart = (x: Says | null = null) => {
    show({ at: "start" }, x);
    setTyped(BLANK);
    setSent("");
  };

  /** `newCode`: it was for a new code, and the last one may still work. */
  const refused = (r: Refusal, newCode = false) => {
    const shut = shutOf(r, Date.now());
    if (shut && sent) return show({ at: "shut", used: sent, shut });
    const signup = step.at === "code" || step.at === "phone" || step.at === "name" || step.at === "born" ? step.signup : undefined;
    const at = atOf(step.at, !!signup);
    const by = (step.at === "start" ? known?.kind : step.at === "code" && !step.to.startsWith("+") ? "email" : null) ?? "phone";
    const back = backTo(r, at, !!signup);
    if (back === "start") return restart(saysOf(r, "start", by));
    const says = saysOf(r, at, by, newCode);
    if (back && signup) return show({ at: back, signup }, says);
    // A code the API read is used up, or wrong: out it goes. Not when nobody answered: it's sent again as it is
    if (step.at === "code" && !newCode && says.act !== "again") setTyped((t) => ({ ...t, code: "" }));
    hear(says);
  };
  const [busy, start, drop] = useSend((error, code) => refused({ error, code }));

  // The questions after signing in, one by one, then their name, and on.
  const advance = ([q, ...more] = later) => {
    setLater(more);
    show(q ?? { at: "in" });
  };

  const answered = (o: Outcome) => {
    if (o.error) return refused({ ...o, error: o.error });
    // Said once, both: they were for getting here
    if (o.questions || o.next) {
      sessionStorage.removeItem(DELETED);
      sessionStorage.removeItem(PAYING);
    }
    if (o.questions) {
      void forgetTickets(); // whoever was here before kept those (_ticket/keep.ts)
      drop(); // signed in by a scan while a code was being sent: its answer would take them back
      setOnTo(onwards(o.go));
      setWho(o.me);
      return advance(o.questions);
    }
    if (!o.next) return;
    if (o.next.at === "about") {
      const { signup, name } = o.next;
      setTyped((t) => ({ ...t, name: name ?? "", dob: "" }));
      return show({ at: "name", signup });
    }
    if (o.next.at === "code") {
      setSent(o.next.to);
      setLeft(o.next.wait);
    }
    setTyped((t) => ({ ...t, code: "" }));
    show(o.next);
  };

  // One request at a time. The field keeps the cursor meanwhile, and what's in it waits.
  const run = (what: typeof doing, request: () => Promise<Outcome>, then: (o: Outcome) => void = answered, newCode = false) => {
    if (busy) return;
    setDoing(what);
    hear(null);
    // Signed in after they'd closed the page, maybe on someone else's computer, and nothing would say so: so it's undone.
    // React holds the move to the next page until the answer's in, so this is for when it stops doing so. The API ends the
    // session; from another page Next drops the cookies' own ending, but they open nothing by then
    const unheard = (o: Outcome) => void (o.go && signOut().catch(() => {}));
    start(request, then, (error, code) => refused({ error, code }, newCode), unheard);
  };
  const send = (to: string, signup?: string) => run("send", async () => sendCode(to, signup, await take()));
  const check = (code: string) => step.at === "code" && run("check", () => verifyCode(step.to, code, step.signup, next), (o) => {
    if (o.code === "wrongCode") setWrong(code);
    answered(o);
  });
  const resend = () =>
    step.at === "code" &&
    run(
      "other",
      async () => resendCode(step.to, await take()),
      (o) => {
        if (o.retryIn !== undefined) setLeft(o.retryIn);
        if (o.error && o.code !== "tooSoon") return refused({ ...o, error: o.error }, true); // too soon: the last one's on its way
        setTyped((t) => ({ ...t, code: "" }));
        setAnew((n) => n + 1);
      },
      true,
    );
  const ask = (request: () => Promise<Outcome>) => run("other", request, (o) => (o.error ? answered(o) : advance()));
  const type = (x: Partial<typeof BLANK>) => {
    if (busy) return;
    setTyped((t) => ({ ...t, ...x }));
    setWrong("");
    // Too many codes at once is said of one way, WhatsApp or email: the other may be tried meanwhile
    const now = x.contact === undefined ? null : readContact(x.contact);
    const other = now && now !== "abroad" && now.kind !== known?.kind;
    if (other) setHeld(0);
    if (!(heard?.wait && held) || other) hear(null);
  };
  const rouse = () => setWaiting(false);

  // ---------- What stands where ----------

  const says = heard?.wait && !held ? null : heard; // the wait's over: nothing more to say
  const ring = typing && !busy && !waiting;
  const byNumber = step.at === "code" && step.to.startsWith("+");
  const isDeleted = step.at === "start" && !paying && !!deleted && !Number.isNaN(Date.parse(deleted));
  const abroad = !says && ((step.at === "start" && contact === "abroad") || (step.at === "phone" && number === "abroad"));

  const byEmail = <Way busy={busy} press={restart}>Use email</Way>;
  const byPhone = <Way busy={busy} press={restart}>Use phone number</Way>;
  const notNow = <Way busy={busy} press={() => advance()}>Not now</Way>;
  const lost = (
    <a href={write("Signing in to Orbit")} className={`${glass.word} ${says ? "" : s.dim}`}>
      Lost your number and email? Write to us
    </a>
  );

  let head: ReactNode = null;
  let box: ReactNode = null; // what's in the field
  let main: Main | null = null;
  let bold: string | null = null; // a word on what's typed; on a phone it stands by the button
  let why: { bold: string; text?: ReactNode; wide?: boolean; quiet?: boolean } | null = null; // what's in the way, read out at once (`quiet`: when there's a pause)
  let text: ReactNode = null;
  let small: ReactNode = null;
  let row: ReactNode = null; // a phone's: words and the way to change them, in one line
  let first: ReactNode = null; // the way on beside the button
  let rest: ReactNode = null; // the others
  let bubble: string | null = null; // the message to look for

  switch (step.at) {
    case "start": {
      const kind = known?.kind;
      head = paying ? "See your ticket" : isDeleted ? "Keep your account" : typeof title === "string" ? title : <Suspense fallback={CARRY_ON}><Late title={title} /></Suspense>;
      main = {
        label: kind ? "Send code" : "Continue",
        spoken: kind && (kind === "phone" ? "Send code on WhatsApp" : "Send code by email"),
        off: !known,
        press: () => known && send(known.kind === "phone" ? known.e164 : known.email),
      };
      if (kind) bold = kind === "phone" ? "On WhatsApp" : "By email";
      else text = paying ? "Your payment is being confirmed. We’ll send you a code to sign in." : isDeleted ? `It will be deleted on ${longDay(deleted!)}. Sign in before then to keep it.` : HINT;
      if (abroad) why = { bold: "Orbit takes Indian (+91) numbers only.", text: ASK };
      if (says?.link) first = says.link === "email" ? byEmail : byPhone;
      else if (!abroad) rest = lost;
      box = <Line key="line" ref={field} label="Phone number or email" value={typed.contact} on={(contact) => type({ contact })} onFocus={rouse} autoComplete="username" autoCapitalize="none" spellCheck={false} />;
      break;
    }
    case "phone": {
      const e164 = number && number !== "abroad" ? number : null;
      head = "Your WhatsApp number";
      main = { label: "Send code", spoken: "Send code on WhatsApp", off: !e164, press: () => e164 && send(e164, step.signup) };
      text = "Every Orbit account has one. We’ll send it a code.";
      if (abroad) why = { bold: "Orbit takes Indian (+91) numbers only." };
      box = <Line key="line" ref={field} label="WhatsApp number" placeholder="98765 43210" value={typed.number} on={(number) => type({ number })} onFocus={rouse} inputMode="tel" autoComplete="tel-national" />;
      break;
    }
    case "code": {
      const { signup } = step;
      const to = <b className={`${s.strong} ${byNumber ? s.whole : ""}`}>{byNumber ? showPhone(step.to) : step.to}</b>;
      const sentTo = <>{byNumber ? "On WhatsApp to" : "Emailed to"} {to}</>;
      const sent = <>Sent to <span className={byNumber ? s.whole : undefined}>{byNumber ? showPhone(step.to) : step.to}.</span></>;
      const change = (label = byNumber ? "Change number" : "Change email") => <Way busy={busy} press={() => { setSent(""); show(signup ? { at: "phone", signup } : { at: "start" }); }}>{label}</Way>;
      const another = (
        <Way off={left > 0} busy={busy} press={resend}>
          {left > 0 ? <>Send a new code in&nbsp;<span className="num">{left}s</span></> : "Send a new code"}
        </Way>
      );
      head = "Enter the code";
      main = { label: "Continue", off: typed.code.length < 6, press: () => typed.code.length === 6 && check(typed.code) };
      if (says?.act === "resend") first = change();
      else if (says && says.act !== "again" && says.act) first = null; // too many tries
      else first = another;
      if (says) {
        why = { bold: says.bold, text: says.sent && <>{sent} {says.text}</> };
        if (first === another) rest = says.link === "email" ? byEmail : says.link === "phone" ? byPhone : change();
      } else if (!left && !busy && !typed.code) {
        // Nothing has come. Who began by email has no other way than this number, so only its own ways on
        why = {
          quiet: true,
          bold: byNumber ? "Nothing on WhatsApp?" : "Nothing in your inbox?",
          text: <>{sent} {!byNumber ? "Look in spam too." : signup ? "Check that it has WhatsApp." : "Check that it has WhatsApp, or use your email."}</>,
        };
        rest = !byNumber ? byPhone : signup ? change() : byEmail;
      } else {
        text = <span className={s.wide}>{sentTo}</span>;
        row = <><span>{sentTo}</span>{change("Change")}</>;
        rest = <span className={s.wide}>{change()}</span>;
        bubble = byNumber ? "•••••• is your verification code." : "•••••• is your Orbit code";
      }
      box = (
        <Line
          key="line"
          ref={field}
          label="6-digit code"
          value={typed.code}
          on={(v) => {
            const code = v.replace(/\D/g, "").slice(0, 6);
            type({ code });
            if (code.length === 6) check(code);
          }}
          onFocus={rouse}
          places={{ wrong, ring }}
          inputMode="numeric"
          autoComplete="one-time-code"
        />
      );
      break;
    }
    case "whose": {
      const answer = (me: boolean) => run("other", () => confirm(step.ticket, me, next));
      head = "Is this you?";
      main = { label: "Yes, sign in", press: () => answer(true) };
      text = "If it’s yours, your tickets are in it. Starting fresh makes a new account and takes this number off the old one.";
      first = <Way busy={busy} press={() => answer(false)}>Not me, start fresh</Way>;
      box = <Person letters={[...step.name.trim()][0] ?? ""} name={step.name} line={<>On Orbit since {step.since}</>} />;
      break;
    }
    case "name":
      head = "What’s your name?";
      main = { label: "Next", off: !typed.name.trim(), press: () => typed.name.trim() && show({ at: "born", signup: step.signup }) };
      text = "It goes on your tickets, and hosts see it at the door.";
      box = <Line key="line" ref={field} label="Your full name" value={typed.name} on={(name) => type({ name })} onFocus={rouse} autoComplete="name" maxLength={100} />;
      break;
    case "born": {
      const name = typed.name.trim();
      const change = <Way busy={busy} press={() => show({ at: "name", signup: step.signup })}>Change name</Way>;
      head = "When were you born?";
      // The account is made here until the notice step is built (README, Rules for the sign-in page); then this is Next
      main = { label: "Create account", off: !born.ok, press: () => born.ok && run("other", () => signUp(step.signup, name, typed.dob, next)) };
      if (born.ok) bold = `You’re ${born.age}`;
      if (born.bold && !says) why = { bold: born.bold, text: born.text };
      text = <>{born.ok && <b className={`${s.strong} ${s.wide}`}>You’re <span className="num">{born.age}</span>. </b>}Only our team can change this date later.</>;
      small = (
        <>
          By continuing you agree to the{" "}
          {/* A new tab: the step's token lives only on this page */}
          <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy&nbsp;Policy</a>.
        </>
      );
      if (says?.act !== "restart") {
        row = <><span>{name}</span>{change}</>;
        rest = <span className={`${s.wide} ${s.named}`}><span>{name}</span>{change}</span>;
      }
      box = <Born ref={birthday} value={typed.dob} on={(dob, bad) => { type({ dob }); setDate({ bad, left: false }); }} onLeave={(bad) => setDate({ bad, left: true })} onCome={() => { rouse(); setDate((d) => ({ ...d, left: false })); }} now={now} />;
      break;
    }
    // Both questions come after signing in: Not now still goes on, signed in.
    case "link":
      head = "Add this email?";
      main = { label: "Add email", press: () => ask(() => addEmail(step.token)) };
      text = "Your number is already on Orbit. This adds your email to it.";
      if (!says?.act || says.act === "again") first = notNow;
      box = <Still label="The email to add">{step.email}</Still>;
      break;
    case "keep":
      head = "Keep your account?";
      main = { label: "Keep my account", press: () => ask(keepAccount) };
      text = `It’s set to be deleted on ${longDay(step.due)}.`;
      if (!says?.act || says.act === "again") first = notNow;
      box = <Person letters={initials(who?.name ?? "")} name={who?.name?.trim() || "Your account"} line={who && sinceLine(who.since)} />;
      break;
    case "shut":
      head = step.shut.title;
      bold = step.shut.bold ?? null;
      text = step.shut.text;
      rest = (
        <span className={s.ways}>
          <a href={write("My Orbit account")} className={`${glass.btn} ${glass.bright}`}>Write to us</a>
          <button type="button" className={`${glass.btn} ${glass.clear}`} onClick={() => restart()}>Use another account</button>
        </span>
      );
      box = <Still label={step.used.includes("@") ? "The email you used" : "The number you used"}>{step.used.startsWith("+") ? showPhone(step.used).slice(4) : step.used}</Still>;
      break;
    case "in":
      head = who ? welcome(who.name, who.since, now) : "Welcome";
      text = done;
      box = <Person lit letters={initials(who?.name ?? "")} name={who?.name?.trim() || "Your account"} line="Signed in" />;
      break;
  }

  let beside: string | null = bold;
  if (says && main) {
    // An answer that's in the way: its words, and the one way on it has
    // The seconds are for the eye: read out, each would say the whole of it again
    const words = says.wait ? <><span aria-hidden="true">Try again in <b className="num">{held}s</b>.</span><span className="sr-only">Try again in a minute.</span></> : (why?.text ?? says.text);
    const short = says.ask && says.act === "email"; // on a phone the question stands beside the button that answers it
    why = { bold: says.bold, text: says.ask ? <>{words}{words && " "}<span className={short ? s.wide : undefined}>{ASK}</span></> : words, wide: short && !words };
    beside = short ? ASK_SHORT : null;
    const usual = main;
    const ways: Record<NonNullable<Says["act"]>, Main> = {
      email: { label: "Use email", press: restart },
      phone: { label: "Use phone number", press: restart },
      again: { ...usual, label: "Try again", spoken: undefined },
      reload: { label: "Reload", press: () => location.reload() },
      resend: { label: "Send a new code", off: left > 0, press: resend },
      renumber: { label: "Change number", press: () => type({ number: "" }) },
      restart: { label: "Start again", press: restart },
      on: { label: "Continue", press: () => advance() },
      off: { ...usual, off: true },
    };
    if (says.act) main = ways[says.act];
  } else if (why) beside = null;
  if (why) text = bubble = null;
  if (why && !(step.at === "born" && says && (!says.act || says.act === "again"))) small = null; // while the button still makes the account, what it agrees to stays
  const quiet = asking && !why && !small; // Cloudflare's own check stands where the words do, but never for what's agreed to
  const working = busy && (doing === "send" ? "Sending…" : doing === "check" ? "Checking…" : null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy && main && !main.off) main.press();
  };

  return (
    <>
      {/* Posts: sent before the page is ready, a form falls back to the browser's own submit, and a GET would put the
          number or email in the address, the access log and the browser's history. */}
      <form method="post" noValidate aria-busy={busy || undefined} className={s.form} onSubmit={onSubmit}>
        <h1 ref={heading} tabIndex={-1} className={s.title} data-long={(typeof head === "string" && head.length > 20) || undefined} data-snug={(typeof head === "string" && head.length > 19) || undefined}>
          {head}
        </h1>
        {/* The cursor stays in the field from one question to the next, so each new one is read out */}
        <p role="status" className="sr-only">
          {typing && step.at !== "start" && head}
        </p>
        <div className={s.field} data-ring={ring || undefined} data-off={step.at === "shut" || undefined} data-shake={!!wrong || undefined}>
          <i aria-hidden="true" className={`${s.glass} ${glass.blur} ${glass.paint}`} />
          {step.at === "in" && <i aria-hidden="true" className={s.light} />}
          <div className={s.in} data-turn={turn ? (turn % 2 ? "odd" : "even") : undefined} data-disc={step.at === "whose" || step.at === "keep" || step.at === "in" || undefined}>
            {gone && (
              <span key={turn} aria-hidden="true" className={s.gone}>
                {gone}
              </span>
            )}
            {step.at === "phone" && (
              <span key="country" aria-hidden="true" className={s.country}>
                +91
              </span>
            )}
            <span key="box" className={s.box}>
              {box}
            </span>
          </div>
          {main && (
            <button aria-label={working ? undefined : main.spoken} aria-busy={busy || undefined} disabled={!busy && main.off} className={`${s.go} ${glass.btn} ${busy ? glass.clear : glass.bright}`}>
              {working || main.label}
            </button>
          )}
        </div>
        {(beside || first) && (
          <div className={s.first}>
            {beside ? !quiet && <p className={s.beside}>{beside}</p> : first}
          </div>
        )}
        {!quiet && (why || bold || text || row) && (
          <div className={s.words} data-look={why || small ? "two" : bold ? (text ? "said" : "bold") : undefined} data-row={(!!row && !why) || undefined}>
            {why ? (
              <div role={why.quiet ? "status" : "alert"}>
                <p className={s.bold}>{why.bold}</p>
                {why.text && <p className={`${s.text} ${why.wide ? s.wide : ""}`}>{why.text}</p>}
              </div>
            ) : (
              bold && !small && <p className={`${s.bold} ${s.wide}`}>{bold}</p>
            )}
            {row && <div className={s.row}>{row}</div>}
            {text && <p className={s.text}>{text}</p>}
            {small && <p className={s.small}>{small}</p>}
            {bubble && <Bubble text={bubble} className={s.narrow} />}
          </div>
        )}
        {/* One box for the whole visit: moved, or drawn again, it would never get its token */}
        <div className={s.check} data-asking={asking || undefined}>
          {widget}
        </div>
        {rest && <div className={s.rest}>{rest}</div>}
      </form>
      {step.at !== "shut" && !isDeleted && (
        <div className={s.came}>
          {/* Held while a code is being sent; gone once there's another step */}
          {scan && step.at === "start" && !paying ? (
            <Scan next={next} paused={busy} onOutcome={answered}>
              {children}
            </Scan>
          ) : (
            children
          )}
          {bubble && (
            <figure aria-hidden="true" className={`${s.figure} ${s.wide}`}>
              <figcaption>The message looks like this</figcaption>
              <Bubble text={bubble} />
            </figure>
          )}
        </div>
      )}
    </>
  );
}

const Bubble = ({ text, className = "" }: { text: string; className?: string }) => (
  <div aria-hidden="true" className={`${s.bubble} ${className}`}>
    <b>Orbit</b>
    <p>{text}</p>
  </div>
);
