"use client";

import { useId, useState } from "react";
import type { Range, SalesView } from "../../../home";
import { Figs } from "./figs";
import styles from "./home.module.css";

// Sales: the earnings over the last 7 or 30 days, worked out on the server for both; the toggle picks one.
export function Sales({ week, month }: { week: SalesView; month: SalesView }) {
  const [range, setRange] = useState<Range>("month");
  const v = range === "week" ? week : month;
  const wash = useId();
  return (
    <section className={styles.section}>
      <h2 className={styles.h2}>Sales</h2>
      <div className={styles.figure}>
        <div className={styles.figureTop}>
          <span className={`num ${styles.big}`}><Figs text={v.amount} big /></span>
          {v.change && <span className={`num ${styles.pill}`}>{v.change}</span>}
        </div>
        <span className={styles.small}>
          <Figs text={v.line} />
        </span>
      </div>
      {month.chart && (
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span className={styles.dim}>Tickets sold a day</span>
            <div role="group" aria-label="Range" className={styles.range}>
              <button type="button" aria-pressed={range === "week"} onClick={() => setRange("week")}>
                Week
              </button>
              <button type="button" aria-pressed={range === "month"} onClick={() => setRange("month")}>
                Month
              </button>
            </div>
          </div>
          <div className={styles.chart}>
            <svg viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label={v.label}>
              <defs>
                <linearGradient id={wash} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" className={styles.wash0} />
                  <stop offset="1" className={styles.wash1} />
                </linearGradient>
              </defs>
              <path d={v.area} fill={`url(#${wash})`} />
              <path d={v.path} className={styles.stroke} vectorEffect="non-scaling-stroke" />
            </svg>
            <span aria-hidden="true" className={styles.dot} style={{ top: v.dotTop }} />
          </div>
          <div className={styles.axis}>
            <span className="num">{v.ax0}</span>
            <span className="num">{v.ax1}</span>
            <span>Today</span>
          </div>
        </div>
      )}
    </section>
  );
}
