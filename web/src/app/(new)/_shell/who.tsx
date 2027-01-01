"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { type Mine, me } from "./me";

// Who is looking, kept for every part of the page that says so, and marked on <html> for the CSS: data-in (signed in),
// data-young (under 21: globals.css hides 21+ events) and data-ticket (a ticket for today).
let mine: Mine | null = null; // the last answer, so moving between pages doesn't flash Sign in
const told = new Set<() => void>();
const subscribe = (f: () => void) => {
  told.add(f);
  return () => void told.delete(f);
};

/** Null until it's known, and when signed out. */
export const useMe = () =>
  useSyncExternalStore(
    subscribe,
    () => mine,
    () => null,
  );

/** The layout's one ask. Once, not on each move within the site; again on the way back from the (flow) pages, where
 * signing in happens (signing out loads the page afresh), and on the next page if it couldn't all be read. */
export function Who() {
  const path = usePathname();
  const done = useRef(false);
  useEffect(
    () => () => {
      done.current = false;
    },
    [],
  );
  useEffect(() => {
    if (done.current) return;
    let live = true;
    me().then(
      (x) => {
        if (!live) return;
        done.current = x?.young !== null;
        mine = x;
        const html = document.documentElement;
        html.toggleAttribute("data-in", !!x);
        html.toggleAttribute("data-ticket", !!x?.ticket);
        if (x?.young !== null) html.toggleAttribute("data-young", !!x?.young); // unread: as it was
        for (const f of told) f();
      },
      () => {}, // no answer: as it was, and the next page asks again
    );
    return () => {
      live = false;
    };
  }, [path]);
  return null;
}
