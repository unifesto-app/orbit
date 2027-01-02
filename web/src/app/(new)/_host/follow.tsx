"use client";

import { createContext, use, useEffect, useRef, useState } from "react";
import { followingNow, setFollowing } from "../../(home)/h/[slug]/actions";
import { useToggle } from "../../toggle";
import glass from "../_shell/glass.module.css";
import s from "./follow.module.css";

// Follow, then Following with a tick once they do (toggle.ts: when it asks, and signed out); the label says which, so no
// aria-pressed. It's in two places, under the name and in the bar that brings it back, so Follows holds the one state both
// read: one ask, and a tap on either shows on both.

type Held = ReturnType<typeof useToggle> & {
  head: React.RefObject<HTMLButtonElement | null>; // the one under the name, which the bar stands in for
  bar: boolean; // the bar is showing
  tapped: boolean; // they've pressed it on this visit
};
const Followed = createContext<Held | null>(null);

export function Follows({ hostId, children }: { hostId: string; children: React.ReactNode }) {
  const it = useToggle(hostId, followingNow, setFollowing);
  const head = useRef<HTMLButtonElement>(null);
  const [away, setAway] = useState(false);
  const [tapped, setTapped] = useState(false);
  useEffect(() => {
    const look = new IntersectionObserver((all) => {
      const { isIntersecting, boundingClientRect } = all.at(-1)!;
      setAway(!isIntersecting && boundingClientRect.top < 100);
    });
    look.observe(head.current!);
    return () => {
      look.disconnect();
      // Next keeps a page that was left, and its bar would go on making room under the next one's footer
      setAway(false);
      setTapped(false);
    };
  }, []);
  // Nothing to bring back to someone who follows them already
  const bar = away && (!it.on || tapped);
  const error = it.error?.replaceAll("'", "’"); // the API's own words, set as the page's are
  const tap = () => {
    if (!it.ready) return;
    setTapped(true);
    it.tap();
  };
  return (
    <Followed value={{ ...it, error, tap, head, bar, tapped }}>
      {children}
      {/* Once, wherever it's shown */}
      <p role="alert" className="sr-only">
        {error}
      </p>
    </Followed>
  );
}

/** `head`: the one under the name. */
export function Follow({ head }: { head?: true }) {
  const it = use(Followed)!;
  return (
    <button type="button" ref={head && it.head} aria-disabled={!it.ready} onClick={it.tap} className={`${glass.btn} ${it.on ? glass.clear : glass.bright} ${s.follow}`} data-tapped={it.tapped ? "" : undefined}>
      {it.on && (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      )}
      {it.on ? "Following" : "Follow"}
    </button>
  );
}

/** Beside Follow: what following does, once they do, or why it didn't go through. */
export function FollowSays() {
  const { on, error } = use(Followed)!;
  if (error) return <p className={`${s.says} ${s.error}`}>{error}</p>;
  return on ? <p className={s.says}>Their new events land on your Home</p> : null;
}

/** Follow, back at the foot of the window once the one under the name has scrolled away, with the host's next night
 * (`children`) or why it didn't go through. */
export function FollowBar({ name, children }: { name: string; children: React.ReactNode }) {
  const { bar, error } = use(Followed)!;
  return (
    <div role="region" aria-label="Follow" className={`${glass.btn} ${s.bar}`} data-on={bar ? "" : undefined} inert={!bar}>
      <p className={s.words}>
        <span className={s.name}>{name}</span>
        <span className={s.next}>{error ?? children}</span>
      </p>
      <Follow />
    </div>
  );
}
