import type { bookHours } from "../../../home";
import { Figs } from "./figs";
import styles from "./home.module.css";

// When people book (pattern 55): a week of hours in Lilac strength, the peak ringed in Pearl. Its glass note sits in the row
// over the cells, by its column, so it covers none of them.
export function Hours({ v }: { v: NonNullable<ReturnType<typeof bookHours>> }) {
  const half = v.note.length * 3.6 + 12; // the note's, guessed a little wide
  const columns = { gridTemplateColumns: `repeat(${v.n}, minmax(0, 1fr))` };
  return (
    <section className={styles.section}>
      <div className={styles.headRow}>
        <h2 className={styles.h2}>When people book</h2>
        <span className={styles.small}>last 4 weeks</span>
      </div>
      <div className={styles.card}>
        <div role="img" aria-label={v.label} className={styles.hours}>
          <div className={styles.noteRow}>
            <span className={styles.tag} style={{ left: `clamp(${half}px, ${v.x * 100}%, calc(100% - ${half}px))` }}>
              <span>
                <Figs text={v.note} />
              </span>
            </span>
          </div>
          {v.rows.map((r) => (
            <div key={r.day} className={styles.dayRow}>
              <span className={styles.small}>{r.day}</span>
              <div className={styles.cells} style={columns}>
                {r.cells.map((c, i) => (
                  <span key={i} data-peak={c.peak ? "" : undefined} style={c.on ? { background: `rgb(var(--orbit-accent-rgb) / ${(0.16 + 0.84 * c.on).toFixed(2)})` } : undefined} />
                ))}
              </div>
            </div>
          ))}
          <div className={`num ${styles.hourAxis}`}>
            {v.axis.map((h, q) => (
              <span key={h} style={{ left: `${(Math.floor((q * v.n) / 4) / v.n) * 100}%` }}>
                {h}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
