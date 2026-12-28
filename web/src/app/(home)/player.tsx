"use client";

import type { ReadClip } from "@orbit/contract";
import { useLayoutEffect, useState } from "react";
import { Out } from "./detail";
import s from "./player.module.css";

// Hear them first (APP24), on a person's and an act's page: Play, then the service's own player in its place. Nothing
// loads from Spotify, YouTube or Instagram before the tap (the privacy page says so), and the player's address is the
// one readClip makes, never the stored text. `on`: the service's name.

// The button that had the focus is gone. One function, so a later render doesn't take the focus again.
const focus = (el: HTMLIFrameElement | null) => el?.focus();

export function Player({ clip, on, name }: { clip: ReadClip; on: string; name: string }) {
  const [playing, setPlaying] = useState(false);
  // Next keeps a page it leaves alive and hidden (React's Activity), where the player would play on unseen. Hidden, it stops.
  useLayoutEffect(() => () => setPlaying(false), []);
  return (
    <>
      {playing && (
        <iframe
          ref={focus}
          src={clip.embed}
          title={`${name} on ${on}`}
          className={`${s.frame} ${s[clip.kind]}`}
          loading="lazy"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
          referrerPolicy="strict-origin-when-cross-origin" // YouTube plays nothing without one
        />
      )}
      <div className={s.row}>
        {!playing && (
          <button type="button" className={`button ${s.go}`} onClick={() => setPlaying(true)}>
            Play on {on}
          </button>
        )}
        <Out href={clip.url} className={s.go}>
          Open on {on}
        </Out>
      </div>
    </>
  );
}
