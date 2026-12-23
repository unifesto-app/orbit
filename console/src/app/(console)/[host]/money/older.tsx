"use client";

import { Children, useEffect, useRef, useState } from "react";
import { Figs } from "../figs";
import styles from "./money.module.css";

// A list's first `shown` rows, then its Show older link, which shows the rest and puts focus on the first of them (the
// link itself is gone). The rest sit in a box with no box of its own (display: contents), so the list's layout holds.
export function Older({ shown, more, children }: { shown: number; more: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const rest = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = rest.current?.firstElementChild;
    if (!open || !(first instanceof HTMLElement)) return;
    first.tabIndex = -1;
    first.focus();
  }, [open]);
  const rows = Children.toArray(children);
  return (
    <>
      {rows.slice(0, shown)}
      {open && (
        <div ref={rest} className={styles.rest}>
          {rows.slice(shown)}
        </div>
      )}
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
