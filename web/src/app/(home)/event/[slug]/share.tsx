"use client";

import { useRef, useState } from "react";
import { Icon } from "../../../icons";

// Share: the phone's share sheet where there is one, else the link copied, with a short "Link copied" that a screen
// reader hears too (the status line is always there, so its words are announced when they change).
export function useShare(title: string, path: string) {
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (s: string) => {
    setNote(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(""), 2500);
  };
  const share = async () => {
    const url = `${location.origin}${path}`;
    if (navigator.share) {
      try {
        return await navigator.share({ title, url });
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // they closed the sheet
      }
    }
    await navigator.clipboard.writeText(url).then(
      () => say("Link copied"),
      () => say("Couldn’t copy the link"),
    );
  };
  return { note, share };
}

/** The share glyph, or `label` in its place (a ticket's pills). */
export function Share({ title, path, className, noteClassName, label }: { title: string; path: string; className: string; noteClassName: string; label?: string }) {
  const { note, share } = useShare(title, path);
  return (
    <>
      <button type="button" className={className} aria-label={label ? undefined : "Share"} onClick={share}>
        {label ?? <Icon name="share" size={21} />}
      </button>
      <span role="status" className={noteClassName}>
        {note}
      </span>
    </>
  );
}
