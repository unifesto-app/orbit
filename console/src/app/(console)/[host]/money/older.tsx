"use client";

import { Children, useState } from "react";
import { Figs } from "../figs";
import styles from "./money.module.css";

// A list's first `shown` rows, then its Show older link, which shows the rest.
export function Older({ shown, more, children }: { shown: number; more: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const rows = Children.toArray(children);
  return (
    <>
      {open ? rows : rows.slice(0, shown)}
      {!open && more && (
        <button type="button" className={styles.older} onClick={() => setOpen(true)}>
          <span>
            <Figs text={more} />
          </span>
        </button>
      )}
    </>
  );
}
