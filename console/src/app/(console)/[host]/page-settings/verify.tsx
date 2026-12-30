"use client";

import { checkLink, type HostVerification, linkDraft, shownLink } from "@orbit/contract";
import { useEffect, useId, useRef, useState } from "react";
import { verifyNeedsLine, verifyWord } from "../../../../hostpage";
import { tryIt, useWrite } from "../events/[id]/edit/try";
import { Figs } from "../figs";
import home from "../home.module.css";
import { askVerify, withdrawVerify } from "./actions";
import { CopyValue } from "./copy-value";
import styles from "./page.module.css";

const FAILED = "Couldn't do that. Try again.";

export const Tick = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="8" className={styles.tickRound} />
    <path d="M4.8 8.2l2.1 2.1 4.3-4.4" className={styles.tick} />
  </svg>
);

// Verification in Status (EVENT23; ConsoleVerify.dc.html, Take 29): where the host stands, then what an Admin can do
// about it in place. Ask with a link to the host's own page, withdraw, or read Orbit's reason and ask again. The rules
// are Event Partner's sheet's (host/src/launch/verifySheet.tsx).
export function Verify({ host, slug, website, v }: { host: string; slug: string; website: string | null; v: HostVerification }) {
  const [typed, setTyped] = useState<string | null>(null); // null: as filled in for them
  const [why, setWhy] = useState("");
  const [error, setError] = useState("");
  const { busy, run } = useWrite();
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const link = typed ?? linkDraft(v, website);
  const asking = v.state === "none" || v.state === "declined";
  const needs = asking ? verifyNeedsLine(v.missing) : null;

  // A write that moved it takes its button away: focus goes to the row, which says where it stands now.
  const wrote = useRef(false);
  const stands = [v.state, v.at, ...v.missing].join();
  useEffect(() => {
    if (wrote.current) row.current?.focus();
    wrote.current = false;
  }, [stands]);

  const write = (act: () => ReturnType<typeof askVerify>) =>
    run(async () => {
      setError("");
      wrote.current = true;
      const r = await tryIt(act, FAILED);
      if (r.ok) return;
      setError(r.message);
      if (!("moved" in r && r.moved)) wrote.current = false; // nothing was read again, so nothing goes away
    });
  const ask = () => {
    const c = checkLink(link);
    setWhy(c.why ?? "");
    if (c.why !== undefined) field.current?.focus();
    else write(() => askVerify(host, c.link));
  };
  const withdraw = () => {
    if (v.link) setTyped(shownLink(v.link)); // the same link, ready to send again
    write(() => withdrawVerify(host));
  };
  const off = busy || !link.trim();

  return (
    <>
      <div ref={row} tabIndex={-1} className={styles.statusRow}>
        <span>Verification</span>
        <span className={styles.value}>
          {v.state === "verified" && <Tick />}
          <span>
            <Figs text={verifyWord(v)} />
          </span>
        </span>
      </div>
      {v.state === "declined" && v.reason && <p className={styles.said}>“{v.reason}”</p>}
      {needs && <span className={home.small}>{needs}</span>}
      {asking && !needs && (
        <form
          className={styles.verify}
          onSubmit={(e) => {
            e.preventDefault();
            if (!off) ask();
          }}
        >
          <div className={styles.field}>
            <label htmlFor={`${id}-link`} className={styles.confirmTitle}>
              Your website or public profile
            </label>
            <input
              ref={field}
              id={`${id}-link`}
              className={styles.input}
              value={link}
              onChange={(e) => {
                setTyped(e.target.value);
                setWhy("");
              }}
              placeholder="instagram.com/yourname"
              inputMode="url"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!why}
              aria-describedby={why ? `${id}-why` : undefined}
            />
            {why && (
              <span id={`${id}-why`} role="alert" className={styles.warn}>
                {why}
              </span>
            )}
          </div>
          <div>
            <span className={styles.confirmTitle}>Put your Orbit link on it</span>
            <div className={styles.mine}>
              <CopyValue label="Orbit link" value={`heyorbit.in/h/${slug}`} />
            </div>
            <span className={home.small}>That’s how Orbit knows it’s yours.</span>
          </div>
          {/* aria-disabled, not disabled: focus stays here if Orbit refuses. */}
          <button type="submit" aria-disabled={off} className={`${home.btn} ${home.glass} ${home.tall} ${styles.save} ${styles.start}`}>
            {v.state === "declined" ? "Ask again" : "Ask Orbit"}
          </button>
        </form>
      )}
      {v.state === "asked" && (
        <>
          {v.link && <span className={`${home.dim} ${styles.domainName}`}>{shownLink(v.link)}</span>}
          <button type="button" aria-disabled={busy} className={`${home.btn} ${home.glass} ${home.tall} ${styles.save} ${styles.start}`} onClick={() => !busy && withdraw()}>
            Withdraw
          </button>
        </>
      )}
      {error && (
        <p role="alert" className={styles.warn}>
          {error}
        </p>
      )}
    </>
  );
}
