"use client";

import { createContext, use } from "react";
import { useToggle } from "../../../toggle";
import { followingNow, setFollowing } from "./actions";
import s from "./host.module.css";
import { errorLines } from "./parts";

// Follow, then Following with a Lilac tick once they do (toggle.ts: when it asks, and signed out); the label says which,
// so no aria-pressed. The page draws it in
// two places (plan F52 W34), beside Share on a desktop and in the bar along the bottom on a phone, so Follows holds the
// one state all the parts read, as Saves does on the Event page: one ask, and a tap on either shows on both.
const Followed = createContext<ReturnType<typeof useToggle> | null>(null);

export function Follows({ hostId, children }: { hostId: string; children: React.ReactNode }) {
  return <Followed value={useToggle(hostId, followingNow, setFollowing)}>{children}</Followed>;
}

export function Follow({ className }: { className: string }) {
  const { on, ready, tap } = use(Followed)!;
  return (
    <button type="button" className={`button ${s.follow} ${className}`} disabled={!ready} onClick={tap}>
      {on && (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" className={s.tick}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      )}
      {on ? "Following" : "Follow"}
    </button>
  );
}

const HOME = "Their new events land on your Home";

/** Under the desktop buttons: the Home line, or what went wrong in its place, a bold line over a grey one. The phone
 * keeps the Home line; its bar says what went wrong. */
export function FollowNote() {
  const { error } = use(Followed)!;
  if (!error) return <p className={s.home}>{HOME}</p>;
  const [bold, grey] = errorLines(error);
  return (
    <>
      <div role="alert" className={`${s.said} ${s.desk}`}>
        <p className={s.bold}>{bold}</p>
        {grey && <p className={s.grey}>{grey}</p>}
      </div>
      <p className={`${s.home} ${s.phone}`}>{HOME}</p>
    </>
  );
}

/** The phone bar's words: `children` (the count, or the name over the kind), or what went wrong in their place, each
 * line cut to one (small call 10). */
export function FollowWho({ children }: { children: React.ReactNode }) {
  const { error } = use(Followed)!;
  if (!error) return children;
  const [bold, grey] = errorLines(error);
  return (
    <span role="alert" className={s.barSaid}>
      <span className={s.bold}>{bold}</span>
      {grey && <span className={s.grey}>{grey}</span>}
    </span>
  );
}
