import { useId } from "react";
import type { Lit } from "../../../home";
import { Figs } from "./figs";
import styles from "./home.module.css";

// A bar chart with one bar lit (pattern 25): the event's Sold a day and Money's Earned a week. `box` is the svg's own,
// drawn at its height in px and stretched to the card's width; `at`: the lit bar's middle, in percent from the right. The
// tag is centred on it, or as near as keeps its (roughly guessed) width inside the chart, hidden (₹••,•••) or not.
export function Bars({ box, label, rest, lit, at }: { box: string; label: string; rest: string; lit: Lit | null; at: number }) {
  const id = useId();
  return (
    <div role="img" aria-labelledby={id} className={styles.bars}>
      <span id={id} className="said">
        <Figs text={label} />
      </span>
      <svg viewBox={box} height={box.split(" ")[3]} preserveAspectRatio="none" aria-hidden="true">
        <path d={rest} className={styles.grey} />
        {lit && <path d={lit.d} className={styles.lit} />}
      </svg>
      {lit && (
        <span aria-hidden="true" className={styles.tag} style={{ bottom: lit.up, right: `max(${Math.max(lit.tag.length, 7) * 4 + 12}px, ${at}%)` }}>
          <Figs text={lit.tag} />
        </span>
      )}
    </div>
  );
}
