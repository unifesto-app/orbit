"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTurnstile } from "../../turnstile";
import { viewId } from "../../visit";
import { twoLines } from "../../words";
import c from "../_company/page.module.css";
import glass from "../_shell/glass.module.css";
import s from "./letter.module.css";
import { AWAY, type Blank, firstWrong, PHONE, SAYS, type Sent } from "./says";

// You apply by finishing a letter: who you are, a PDF résumé, and anything else you'd like to send. Sent by hand
// (onSubmit), so a refused send keeps everything typed and the file chosen: React empties a form after its own action.
// So Send is off until the page's script has loaded, which stops Enter too: a send before that is kept and run as the
// form's own action, and would empty it. `action` is set all the same, as React's placeholder for it stops the browser
// sending the form itself, which would put the name, email and phone in the address.

type Typed = Partial<Record<Exclude<Blank, "agree">, string>>;
type State = Sent & { typed?: Typed };

const never = () => () => {};

export function Letter({ action, turnstile }: { action: (prev: Sent, data: FormData) => Promise<Sent>; turnstile?: string }) {
  const { take, widget, asking } = useTurnstile(turnstile, "dark");
  const form = useRef<HTMLFormElement>(null);
  const over = useRef<HTMLHeadingElement>(null);
  const [file, setFile] = useState<string>(); // the résumé's name, for its blank
  const [mended, setMended] = useState<State>(); // the answer whose wrong blank has been typed in since
  const handled = useRef<State>(null); // the answer the page has moved for: coming Back to it doesn't move it again
  const loaded = useSyncExternalStore(never, () => true, () => false);
  const [said, act, pending] = useActionState(async (prev: State, data: FormData): Promise<State> => {
    if (prev.done || prev.closed) return prev; // a second tap after sending
    // What the browser can tell by itself is said at once, in the letter's order, and sends nothing
    const at = (blank: Blank) => form.current!.elements.namedItem(blank) as HTMLInputElement;
    const bad = firstWrong((blank) => ({ ok: at(blank).validity.valid && (blank !== "name" || !!at(blank).value.trim()), size: at(blank).files?.[0]?.size }));
    if (bad) return { bad };
    try {
      const text = (k: string) => String(data.get(k) ?? "").trim();
      const typed: Typed = { name: text("name"), email: text("email"), phone: text("phone"), linkedin: text("linkedin"), link: text("link"), note: text("note"), resume: (data.get("resume") as File).name };
      data.set("turnstile", (await take()) ?? "");
      data.set("view", viewId() ?? ""); // this page view, marked "applied" in the site's visit log (Galaxy's careers sources)
      return { ...(await action({}, data)), typed };
    } catch {
      return { why: AWAY };
    }
  }, {});
  const bad = said === mended ? undefined : said.bad;

  // One chosen before the script loaded, or kept by the browser, is there without a change being heard
  useEffect(() => setFile((form.current?.elements.namedItem("resume") as HTMLInputElement | null)?.files?.[0]?.name), []);

  // The page moves to what's wrong, or to what came of it
  useEffect(() => {
    if (handled.current === said) return;
    handled.current = said;
    if (said.bad) {
      const el = form.current?.elements.namedItem(said.bad.blank) as HTMLElement | null;
      el?.focus({ preventScroll: true });
      (el?.closest("label") ?? el)?.scrollIntoView({ block: "center" });
    }
    if (said.done || said.closed) {
      over.current?.focus({ preventScroll: true });
      over.current?.scrollIntoView({ block: "start" });
    }
  }, [said]);

  if (said.closed)
    return (
      <section id="apply" data-over="" className={s.part}>
        <h2 ref={over} tabIndex={-1} className={s.closed}>
          This role isn’t taking applications any more
        </h2>
        <p className={s.quiet}>It closed while you were here.</p>
        <p className={c.ways}>
          <Link href="/careers" className={`${glass.btn} ${glass.bright}`}>
            All openings
          </Link>
        </p>
      </section>
    );
  if (said.done)
    return (
      <section id="apply" data-over="" className={s.part}>
        <h2 ref={over} tabIndex={-1} className={s.thanks}>
          Thanks, {said.done.name}. Your application is in.
        </h2>
        <p className={s.next}>We read every one. If it’s a fit, we’ll write to you at {said.done.email}.</p>
        <Read typed={said.typed ?? {}} />
      </section>
    );

  // One blank: a real field, with what's wrong with it under it
  const blank = (name: Blank, label: string, input: React.ComponentProps<"input">, inside?: React.ReactNode) => (
    <div className={s.blank} data-blank={name}>
      <label className={`${glass.paint} ${glass.blur} ${s.glass}`} data-need={input.required ? "" : undefined} data-bad={bad?.blank === name ? "" : undefined}>
        {inside}
        <input name={name} aria-label={label} {...wrong(name)} {...input} />
      </label>
      {under(name)}
    </div>
  );
  const wrong = (name: Blank) => (bad?.blank === name ? { "aria-invalid": true, "aria-describedby": `bad-${name}` } : {});
  const under = (name: Blank) =>
    bad?.blank === name && (
      <p id={`bad-${name}`} className={s.bad}>
        {bad.says ?? SAYS[name].under}
      </p>
    );
  const [first, rest] = bad ? [SAYS[bad.blank].send, ""] : twoLines(said.why ?? "");

  return (
    <section id="apply" aria-labelledby="letter" className={s.part}>
      <h2 id="letter">Apply by finishing this letter</h2>
      <p className={s.quiet}>Fill in what’s bright and tick the box. The rest is up to you.</p>
      <form
        ref={form}
        action={act}
        noValidate
        className={s.letter}
        onInput={(e) => {
          if ((e.target as HTMLInputElement).name === said.bad?.blank) setMended(said);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => act(data));
        }}
      >
        <p className={s.say}>Hi Orbit,</p>
        <div className={s.row} data-short="">
          <span className={s.say}>I’m</span>
          {blank("name", "Your name", { required: true, maxLength: 100, autoComplete: "name", placeholder: "Your name" })}
        </div>
        <div className={s.pair}>
          <div className={s.row}>
            <span className={s.say}>Write to me at</span>
            {blank("email", "Your email", { type: "email", required: true, maxLength: 254, autoComplete: "email", placeholder: "you@example.com" })}
          </div>
          <div className={s.row}>
            <span className={s.say} data-quiet="" data-or="">
              or call
            </span>
            {blank("phone", "Your phone, optional", { type: "tel", maxLength: 20, pattern: PHONE, autoComplete: "tel", placeholder: "Phone, if you like" })}
          </div>
        </div>
        <div className={s.row}>
          <span className={s.say}>And here’s my résumé:</span>
          {/* The browser's picker, unseen over its blank, so its own words don't show; a tap anywhere on it opens it */}
          {blank(
            "resume",
            "Your résumé, a PDF up to 5 MB",
            { type: "file", required: true, accept: "application/pdf,.pdf", className: s.file, onChange: (e) => setFile(e.currentTarget.files?.[0]?.name) },
            <span aria-hidden="true" className={s.chosen} data-chosen={file ? "" : undefined}>
              {file ?? "Choose a PDF, up to 5 MB"}
            </span>,
          )}
        </div>
        <div className={s.row}>
          <span className={s.say} data-quiet="">
            I’m on LinkedIn at
          </span>
          {blank("linkedin", "Your LinkedIn, optional", { inputMode: "url", maxLength: 300, autoComplete: "url", autoCapitalize: "none", placeholder: "linkedin.com/in/you, if you’re on it" })}
        </div>
        <div className={s.row}>
          <span className={s.say} data-quiet="">
            Here’s something I made:
          </span>
          {blank("link", "A link to your work, optional", { inputMode: "url", maxLength: 300, autoComplete: "off", autoCapitalize: "none", placeholder: "A link, if you have one" })}
        </div>
        <div>
          <span className={s.say} data-quiet="">
            One more thing:
          </span>
          <textarea name="note" rows={4} maxLength={2000} aria-label="Anything you’d like us to know, optional" placeholder="If you like" className={s.note} {...wrong("note")} />
          {under("note")}
        </div>
        <div className={s.end}>
          {/* The round box is drawn; the real checkbox lies unseen over it */}
          <label className={s.agree}>
            <span className={s.box} data-bad={bad?.blank === "agree" ? "" : undefined}>
              <input type="checkbox" name="agree" required {...wrong("agree")} />
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
            <span>
              I agree to Orbit keeping these details to consider me for this role, as the{" "}
              <a href="/privacy" target="_blank" className={c.link}>
                Privacy Policy
              </a>{" "}
              says.
            </span>
          </label>
          {under("agree")}
          <div className={s.check} data-asking={asking || undefined}>
            {widget}
          </div>
          <div className={s.send}>
            <div role="alert">
              {first && !pending && (
                <div className={s.why}>
                  <p>{first}</p>
                  {rest && <p>{rest}</p>}
                </div>
              )}
            </div>
            <div className={s.go}>
              <button type="submit" disabled={pending || !loaded} className={`${glass.btn} ${pending ? glass.clear : glass.bright}`}>
                {pending ? "Sending…" : "Send application"}
              </button>
              <p>We read every one.</p>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}

/** The letter as it was sent, in plain sentences. What was left blank isn't said. */
function Read({ typed: t }: { typed: Typed }) {
  const said = (v: string) => <b>{v}</b>;
  return (
    <div className={s.read}>
      <p>Hi Orbit,</p>
      <p>
        I’m {said(t.name ?? "")}. Write to me at {said(t.email ?? "")}
        {t.phone && <> or call {said(t.phone)}</>}.{t.linkedin && <> I’m on LinkedIn at {said(t.linkedin)}.</>}
      </p>
      <p>
        Here’s my résumé: {said(t.resume ?? "")}.{t.link && <> Here’s something I made: {said(t.link)}.</>}
      </p>
      {t.note && <p className={s.more}>One more thing: {t.note}</p>}
    </div>
  );
}
