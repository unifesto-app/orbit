"use client";

import { QR_PREFIX, qr, qrPath } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useEffectEvent, useState, useSyncExternalStore, useTransition } from "react";
import { claimQr, type Outcome, startQr } from "./actions";
import styles from "./login.module.css";

// Sign in by scanning (WEB9): a code the Orbit app scans, from Sign-in and security, and says yes to. Asked about every
// 2 seconds while the page is in view. A code lasts 2 minutes and is replaced by itself 4 times; then the page stops
// asking until someone wants a new one.
const EVERY = 2000;
const RENEWALS = 4;
const WIDE = "(min-width: 768px)"; // as `.scan`'s: a phone would be scanning itself

const wide = {
  subscribe(f: () => void) {
    const m = matchMedia(WIDE);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  },
  get: () => matchMedia(WIDE).matches,
};

type At = { scan: string; state: "waiting" | "scanned" | "no" | "stopped" };
type Props = { next: string; paused: boolean; onOutcome: (o: Outcome) => void };

export const Scan = (p: Props) => useSyncExternalStore(wide.subscribe, wide.get, () => false) && <Panel {...p} />;

function Panel({ next, paused, onOutcome }: Props) {
  const [at, setAt] = useState<At | null>(null);
  const [round, setRound] = useState(0); // a new one starts over: "New code", or coming back to the page
  const [, start] = useTransition(); // signed in, the action itself moves on, which needs a transition
  const held = useEffectEvent(() => paused || document.hidden);
  const claim = useEffectEvent((scan: string) => claimQr(scan, next));
  const done = useEffectEvent((o: Outcome) => onOutcome(o));

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let renewals = 0;
    const fresh = async () => {
      const q = await startQr().catch(() => null);
      if (!live) return;
      setAt(q && { scan: q.scan, state: "waiting" });
      if (q) timer = setTimeout(() => ask(q.scan), EVERY);
    };
    const ask = (scan: string) => {
      const later = () => void (timer = setTimeout(() => ask(scan), EVERY));
      if (held()) return later();
      start(async () => {
        const o = await claim(scan).catch((e: unknown) => {
          unstable_rethrow(e);
          return { qr: "lost" as const };
        });
        if (!live) return;
        if (!o.qr) return done(o); // signed in, with questions first; with none, the action has gone on
        if (o.qr === "over") {
          if (renewals++ < RENEWALS) return void fresh();
          return setAt((a) => a && { ...a, state: "stopped" });
        }
        if (o.qr === "refused") {
          done(o); // the API's word why, by the field
          return setAt((a) => a && { ...a, state: "stopped" });
        }
        if (o.qr === "no") return setAt((a) => a && { ...a, state: "no" });
        const state = o.qr;
        if (state !== "lost") setAt((a) => a && (a.state === state ? a : { ...a, state }));
        later();
      });
    };
    void fresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [round]);

  if (!at) return null; // no code (the API can't be reached, or doesn't have it yet): the field is enough
  const m = qr(QR_PREFIX + at.scan);
  const over = at.state === "no" || at.state === "stopped";
  return (
    <section aria-label="Sign in with your phone" className={styles.scan}>
      <div className={styles.code} data-tone="light" data-dim={at.state === "waiting" ? undefined : ""}>
        <svg role="img" aria-label="Code to scan with the Orbit app" viewBox={`-4 -4 ${m.length + 8} ${m.length + 8}`} shapeRendering="crispEdges">
          <path d={qrPath(m)} />
        </svg>
        {over && (
          <button type="button" className="button" onClick={() => setRound((n) => n + 1)}>
            New code
          </button>
        )}
      </div>
      <div role="status">
        <p className={styles.bold}>{at.state === "scanned" ? "Say yes on your phone" : at.state === "no" ? "You said no" : "Or scan with Orbit"}</p>
        <p className={styles.quiet}>{at.state === "scanned" ? "Orbit is asking you there." : at.state === "no" ? "This browser wasn’t signed in." : "In the app: Account, Sign-in and security, Sign in a browser."}</p>
      </div>
    </section>
  );
}
