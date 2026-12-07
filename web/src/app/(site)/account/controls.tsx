"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { useTurnstile } from "../../turnstile";
import { resendCode, sendCode, signOut } from "../../(plain)/login/actions";
import { Alert, Code, useSend } from "../../(plain)/login/form";
import styles from "../../(plain)/login/login.module.css";
import { codeTo, DELETED, longDay, sentTo } from "../../(plain)/login/words";
import { confirmFresh, deleteAccount, keep } from "./actions";
import own from "./account.module.css";

// Sign out, then load the homepage as a new page: Next keeps visited pages alive in the browser (React's Activity), and
// none of this account's should outlive it on a shared computer.
export function SignOut() {
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useSend(setError);
  return (
    <>
      <Alert error={error} />
      <div className={own.buttons}>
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
      </div>
    </>
  );
}

// The header's Sign in steps aside while this page is on screen (the page draws the person's initial there), by a flag on
// <html>. A flag, not CSS on the page's own markup: Next keeps a page it leaves mounted and hidden (React's Activity), and
// hiding runs this cleanup, so Sign in comes back on the next page.
export function NoSignIn() {
  useLayoutEffect(() => {
    document.documentElement.dataset.account = "";
    return () => void delete document.documentElement.dataset.account;
  }, []);
  return null;
}

// The API no longer takes this session (signed out on another device, or suspended): sign in again, by loading the page
// afresh. A redirect thrown while this page streams would stay in the copy Next keeps of it, and send the next sign-in
// straight back to /login.
export function Leave() {
  useEffect(() => location.replace("/login?next=%2Faccount"), []);
  return null;
}

type Blocker = { kind: "ownsHost"; hostId: string; name: string } | { kind: "onlyStaffHolder" };
export type Deletion = { deleted: string[]; scrubbed: string[]; kept: string[]; blockers: Blocker[]; dueAt: string | null };

// The app's words for what stops it (app/src/app/account/delete.tsx).
const say = (b: Blocker) => (b.kind === "ownsHost" ? `Archive ${b.name}, the host you started` : "Give Staff to someone else first");

type Stage = { at: "info" } | { at: "sure" } | { at: "fresh"; to: string; wait: number };
type Props = { info: Deletion; on: string; phone: string | null; email: string | null };

// Delete account, as the app's screen: what goes, what is wiped and what stays, anything blocking it, then Delete. The
// API may first want "Confirm it's you": a code to the account's own number (or email, without one), sent through
// Turnstile like sign-in's. `on`: the day a deletion asked for now runs.
export function Delete({ turnstile, ...props }: Props & { turnstile?: string }) {
  const check = useTurnstile(turnstile);
  // The Turnstile box stays in one place whatever the stage: drawn once, a box that moved would never get its token.
  return (
    <>
      <Stages {...props} take={check.take} />
      {check.widget}
    </>
  );
}

function Stages({ info, on, phone, email, take }: Props & { take: () => Promise<string | undefined> }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ at: "info" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useSend(setError);

  // Next keeps this page alive and hidden when they leave it (React's Activity): back again, it starts over.
  useLayoutEffect(
    () => () => {
      setStage({ at: "info" });
      setError(null);
    },
    [],
  );

  // `tried`: where the last "Confirm it's you" code went.
  const remove = async (tried?: string) => {
    const r = await deleteAccount();
    // Deleted and signed out: sign-in, loaded afresh, says when it goes. Nothing of the account stays in this tab.
    if (r.dueAt) {
      sessionStorage.setItem(DELETED, r.dueAt);
      return location.replace("/login");
    }
    const to = codeTo(r.code, tried, phone, email);
    if (to) {
      // A code sent there under 30 seconds ago still works (Cancel, then Delete again), as on sign-in.
      const s = await sendCode(to, undefined, await take());
      setError(s.error ?? (r.code === "held" ? (r.error ?? null) : null)); // held: why it's the email now
      return setStage({ at: "fresh", to, wait: s.next?.at === "code" ? s.next.wait : 0 });
    }
    setError(r.error ?? null);
    setStage({ at: "info" });
    if (r.code === "blocked" || r.code === "pending") router.refresh(); // the page shows what the API found
  };

  const alert = <Alert error={error} />;

  if (stage.at === "fresh") {
    const { to } = stage;
    return (
      <div className={own.fresh}>
        <h3 className={own.sub}>Confirm it’s you</h3>
        <p className={own.line}>{sentTo(to)}</p>
        <Code
          key={to}
          phone={to.startsWith("+")}
          wait={stage.wait}
          busy={busy}
          alert={alert}
          onCode={(code) =>
            start(async () => {
              const f = await confirmFresh(to.startsWith("+") ? "phone" : "email", code);
              if (f.error) return setError(f.error);
              setError(null);
              await remove(to);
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
        <button
          type="button"
          className={styles.text}
          disabled={busy}
          onClick={() => {
            setError(null);
            setStage({ at: "info" });
          }}
        >
          Cancel
        </button>
      </div>
    );
  }

  // Set to be deleted already: they signed in since and chose Not now.
  if (info.dueAt)
    return (
      <div className={own.stage}>
        <p>Your account is set to be deleted on {longDay(info.dueAt)}.</p>
        {alert}
        <div className={own.buttons}>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() =>
              start(async () => {
                const o = await keep();
                const kept = !o.error || o.code === "notPending"; // notPending: kept already, in the app or another tab
                setError(kept ? null : (o.error ?? null));
                if (kept) router.refresh();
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
    <div className={own.stage}>
      <p className={own.line}>Every device signs out now, and your account is deleted on {on}. Sign in before then to keep it.</p>
      {blocked && <List title="Before it can go" items={info.blockers.map(say)} />}
      <div className={own.lists}>
        <List title="What is deleted" items={info.deleted} />
        <List title="What is wiped from what stays" items={info.scrubbed} />
        <List title="What is kept" items={info.kept} />
      </div>
      {alert}
      {stage.at === "sure" ? (
        <>
          <p className={own.sure}>Delete your Orbit account?</p>
          <div className={own.buttons}>
            <button type="button" className="button" disabled={busy} onClick={() => start(remove)}>
              Yes, delete it
            </button>
            <button type="button" className={styles.text} disabled={busy} onClick={() => setStage({ at: "info" })}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className={own.buttons}>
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
