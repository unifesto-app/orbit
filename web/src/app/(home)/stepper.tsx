"use client";

import { RoundButton } from "./detail";
import d from "./detail.module.css";

/** How many (web_take3.py stepper): − and + as glass circles, the count between them, and what it counts after. The
 * page holds the number; each button stops at its end. */
export function Stepper({ value, min = 0, max, onChange, label, size = 44 }: { value: number; min?: number; max: number; onChange: (n: number) => void; label?: React.ReactNode; size?: number }) {
  return (
    <div className={d.stepper}>
      <RoundButton label="One fewer" size={size} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <span aria-hidden="true">−</span>
      </RoundButton>
      <span className={`num ${d.count}`} aria-live="polite">
        {value}
      </span>
      <RoundButton label="One more" size={size} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <span aria-hidden="true">+</span>
      </RoundButton>
      {label && <span className={d.counts}>{label}</span>}
    </div>
  );
}
