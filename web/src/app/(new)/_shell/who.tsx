"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { forgetTickets } from "../_ticket/forget";
import { me } from "./me";
import { heard, type Mine } from "./mine";

// Who is looking, kept for every part of the page that says so, and marked on <html> for the CSS: data-in (signed in),
// data-young (under 21: globals.css hides 21+ events) and data-ticket (a ticket for today).
type Known = Mine & { at: number }; // when it was asked, which the ticket's words go by
let mine: Known | null = null; // the last answer, so moving between pages doesn't flash Sign in
let known = false; // whether it's been answered: null alone is also "not asked yet"
const told = new Set<() => void>();
const subscribe = (f: () => void) => {
  told.add(f);
  return () => void told.delete(f);
};
const say = (x: Known | null) => {
  mine = x;
  known = true;
  const html = document.documentElement;
  html.toggleAttribute("data-in", !!x);
  html.toggleAttribute("data-ticket", !!x?.ticket);
  for (const f of told) f();
};

/** Null until it's known, and when signed out. */
export const useMe = () =>
  useSyncExternalStore(
    subscribe,
    () => mine,
    () => null,
  );

/** Whether it's known who is looking, or that nobody is signed in. */
export const useKnown = () =>
  useSyncExternalStore(
    subscribe,
    () => known,
    () => false,
  );

// Shared by every frame: the (new) and the (home) layouts each have a Who, and a move between them swaps one for the other
const asked = { done: false, at: 0 };
let frames = 0;
/** No frame is left: they've gone to a (flow) page, where someone else may sign in, so the name and the ticket go. */
const left = () => {
  if (frames) return;
  asked.done = false;
  asked.at = 0;
  if (mine) say({ ...mine, initials: null, first: null, ticket: undefined });
  known = false; // whoever comes back is asked about before Home says anything to them
};

const AGAIN = 60_000; // a page looked at again after this long asks again: signed out in another tab, or the day went on

/** The layout's ask: once, not on each move within the site; again on the next page if it couldn't all be read, when the
 * page is looked at again, and on the way back from the (flow) pages, where signing in happens (signing out loads the page
 * afresh). Leaving for those drops the name and the ticket, as someone else may come back. */
export function Who() {
  const path = usePathname();
  useEffect(() => {
    frames++;
    return () => {
      frames--;
      setTimeout(left); // once the next page's own frame, if it has one, is in
    };
  }, []);
  useEffect(() => {
    let live = true;
    const ask = () => {
      const at = Date.now();
      asked.at = at;
      me().then(
        (x) => {
          if (!x) void forgetTickets("mine"); // signed out, here or from somewhere else
          if (!live) return;
          const now = heard(mine, x);
          asked.done = now.done;
          if (now.young !== null) document.documentElement.toggleAttribute("data-young", now.young);
          say(now.mine && { ...now.mine, at });
        },
        () => {}, // no answer: as it was, and the next page asks again
      );
    };
    const back = () => document.visibilityState === "visible" && Date.now() - asked.at > AGAIN && ask();
    if (!asked.done) ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", back);
    };
  }, [path]);
  return null;
}
