"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import {
  afterConfirm, afterRefused, blocked, blockerOf, DELETED_KEY, type Deletion, dueLine, goneLine, longDay, noCodeLine, sentTo, type Step, type Via,
  type Ways,
} from "../../../account";
import { Alert, Code, useTurnstile } from "../../login/form";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { Hide } from "../[host]/money/hide";
import { SignOut } from "../sign-out";
import styles from "./account.module.css";
import { type Answer, confirmFresh, deleteAccount, keepAccount, sendFreshCode } from "./actions";

const FAILED = "Your account didn't load. Reload to try again.";
const TRY = "Couldn't do that. Try again.";
// Yes threw (the network dropped): the API may have ended every session already, so the page can't say which.
const UNSURE = "We couldn't tell if that went through. Reload the page to see.";

// A server action that throws reads as a refusal with a line, never Next's crash screen.
async function act(f: () => Promise<Answer>, failed = TRY): Promise<Answer> {
  try {
    return await f();
  } catch (x) {
    unstable_rethrow(x);
    return { ok: false, message: failed };
  }
}

// The page's two columns (Account.dc.html, AccountDelete.dc.html): what the page sends as `main`, then "Delete your
// account?" in place under it; the aside, This account, with Sign out and Delete account. Delete account opens the
// section and moves focus to its h2; Not now closes it and puts focus back on Delete account. Set to be deleted already
// (signed back in, chose Not now): the section stays open with its day and Keep my account.
// Confirm it's you: a code to the account's own number or email (skipped when signed in under 10 minutes ago), then the
// question, always last: "Delete your Orbit account?" Yes ends every session, so the page loads sign-in afresh with the
// day (login/form.tsx says it once). Keep my account undoes a pending one. `ways` null: /me/security didn't answer.
export function Deleting({
  main, deletion, day, fresh, held, ways, turnstile,
}: { main: ReactNode; deletion: Deletion | null; day: string; fresh: boolean; held: boolean; ways: Ways | null; turnstile?: string }) {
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
    emailed.current = false;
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
  const emailed = useRef(false); // an email code was confirmed on this try (held: see afterRefused)
  useEffect(() => {
    if (step.at === "ask") ask.current?.focus();
    else if (step.at === "list" && back.current) {
      back.current = false;
      confirmRef.current?.focus();
    }
  }, [step.at]);
  // Leaving the page hides it (cacheComponents keeps it alive): back to the start, so a return never lands on the
  // question, as the site's account/controls.tsx.
  useLayoutEffect(
    () => () => {
      emailed.current = false;
      setStep({ at: "list" });
      setSaid(null);
      setOpen(false);
    },
    [],
  );
  const toCode = async (via: Via) => {
    const r = await act(async () => sendFreshCode(via, await check.take()));
    if (r.ok) setStep({ at: "code", via, wait: r.wait ?? 30 });
    else setSaid(r.message);
    return r.ok;
  };
  const go = (next: Step | null, why?: string) => {
    if (!next) return setSaid(why ?? (ways ? noCodeLine(held) : FAILED));
    if (next.at === "code") return start(async () => void (await toCode(next.via)));
    setSaid(null);
    setStep(next);
  };
  const onConfirm = () => {
    setSaid(null);
    go(ways ? afterConfirm(fresh, ways, held) : fresh ? { at: "ask" } : null);
  };
  // Off while a request is out: its answer would land after Cancel (the question after all) or Not now.
  const cancel = () => {
    if (busy) return;
    back.current = true;
    setSaid(null);
    setStep({ at: "list" });
  };
  const onCode = (code: string) =>
    start(async () => {
      if (step.at !== "code") return;
      const r = await act(() => confirmFresh(step.via, code));
      if (r.ok && step.via === "email") emailed.current = true;
      if (r.ok) go({ at: "ask" });
      else setSaid(r.message);
    });
  const onResend = (setLeft: (s: number) => void) =>
    start(async () => {
      if (step.at !== "code") return;
      const r = await act(async () => sendFreshCode(step.via, await check.take()));
      if (r.ok) setLeft(r.wait ?? 30);
      else setSaid(r.message);
    });
  const onYes = () =>
    start(async () => {
      const r = await act(deleteAccount, UNSURE);
      if (r.ok) {
        try {
          sessionStorage.setItem(DELETED_KEY, r.dueAt ? longDay(r.dueAt) : day);
        } catch {
          // storage blocked: sign-in just won't say the day
        }
        location.replace("/login"); // a new page, as sign-out: nothing of the account stays in memory or Back
        return;
      }
      const next = ways ? afterRefused(r.code, ways, held, emailed.current) : "reload";
      if (next === "reload") {
        setStep({ at: "list" });
        setSaid(r.message);
      } else if (next?.at === "code") {
        if (await toCode(next.via)) setSaid(r.message); // a failed send keeps its own reason
      } else setSaid(r.code === "held" ? noCodeLine(true) : r.message);
    });
  const onKeep = () =>
    start(async () => {
      const r = await act(keepAccount);
      // Refused as kept already (another tab): the page re-reads and closes, and Delete account takes focus, as after a Keep.
      if (!r.ok && r.code === "notPending") moved.current = true;
      if (r.ok) toggle(false);
      else setSaid(r.message);
    });

  const off = !deletion || blocked(deletion);
  const notNow = (
    <button type="button" aria-disabled={busy} className={`${home.btn} ${home.tall}`} onClick={() => !busy && toggle(false)}>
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
                    <Figs text={sentTo(step.via, ways ?? { phone: null, email: null })} />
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
                      const { text, links } = blockerOf(b);
                      return (
                        <li key={b.kind === "ownsHost" ? b.hostId : b.kind} className={styles.blocker}>
                          <span className={styles.blockerText}>
                            <span aria-hidden="true" className={styles.amber} />
                            <span>{text}</span>
                          </span>
                          {links.map((l) => (
                            <Link key={l.href} href={l.href} aria-label={`${l.text}, ${b.kind === "ownsHost" ? b.name : ""}`} className={styles.blockerLink}>
                              {l.text}
                            </Link>
                          ))}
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
                    className={`${home.btn} ${home.tall}`}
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
        {/* Money's switch, here for every seat: someone else may have left this browser hiding amounts */}
        <Hide />
        <SignOut className={`${home.btn} ${home.glass} ${home.tall} ${styles.start}`} />
        <span className={home.small}>Signs out of the Console on this browser.</span>
        {!shown && (
          // Off while a step's request is out (left and came back): its answer can't land on a section opened since.
          <button
            ref={pill}
            type="button"
            aria-disabled={busy}
            className={`${home.btn} ${home.tall} ${styles.start} ${styles.danger}`}
            onClick={() => !busy && toggle(true)}
          >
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
