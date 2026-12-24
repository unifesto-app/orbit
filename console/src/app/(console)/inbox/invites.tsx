"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ACCEPTED, type Invite, inviteLine, STARTED } from "../../../inbox";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { acceptInvite } from "./actions";
import styles from "./inbox.module.css";

const FAILED = "Couldn't accept. Try again.";
const letter = (s: string) => [...s.trim()][0]?.toUpperCase() ?? "";

// The invites waiting for this account (Inbox.dc.html). Accept puts its line in place of the pill and focus on it. A
// started seat drops out of GET /me/invites once the layout reads again, so an answered row is kept here till the next
// visit: re-synced in render, not by keying, which would drop the line and its focus. The no-host page (WEB24) adds its
// own heading, Not now (hides a row for this visit: a team invite has no decline) and Open <host> once a seat started.
export function Invites({ invites, title = "Invites", dismiss, open }: { invites: Invite[]; title?: string; dismiss?: true; open?: true }) {
  const [rows, setRows] = useState(invites);
  const [done, setDone] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const seenKey = JSON.stringify(invites);
  const [seen, setSeen] = useState(seenKey);
  if (seen !== seenKey) {
    setSeen(seenKey);
    const fresh = invites.filter((i) => !rows.some((r) => r.id === i.id));
    setRows([...rows.flatMap((r) => invites.find((i) => i.id === r.id) ?? (done[r.id] ? [r] : [])), ...fresh]);
  }
  const [busy, start] = useTransition();
  const lines = useRef<Record<string, HTMLSpanElement | null>>({});
  const answered = useRef<string | null>(null);
  useEffect(() => {
    if (!answered.current) return;
    lines.current[answered.current]?.focus();
    answered.current = null;
  }, [done]);
  // Not now takes the focused pill away: focus goes to the heading, or to the page's h1 once the section has gone.
  const heading = useRef<HTMLHeadingElement>(null);
  const dropped = useRef(false);
  useEffect(() => {
    if (!dropped.current) return;
    dropped.current = false;
    const to = heading.current ?? document.querySelector<HTMLElement>("main h1");
    if (!to) return;
    to.tabIndex = -1;
    to.focus();
  }, [hidden]);

  const accept = (id: string) => {
    setErrors((e) => ({ ...e, [id]: "" }));
    start(async () => {
      let r;
      try {
        r = await acceptInvite(id);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false as const, message: FAILED };
      }
      if (!r.ok) {
        const message = r.message;
        setErrors((e) => ({ ...e, [id]: message }));
        return;
      }
      const line = r.status === "started" ? STARTED : ACCEPTED;
      answered.current = id;
      setDone((d) => ({ ...d, [id]: line }));
    });
  };

  const shown = rows.filter((i) => !hidden.has(i.id));
  if (!shown.length) return null;
  return (
    <section className={styles.section}>
      <h2 ref={heading} tabIndex={-1} className={`${home.h2} ${styles.h2}`}>
        {title}
      </h2>
      {shown.map((i) => {
        const line = done[i.id] ?? (i.accepted ? ACCEPTED : null);
        return (
          <div key={i.id} className={styles.invite} data-wrap={dismiss || open || undefined}>
            <span aria-hidden="true" className={styles.mark}>
              {letter(i.hostName)}
            </span>
            <span className={styles.text}>
              <span className={styles.name}>{i.hostName}</span>
              <span className={home.small}>
                <Figs text={inviteLine(i)} />
              </span>
              {line && (
                <span
                  ref={(el) => {
                    lines.current[i.id] = el;
                  }}
                  tabIndex={-1}
                  role="status"
                  className={home.small}
                >
                  {line}
                </span>
              )}
              {errors[i.id] && (
                <span role="alert" className={styles.warn}>
                  {errors[i.id]}
                </span>
              )}
            </span>
            {!line && dismiss && (
              <button type="button" className={home.btn} disabled={busy} onClick={() => {
                  dropped.current = true;
                  setHidden((h) => new Set(h).add(i.id));
                }}
              >
                Not now
              </button>
            )}
            {!line && (
              <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy} onClick={() => accept(i.id)}>
                Accept
              </button>
            )}
            {open && line === STARTED && (
              <Link href={`/${i.hostId}`} className={`${home.glass} ${home.tall} ${styles.open}`}>
                Open {i.hostName}
              </Link>
            )}
          </div>
        );
      })}
    </section>
  );
}
