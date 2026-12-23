"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState, useTransition } from "react";
import {
  afterConfirm, afterRefused, blocked, blockerOf, DELETED_KEY, type Deletion, dueLine, goneLine, longDay, sentTo, type Step, type Via, type Ways,
} from "../../../account";
import { Alert, Code, useTurnstile } from "../../login/form";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { SignOut } from "../sign-out";
import styles from "./account.module.css";
import { confirmFresh, deleteAccount, keepAccount, sendFreshCode } from "./actions";

const FAILED = "Your account didn't load. Reload to try again.";

// The page's two columns (Account.dc.html, AccountDelete.dc.html): what the page sends as `main`, then "Delete your
// account?" in place under it; the aside, This account, with Sign out and Delete account. Delete account opens the
// section and moves focus to its h2; Not now closes it and puts focus back on Delete account. Set to be deleted already
// (signed back in, chose Not now): the section stays open with its day and Keep my account.
// Confirm it's you: a code to the account's own number or email (skipped when signed in under 10 minutes ago), then the
// question, always last: "Delete your Orbit account?" Yes ends every session, so the page loads sign-in afresh with the
// day (login/form.tsx says it once). Keep my account undoes a pending one.
export function Deleting({
  main, deletion, day, fresh, ways, turnstile,
}: { main: ReactNode; deletion: Deletion | null; day: string; fresh: boolean; ways: Ways; turnstile?: string }) {
  const pending = !!deletion?.dueAt;
  const [open, setOpen] = useState(false);
  const shown = open || pending;
  const id = useId();
  const h2 = useRef<HTMLHeadingElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  // Set by a press, so a first render with the section open (pending) doesn't take focus.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (shown ? h2.current : pill.current)?.focus();
  }, [shown]); // shown, not open: Keep closes a pending section by clearing the deletion, with open already false
  const toggle = (to: boolean) => {
    moved.current = true;
    setStep({ at: "list" });
    setSaid(null);
    setOpen(to);
  };

  // ---------- the steps after Confirm it's you ----------
  const [step, setStep] = useState<Step & { wait?: number }>({ at: "list" });
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const check = useTurnstile(turnstile);
  const ask = useRef<HTMLHeadingElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const back = useRef(false); // set by Cancel, so the list's Confirm it's you takes focus again
  useEffect(() => {
    if (step.at === "ask") ask.current?.focus();
    else if (step.at === "list" && back.current) {
      back.current = false;
      confirmRef.current?.focus();
    }
  }, [step.at]);
  const toCode = async (via: Via) => {
    const r = await sendFreshCode(via, await check.take());
    if (r.ok) setStep({ at: "code", via, wait: r.wait ?? 30 });
    else setSaid(r.message);
    return r.ok;
  };
  const go = (next: Step | null, why?: string) => {
    if (!next) return setSaid(why ?? "Your account has no number. Use another way in.");
    if (next.at === "code") return start(async () => void (await toCode(next.via)));
    setSaid(null);
    setStep(next);
  };
  const onConfirm = () => {
    setSaid(null);
    go(afterConfirm(fresh, ways));
  };
  const cancel = () => {
    back.current = true;
    setSaid(null);
    setStep({ at: "list" });
  };
  const onCode = (code: string) =>
    start(async () => {
      if (step.at !== "code") return;
      const r = await confirmFresh(step.via, code);
      if (r.ok) go({ at: "ask" });
      else setSaid(r.message);
    });
  const onResend = (setLeft: (s: number) => void) =>
    start(async () => {
      if (step.at !== "code") return;
      const r = await sendFreshCode(step.via, await check.take());
      if (r.ok) setLeft(r.wait ?? 30);
      else setSaid(r.message);
    });
  const onYes = () =>
    start(async () => {
      const r = await deleteAccount();
      if (r.ok) {
        sessionStorage.setItem(DELETED_KEY, longDay(r.dueAt ?? Date.now()));
        location.replace("/login"); // a new page, as sign-out: nothing of the account stays in memory or Back
        return;
      }
      const next = afterRefused(r.code, ways);
      if (next === "reload") {
        setStep({ at: "list" });
        setSaid(r.message);
      } else if (next?.at === "code") {
        if (await toCode(next.via)) setSaid(r.message); // a failed send keeps its own reason
      } else setSaid(r.message);
    });
  const onKeep = () =>
    start(async () => {
      const r = await keepAccount();
      if (r.ok) toggle(false);
      else setSaid(r.message);
    });

  const off = !deletion || blocked(deletion);
  const notNow = (
    <button type="button" className={`${home.btn} ${home.tall}`} onClick={() => toggle(false)}>
      Not now
    </button>
  );

  return (
    <div className={home.body}>
      <div className={home.main}>
        {main}
        {shown && (
          <section className={styles.delete} aria-labelledby={`${id}-h2`}>
            <div className={styles.deleteHead}>
              <h2 ref={h2} id={`${id}-h2`} tabIndex={-1} className={home.h2}>
                Delete your account?
              </h2>
              {deletion && (
                <span className={home.small}>
                  <Figs text={pending && deletion.dueAt ? dueLine(deletion.dueAt) : goneLine(day)} />
                </span>
              )}
            </div>
            {!deletion ? (
              <>
                <p role="alert" className={home.small}>
                  {FAILED}
                </p>
                <span className={home.btns}>{notNow}</span>
              </>
            ) : pending ? (
              <>
                <span className={home.btns}>
                  <button type="button" aria-disabled={busy} className={`${home.btn} ${home.glass} ${home.tall}`} onClick={() => !busy && onKeep()}>
                    Keep my account
                  </button>
                </span>
                <Alert error={said} />
              </>
            ) : step.at === "code" ? (
              <div className={styles.step}>
                <span className={styles.stepHead}>
                  <span className={home.h2}>{"Confirm it's you"}</span>
                  <span className={home.small}>
                    <Figs text={sentTo(step.via, ways)} />
                  </span>
                </span>
                <Code phone={step.via === "phone"} wait={step.wait ?? 30} busy={busy} alert={<Alert error={said} />} onCode={onCode} onResend={onResend} onChange={cancel} back="Cancel" />
              </div>
            ) : step.at === "ask" ? (
              <div className={styles.step}>
                <h3 ref={ask} tabIndex={-1} className={home.h2}>
                  Delete your Orbit account?
                </h3>
                <span className={home.btns}>
                  <button type="button" aria-disabled={busy} className={`${home.btn} ${home.tall} ${styles.danger}`} onClick={() => !busy && onYes()}>
                    Yes, delete it
                  </button>
                  {notNow}
                </span>
                <Alert error={said} />
              </div>
            ) : (
              <>
                {deletion.blockers.length > 0 && (
                  <ul id={`${id}-blockers`} className={styles.blockers}>
                    {deletion.blockers.map((b) => {
                      const { text, link } = blockerOf(b);
                      return (
                        <li key={text} className={styles.blocker}>
                          <span className={styles.blockerText}>
                            <span aria-hidden="true" className={styles.amber} />
                            <span>{text}</span>
                          </span>
                          {link && (
                            <Link href={link.href} className={styles.blockerLink}>
                              {link.text}
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className={styles.lists}>
                  <List title="What is deleted" items={deletion.deleted} />
                  <List title="What is wiped from what stays" items={deletion.scrubbed} />
                  <List title="What is kept" items={deletion.kept} />
                </div>
                <span className={home.btns}>
                  <button
                    ref={confirmRef}
                    type="button"
                    aria-disabled={off || busy}
                    aria-describedby={deletion.blockers.length ? `${id}-blockers` : undefined}
                    className={`${home.btn} ${home.tall} ${styles.confirm}`}
                    onClick={() => !off && !busy && onConfirm()}
                  >
                    {"Confirm it's you"}
                  </button>
                  {notNow}
                </span>
                <Alert error={said} />
              </>
            )}
          </section>
        )}
        {check.widget /* always mounted: a box drawn inside the section would die with it, and useTurnstile draws once */}
      </div>

      <aside className={styles.aside}>
        <h2 className={`${home.h2} ${styles.h2}`}>This account</h2>
        <SignOut className={`${home.btn} ${home.glass} ${home.tall} ${styles.start}`} />
        <span className={home.small}>Signs out of the Console on this browser.</span>
        {!shown && (
          <button ref={pill} type="button" className={`${home.btn} ${home.tall} ${styles.start} ${styles.danger}`} onClick={() => toggle(true)}>
            Delete account
          </button>
        )}
      </aside>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div className={styles.list}>
      <span className={styles.listTitle}>{title}</span>
      <ul>
        {items.map((t) => (
          <li key={t} className={styles.listItem}>
            <Figs text={t} />
          </li>
        ))}
      </ul>
    </div>
  );
}
