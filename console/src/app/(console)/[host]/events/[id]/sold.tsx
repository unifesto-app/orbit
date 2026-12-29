"use client";

import type { SoldTotal } from "@orbit/contract";
import { useId, useState } from "react";
import type { soldBars } from "../../../../../event";
import { Bars } from "../../bars";
import home from "../../home.module.css";
import styles from "./event.module.css";

// Tickets sold (patterns 24 and 25): the running total with its moments marked, or the bars by day. An API without
// moments (`total` null) gets the bars alone, as Sold a day.
export function Sold({ bars, total }: { bars: NonNullable<ReturnType<typeof soldBars>>; total: SoldTotal | null }) {
  const [byDay, setByDay] = useState(false);
  const hid = useId();
  const axis = !total || byDay ? [bars.first, bars.mid, bars.last] : [total.first, total.last];
  return (
    <section className={styles.section} aria-labelledby={hid}>
      <div className={home.cardHead}>
        <h2 id={hid} className={home.h2}>
          {total ? "Tickets sold" : "Sold a day"}
        </h2>
        {total && (
          <div role="group" aria-label="Show" className={home.range}>
            <button type="button" aria-pressed={!byDay} onClick={() => setByDay(false)}>
              Total
            </button>
            <button type="button" aria-pressed={byDay} onClick={() => setByDay(true)}>
              By day
            </button>
          </div>
        )}
      </div>
      <div className={styles.card}>
        {!total || byDay ? (
          <Bars box="0 0 600 140" label={bars.label} rest={bars.path} lit={bars.lit} at={bars.at} />
        ) : (
          <div role="img" aria-label={total.label} className={styles.total}>
            <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
              <path d={total.path} vectorEffect="non-scaling-stroke" />
            </svg>
            {total.marks.map((m) => (
              <span key={m.x} aria-hidden="true">
                <span className={styles.stem} style={{ left: `${m.x}%`, height: m.y }} />
                <span className={styles.ring} style={{ left: `${m.x}%`, top: m.y }} />
                {m.from && (
                  <span className={styles.moment} data-from={m.from} style={{ left: `clamp(${m.half}px, ${m.x}%, calc(100% - ${m.half}px))` }}>
                    {m.label}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}
        <div className={home.axis}>
          {axis.filter(Boolean).map((x) => (
            <span key={x} className="num">
              {x}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
