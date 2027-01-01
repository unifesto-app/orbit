"use client";

import Link from "next/link";
import { useState } from "react";
import { timeUp } from "../../format";
import glass from "../_shell/glass.module.css";
import type { TodayTicket } from "../_shell/mine";
import { useMe } from "../_shell/who";
import s from "./banner.module.css";
import { dayWord } from "./rules";
import tall from "./ticket-tall.webp";
import wide from "./ticket-wide.webp";

/** Today's ticket over the brand line, for whoever holds one. It lies in the line's own box, so nothing under it moves. */
export function TicketBanner() {
  const mine = useMe();
  return mine?.ticket ? <Drawn ticket={mine.ticket} first={mine.first} /> : null;
}

// Its own component, as it reads the clock: the server never draws it, and a clock read in the prerender fails the build
function Drawn({ ticket: { title, venue, startsAt, link }, first }: { ticket: TodayTicket; first: string | null }) {
  const [now] = useState(() => Date.now());
  const at = timeUp(startsAt).replace(/ [AP]M$/, "");
  const name = first ? `, ${first}` : "";
  return (
    <div className={s.ticket}>
      <picture>
        <source media="(width >= 1080px)" srcSet={wide.src} />
        <img src={tall.src} alt="" />
      </picture>
      <div className={s.words}>
        <h2>
          {Date.parse(startsAt) <= now ? (
            <>It’s on now{name}</>
          ) : (
            <>
              See you at <span className="num">{at}</span> {dayWord(now)}
              {name}
            </>
          )}
        </h2>
        <p>{venue ? `${title}, ${venue}.` : `${title}.`}</p>
      </div>
      <Link href={`/t/${link}`} prefetch={false} className={`${glass.btn} ${glass.ink}`}>
        Open your ticket
      </Link>
    </div>
  );
}
