"use client";

import { MAX_QUERY } from "@orbit/contract";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import glass from "./glass.module.css";
import { CloseIcon, SearchIcon } from "./icons";
import s from "./navbar.module.css";

/** The search field that takes the navbar's place on a tablet and a phone. A popover: Esc, a tap outside and the close
 * button shut it natively. */
export function Search({ id }: { id: string }) {
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    const el = form.current;
    // As the menu: never left open on a kept page. Asked first, as a browser without popovers (iOS 16) throws on the selector
    return () => void (el && "hidePopover" in el && el.matches(":popover-open") && el.hidePopover());
  }, []);
  return (
    <form ref={form} id={id} popover="auto" action="/explore" role="search" className={`${s.over} ${glass.blur} ${glass.paint} ${glass.dark}`}>
      <SearchIcon />
      <input
        // The attribute, not React's autoFocus (which only focuses on mount): opening a popover focuses what has it, in
        // the tap itself, so a phone brings up its keyboard.
        ref={(el) => el?.setAttribute("autofocus", "")}
        type="search"
        name="q"
        maxLength={MAX_QUERY}
        aria-label="Search Orbit"
        placeholder="Search what’s on"
        enterKeyHint="search"
      />
      <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label="Close search" className={`${s.icon} ${s.shut} ${glass.paint} ${glass.dark}`}>
        <CloseIcon />
      </button>
    </form>
  );
}

/** What opens it. In a browser from before popovers (2024) it goes to Explore, which has its own field. */
export function SearchButton({ id, className }: { id: string; className: string }) {
  const router = useRouter();
  return <button type="button" popoverTarget={id} aria-label="Search" className={className} onClick={() => "popover" in HTMLElement.prototype || router.push("/explore")} />;
}
