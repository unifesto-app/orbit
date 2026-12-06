"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTurnstile } from "../../turnstile";
import { keepAccount, resendCode, signOut } from "../login/actions";
import { Alert, Code } from "../login/form";
import styles from "../login/login.module.css";
import { longDay, sentTo } from "../login/words";
import { confirmFresh, deleteAccount } from "./actions";
import own from "./account.module.css";

// Sign out, then load the homepage as a new page: Next keeps visited pages alive in the browser (React's Activity), and
// none of this account's should outlive it on a shared computer.
export function SignOut() {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className="button"
      disabled={busy}
      onClick={() =>
        start(async () => {
          await signOut();
          location.replace("/");
        })
      }
    >
      Sign out
    </button>
  );
}

type Blocker = { kind: "ownsHost"; hostId: string; name: string } | { kind: "onlyStaffHolder" };
export type Deletion = { deleted: string[]; scrubbed: string[]; kept: string[]; blockers: Blocker[]; dueAt: string | null };

// The app's words for what stops it (app/src/app/account/delete.tsx).
const say = (b: Blocker) => (b.kind === "ownsHost" ? `Archive ${b.name}, the host you started` : "Give Staff to someone else first");

type Stage = { at: "info" } | { at: "sure" } | { at: "fresh"; wait: number } | { at: "done"; dueAt: string };

// Delete account, as the app's screen: what goes, what is wiped and what stays, anything blocking it, then Delete. The
// API may first want "Confirm it's you": a code to the account's own number or email (`to`), sent through Turnstile like
// sign-in's. `on`: the day a deletion asked for now runs.
export function Delete({ turnstile, ...props }: { info: Deletion; on: string; to: string; turnstile?: string }) {
  const check = useTurnstile(turnstile);
  // The Turnstile box stays in one place whatever the stage: drawn once, a box that moved would never get its token.
  return (
    <>
      <Stages {...props} take={check.take} />
      {check.widget}
    </>
  );
}

function Stages({ info, on, to, take }: { info: Deletion; on: string; to: string; take: () => Promise<string | undefined> }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ at: "info" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const via = to.startsWith("+") ? "phone" : "email";

  const remove = async () => {
    const r = await deleteAccount();
    if (r.dueAt) return setStage({ at: "done", dueAt: r.dueAt });
    if (r.code === "needsFresh") {
      const s = await resendCode(to, await take());
      setError(s.error ?? null);
      return setStage({ at: "fresh", wait: s.retryIn ?? 0 });
    }
    setError(r.error ?? null);
    setStage({ at: "info" });
    if (r.code === "blocked" || r.code === "pending") router.refresh(); // the page shows what the API found
  };

  const alert = <Alert error={error} />;

  if (stage.at === "done")
    return (
      <div className={styles.form} role="status">
        <p>
          Your account will be deleted on {longDay(stage.dueAt)}. Every device is signed out. Sign in before then to keep it.
        </p>
        <div className={styles.buttons}>
          <Link href="/" className="button">
            Back to Orbit
          </Link>
        </div>
      </div>
    );

  if (stage.at === "fresh")
    return (
      <div className={styles.form}>
        <h3 className={own.sub}>Confirm it’s you</h3>
        <p className={styles.line}>{sentTo(to)}</p>
        <Code
          phone={via === "phone"}
          wait={stage.wait}
          busy={busy}
          alert={alert}
          onCode={(code) =>
            start(async () => {
              const f = await confirmFresh(via, code);
              if (f.error) return setError(f.error);
              setError(null);
              await remove();
            })
          }
          onResend={(setLeft) =>
            start(async () => {
              const o = await resendCode(to, await take());
              setError(o.error ?? null);
              if (o.retryIn !== undefined) setLeft(o.retryIn);
            })
          }
        />
      </div>
    );

  // Set to be deleted already: they signed in since and chose Not now.
  if (info.dueAt)
    return (
      <div className={styles.form}>
        <p>Your account is set to be deleted on {longDay(info.dueAt)}.</p>
        {alert}
        <div className={styles.buttons}>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() =>
              start(async () => {
                const o = await keepAccount();
                setError(o.error ?? null);
                if (!o.error) router.refresh();
              })
            }
          >
            Keep my account
          </button>
        </div>
      </div>
    );

  const blocked = info.blockers.length > 0;
  return (
    <div className={styles.form}>
      <p className={styles.line}>Every device signs out now, and your account is deleted on {on}. Sign in before then to keep it.</p>
      {blocked && <List title="Before it can go" items={info.blockers.map(say)} />}
      <List title="What is deleted" items={info.deleted} />
      <List title="What is wiped from what stays" items={info.scrubbed} />
      <List title="What is kept" items={info.kept} />
      {alert}
      {stage.at === "sure" ? (
        <>
          <p>Delete your Orbit account?</p>
          <div className={styles.buttons}>
            <button type="button" className="button" disabled={busy} onClick={() => start(remove)}>
              Yes, delete it
            </button>
            <button type="button" className={styles.text} disabled={busy} onClick={() => setStage({ at: "info" })}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className={styles.buttons}>
          <button type="button" className="button" disabled={blocked} onClick={() => setStage({ at: "sure" })}>
            Delete account
          </button>
        </div>
      )}
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className={own.sub}>{title}</h3>
      <ul className={own.list}>
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}
