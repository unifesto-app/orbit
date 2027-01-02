"use client";

import type { ReadClip } from "@orbit/contract";
import { useLayoutEffect, useState } from "react";
import glass from "../_shell/glass.module.css";
import s from "./player.module.css";

// Hear them first (APP24), on a performer's and an act's page: Play, then the service's own player in its place. Nothing
// loads from Spotify, YouTube or Instagram before the tap (the privacy page says so), and the player's address is the
// one readClip makes, never the stored text. `on`: the service's name.

// The button that had the focus is gone. One function, so a later render doesn't take the focus again.
const focus = (el: HTMLIFrameElement | null) => el?.focus();

/** `picture`: what it shows until it plays. Without one it's only the round button and its words. */
export function Player({ clip, on, name, picture }: { clip: ReadClip; on: string; name: string; picture: string | null }) {
  const [playing, setPlaying] = useState(false);
  // Next keeps a page it leaves alive and hidden (React's Activity), where the player would play on unseen. Hidden, it stops.
  useLayoutEffect(() => () => setPlaying(false), []);
  const play = (
    <button type="button" aria-label={`Play on ${on}`} className={`${glass.btn} ${glass.bright} ${s.play}`} onClick={() => setPlaying(true)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5v14l11-7z" />
      </svg>
    </button>
  );
  return (
    <div className={s.player} data-picture={picture ? "" : undefined} data-play={playing ? clip.kind : undefined}>
      {(picture || playing) && (
        <div className={s.stage}>
          {playing && (
            <iframe
              ref={focus}
              src={clip.embed}
              title={`${name} on ${on}`}
              loading="lazy"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
              referrerPolicy="strict-origin-when-cross-origin" // YouTube plays nothing without one
            />
          )}
          {/* It stays while it fades over the player */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {picture && <img src={picture} alt="" loading="lazy" />}
          {!playing && play}
        </div>
      )}
      <div className={s.row}>
        {!picture && !playing && play}
        <div className={s.says}>
          <h2>Hear them first</h2>
          <p>
            {playing ? "Playing" : "Plays here,"} from {on}
          </p>
          {!picture && !playing && <Open on={on} href={clip.url} />}
        </div>
        {(picture || playing) && <Open on={on} href={clip.url} />}
      </div>
    </div>
  );
}

const Open = ({ on, href }: { on: string; href: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={s.open}>
    Open on {on}
  </a>
);
