"use client";

import { useState } from "react";
import glass from "../_shell/glass.module.css";
import s from "./fold.module.css";

/** A list with its first few showing, and the rest (each marked data-rest) behind `all`, "All 24 clubs". Null when there
 * are no more. Without script they all show. */
export function Fold({ all, className, children }: { all: string | null; className: string | undefined; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!all) return children;
  return (
    <div className={s.fold} data-open={open ? "" : undefined}>
      {children}
      <div className={className}>
        <button type="button" aria-expanded={open} className={`${glass.btn} ${glass.clear}`} onClick={() => setOpen(!open)}>
          {open ? "Show fewer" : all}
        </button>
      </div>
      <noscript>
        <style>{"[data-rest]{display:revert!important}"}</style>
      </noscript>
    </div>
  );
}
