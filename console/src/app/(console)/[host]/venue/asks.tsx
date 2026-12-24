"use client";

import type { VenueEventAsk } from "@orbit/contract";
import { unstable_rethrow } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { askLine } from "../../../../venue";
import { Figs } from "../figs";
import home from "../home.module.css";
import t from "../today.module.css";
import { answerAsk, type Said } from "./actions";
import { useArm } from "./arm";
import styles from "./venue.module.css";

const FAILED = "Couldn't do that. Try again.";

// At your venue (VenueSetup.dc.html): events asking to be held here, Decline (two clicks) or Accept; and the ones held,
// Let go (two clicks). Neither no can be undone: the host asks again.
export function Asks({ host, asks }: { host: string; asks: VenueEventAsk[] }) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className={`${home.h2} ${styles.h2}`}>
        At your venue
      </h2>
      {asks.map((a) => (
        <Ask key={a.id} host={host} a={a} />
      ))}
    </section>
  );
}

function Ask({ host, a }: { host: string; a: VenueEventAsk }) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const arm = useArm();
  const { title, line } = askLine(a);
  const held = a.status === "held";
  const go = (verb: "accept" | "decline" | "release") =>
    start(async () => {
      let r: Said;
      try {
        r = await answerAsk(host, a.id, verb);
      } catch (x) {
        unstable_rethrow(x);
        r = { ok: false, message: FAILED };
      }
      setSaid(r.ok ? null : r.message);
    });
  const no = () => {
    if (busy) return;
    setSaid(null);
    if (arm.click()) go(held ? "release" : "decline");
  };

  return (
    <div className={styles.ask}>
      <span className={styles.askText}>
        <span className={styles.title}>{title}</span>
        <span className={home.small}>
          <Figs text={line} />
        </span>
        {a.note && <span className={home.small}>{a.note}</span>}
        {said && (
          <span role="alert" className={home.warn}>
            <Figs text={said} />
          </span>
        )}
      </span>
      <span className={home.btns}>
        <button type="button" className={`${home.btn} ${t.go}`} disabled={busy} onClick={no}>
          {held ? (arm.armed ? "Let go? Click again" : "Let go") : arm.armed ? "Decline? Click again" : "Decline"}
        </button>
        {!held && (
          <button type="button" className={`${home.btn} ${home.glass} ${t.go}`} disabled={busy} onClick={() => (arm.disarm(), setSaid(null), go("accept"))}>
            Accept
          </button>
        )}
      </span>
    </div>
  );
}
