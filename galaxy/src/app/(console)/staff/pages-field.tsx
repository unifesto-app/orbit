"use client";

import { pageGroups, type StaffPage } from "@orbit/contract";
import { useEffect, useRef, useState } from "react";
import { ui } from "../../ui";
import styles from "./pages-field.module.css";

// A role's pages, ticked one by one under each section, with the section's own box ticking all of it (owner, 8 Dec 2026:
// "need each section/page access"). Each ticked page is sent as a `permission`. The ticks are state, so the form's reset
// (React's, after a save) puts them back to the role's own, else New role would start with the last role's pages.
export function PagesField({ held = [] }: { held?: readonly StaffPage[] }) {
  const [on, setOn] = useState(() => new Set<StaffPage>(held));
  const box = useRef<HTMLDivElement>(null);
  const seed = held.join();
  useEffect(() => {
    const form = box.current?.closest("form");
    const reset = () => setOn(new Set(seed ? (seed.split(",") as StaffPage[]) : []));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [seed]);
  const set = (pages: StaffPage[], to: boolean) =>
    setOn((now) => {
      const next = new Set(now);
      for (const p of pages) if (to) next.add(p);
      else next.delete(p);
      return next;
    });
  return (
    <div ref={box}>
      {pageGroups.map((g) => {
        const pages = g.pages.map((p) => p.page);
        const all = pages.every((p) => on.has(p));
        const some = !all && pages.some((p) => on.has(p));
        return (
          <fieldset key={g.title} className={styles.group}>
            <legend>
              <label className={ui.row}>
                <input
                  type="checkbox"
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = some;
                  }}
                  onChange={(e) => set(pages, e.target.checked)}
                />{" "}
                {g.title}
              </label>
            </legend>
            {g.pages.map((p) => (
              <label key={p.page} className={ui.row}>
                <input type="checkbox" name="permission" value={p.page} checked={on.has(p.page)} onChange={(e) => set([p.page], e.target.checked)} /> {p.label}
              </label>
            ))}
          </fieldset>
        );
      })}
    </div>
  );
}
