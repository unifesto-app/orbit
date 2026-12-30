import type { InputHTMLAttributes, ReactNode } from "react";
import styles from "./tick-row.module.css";

// One role, or one paper, to tick in Staff's panels: its name over what it is, and a word on the right. The whole row is
// the label.
export function TickRow({ title, sub, side, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "title"> & { title: string; sub: ReactNode; side?: ReactNode }) {
  return (
    <label className={styles.row}>
      <input {...input} type="checkbox" className={styles.box} />
      <span className={styles.words}>
        <span className={styles.title}>{title}</span>
        <span className={styles.sub}>{sub}</span>
      </span>
      {side && <span className={styles.side}>{side}</span>}
    </label>
  );
}

// The rows under their title, which only a screen reader hears when `quiet` (the panel's title already says it).
export function TickRows({ title, quiet, children }: { title: string; quiet?: boolean; children: ReactNode }) {
  return (
    <fieldset className={styles.rows}>
      <legend className={quiet ? styles.quiet : styles.legend}>{title}</legend>
      {children}
    </fieldset>
  );
}
