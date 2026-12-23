"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { blocked, blockerOf, type Deletion, dueLine, goneLine } from "../../../account";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { SignOut } from "../sign-out";
import styles from "./account.module.css";

const FAILED = "Your account didn't load. Reload to try again.";

// The page's two columns (Account.dc.html, AccountDelete.dc.html): what the page sends as `main`, then "Delete your
// account?" in place under it; the aside, This account, with Sign out and Delete account. Delete account opens the
// section and moves focus to its h2; Not now closes it and puts focus back on Delete account. Set to be deleted already
// (signed back in, chose Not now): the section stays open with its day and Keep my account.
// `onConfirm` (Confirm it's you) and `onKeep` (Keep my account) are the code step, the question and Keep, wired apart.
export function Deleting({
  main, deletion, day, onConfirm = () => {}, onKeep = () => {},
}: { main: ReactNode; deletion: Deletion | null; day: string; onConfirm?: () => void; onKeep?: () => void }) {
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
    (open ? h2.current : pill.current)?.focus();
  }, [open]);
  const toggle = (to: boolean) => {
    moved.current = true;
    setOpen(to);
  };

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
              <span className={home.btns}>
                <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} onClick={onKeep}>
                  Keep my account
                </button>
              </span>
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
                    type="button"
                    aria-disabled={off}
                    aria-describedby={deletion.blockers.length ? `${id}-blockers` : undefined}
                    className={`${home.btn} ${home.tall} ${styles.confirm}`}
                    onClick={() => !off && onConfirm()}
                  >
                    {"Confirm it's you"}
                  </button>
                  {notNow}
                </span>
              </>
            )}
          </section>
        )}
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
