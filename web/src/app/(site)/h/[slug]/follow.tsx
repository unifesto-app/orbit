"use client";

import { useToggle } from "../../../toggle";
import { followingNow, setFollowing } from "./actions";

// Follow, then Following once they do (toggle.ts: when it asks, and signed out).
export function Follow({ hostId, className, errorClassName }: { hostId: string; className: string; errorClassName: string }) {
  const { on, ready, error, tap } = useToggle(hostId, followingNow, setFollowing);
  return (
    <>
      <button type="button" className={className} aria-pressed={on} disabled={!ready} onClick={tap}>
        {on ? "Following" : "Follow"}
      </button>
      {error && (
        <p role="alert" className={errorClassName}>
          {error}
        </p>
      )}
    </>
  );
}
