"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { isIn } from "../(flow)/login/actions";
import { isYoung } from "./young-ask";

// Marks <html data-young> when whoever is signed in is under 21, so globals.css hides the 21+ events (age.ts). It asks
// after the page has drawn, as the header's link does, so the pages stay cached and the same for everyone; the API's
// booking check is the real gate. Asked once, not on each move within the site; again on the way back from the (flow)
// pages, where signing in happens (signing out loads the page afresh), and on the next page if it couldn't be read.
export function Young() {
  const path = usePathname();
  const told = useRef(false);
  useEffect(
    () => () => {
      told.current = false;
    },
    [],
  );
  useEffect(() => {
    if (told.current) return;
    let live = true;
    isIn() // its own ask: the header's answers with the last one when it fails, which would read as signed out
      .then((signedIn) => signedIn && isYoung())
      .then(
        (young) => {
          if (!live || young === null) return;
          told.current = true;
          document.documentElement.toggleAttribute("data-young", young);
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [path]);
  return null;
}
