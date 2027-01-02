"use client";

import { timeUp } from "../../format";
import glass from "../_shell/glass.module.css";
import { useMe } from "../_shell/who";
import s from "./banner.module.css";
import { dayWord } from "./rules";
import tall from "./ticket-tall.webp";
import wide from "./ticket-wide.webp";

/** Today's ticket over the brand line, for whoever holds one. It lies in the line's own box, so nothing under it moves. */
export function TicketBanner() {
  const mine = useMe();
  if (!mine?.ticket) return null;
  const { first, at: now } = mine; // the clock as it was asked: one read while drawing would fail the prerender
  const { title, venue, startsAt, link } = mine.ticket;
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
      {/* A full load, so the ticket's own headers, no-referrer among them, hold from the start */}
      <a href={`/t/${link}`} className={`${glass.btn} ${glass.ink}`}>
        Open your ticket
      </a>
    </div>
  );
}
