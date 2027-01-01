"use client";

import { useLayoutEffect, useRef } from "react";
import glass from "../_shell/glass.module.css";
import { CloseIcon, DownIcon } from "../_shell/icons";
import s from "./menu.module.css";

/** A filter with a menu of links: under it on a laptop, a sheet from the foot of a tablet or a phone. A popover, so Esc, a
 * press outside and the cross shut it natively, and it opens without this script. `widest`: its longest word, so
 * the filter keeps its width whatever is picked. */
export function Menu({ id, label, title, widest, lit, children }: { id: string; label: string; title: string; widest: string; lit: boolean; children: React.ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  const hide = () => {
    const el = menu.current;
    if (!el) return;
    el.removeAttribute("data-open");
    // Asked first, as a browser without popovers (iOS 16) throws on the selector
    if ("hidePopover" in el && el.matches(":popover-open")) el.hidePopover();
  };
  // Next keeps a page it left, and this one would come back with its menu open
  useLayoutEffect(() => hide, []);
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        className={`${glass.btn} ${lit ? glass.bright : glass.clear} ${s.filter}`}
        // iOS 16 has no popovers: the same menu, shut by its cross or a pick
        onClick={() => "popover" in HTMLElement.prototype || menu.current?.toggleAttribute("data-open")}
      >
        <span className={s.word} data-widest={widest}>
          <span>{label}</span>
        </span>
        <DownIcon className={s.down} />
      </button>
      <div ref={menu} id={id} popover="auto" className={s.menu} onClick={(e) => (e.target as Element).closest("a") && hide()}>
        <div className={s.head}>
          <h2>{title}</h2>
          <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label="Close" className={`${s.shut} ${glass.paint} ${glass.clear}`} onClick={hide}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}
