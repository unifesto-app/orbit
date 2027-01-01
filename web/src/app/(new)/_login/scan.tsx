"use client";

import { QR_PREFIX, qr, qrPath } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useState, useSyncExternalStore, useTransition } from "react";
import glass from "../_shell/glass.module.css";
import { claimQr, type Outcome, signOut, startQr } from "./actions";
import s from "./scan.module.css";

// Sign in by scanning (WEB9): a code the Orbit app scans, from Sign-in and security, and says yes to. Asked about every
// 2 seconds while the page is in view. A code lasts 2 minutes and is replaced by itself 4 times; then the page stops
// asking until someone wants a new one. It stands where the photo does; with no code to show, the photo's there.
const EVERY = 2000;
const RENEWALS = 4;
const WIDE = "(min-width: 768px)"; // a phone would be scanning itself

const wide = {
  subscribe(f: () => void) {
    const m = matchMedia(WIDE);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  },
  get: () => matchMedia(WIDE).matches,
};

type At = { scan: string; state: "waiting" | "scanned" | "no" | "stopped" };
type Props = { next: string; paused: boolean; onOutcome: (o: Outcome) => void; children: ReactNode };

const SAYS: Record<At["state"], [string, string]> = {
  waiting: ["Or scan with Orbit", "In the app: Account, Sign-in and security, Sign in a browser."],
  scanned: ["Say yes on your phone", "Orbit is asking you there."],
  no: ["You said no", "This browser wasn’t signed in."],
  stopped: ["That code ran out", "Get a new one to scan."],
};

export const Scan = (p: Props) => (useSyncExternalStore(wide.subscribe, wide.get, () => false) ? <Panel {...p} /> : p.children);

function Panel({ next, paused, onOutcome, children }: Props) {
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
        if (!live) return void ("go" in o && o.go && signOut().catch(() => {})); // the page has gone on without it: undone
        if (!o.qr) return done(o); // signed in, with questions first; with none, the action has gone on
        if (o.qr === "over") {
          if (renewals++ < RENEWALS) return void fresh();
          return setAt((a) => a && { ...a, state: "stopped" });
        }
        if (o.qr === "refused") {
          done(o); // the API's word why, under the field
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

  if (!at) return children; // no code (the API can't be reached, or doesn't have it yet): the field is enough
  const m = qr(QR_PREFIX + at.scan);
  const over = at.state === "no" || at.state === "stopped";
  const [title, line] = SAYS[at.state];
  return (
    <section aria-label="Sign in with your phone" className={s.scan}>
      <svg role="img" aria-label="Code to scan with the Orbit app" viewBox={`-4 -4 ${m.length + 8} ${m.length + 8}`} shapeRendering="crispEdges" className={s.code}>
        <path d={qrPath(m)} data-dim={at.state !== "waiting" || undefined} />
      </svg>
      <div role="status" className={s.words}>
        <h2>{title}</h2>
        <p>{line}</p>
        {over && (
          <button type="button" className={`${glass.btn} ${glass.clear}`} onClick={() => setRound((n) => n + 1)}>
            New code
          </button>
        )}
      </div>
    </section>
  );
}
