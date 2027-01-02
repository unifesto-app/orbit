"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useShare } from "../../(home)/event/[slug]/share";
import { calendarLink, day, directions, timeUp } from "../../format";
import { letters } from "../_event/rules";
import { tall } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { VerifiedIcon } from "../_shell/icons";
import { Qr } from "./qr";
import { type Card, cardOf, codeFirst, greet, type Just, openOf, paidOf, type Shown, spoken, stateOf, till, typeOf, waysOf } from "./rules";
import s from "./ticket.module.css";

// A ticket, drawn: getting in beside getting there. The live page (ticket.tsx) and the saved one (saved.tsx) both draw it.

/** What a ticket has changed to while the page was open, for the moves of ticket-motion. */
export type Moved = {
  /** The halves have changed places. */
  swapped?: boolean;
  /** How many it admitted before. */
  was?: string;
  /** Its light is going out: everyone is in, and the code stands until it has. */
  dims?: boolean;
  /** The host has said something new. */
  said?: boolean;
};

export function View({ t, now, just, signedIn, moved = {}, again }: { t: Shown; now: number; just?: Just | null; signedIn: boolean; moved?: Moved; again?: () => void }) {
  const saved = !!again;
  // While the light goes out, everything stands where it was
  const held = moved.dims ? { ...t, admitted: t.quantity - 1 } : t;
  const first = codeFirst(stateOf(held, now));
  const card = cardOf(held, now, saved);
  const src = t.photo ?? t.poster ?? undefined;
  const pic = saved || !src ? "none" : t.photo ? "photo" : "poster";
  const ends = till(t);
  const g = greet(t, now, just);
  const ways = saved ? [] : waysOf(held, now);

  const picture = pic !== "none" && (
    // The API's /media links, already sized; next/image would fetch them again through this server.
    <div key="pic" className={s.pic}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={t.photo ? "" : "The event’s poster"} fetchPriority="high" />
    </div>
  );
  const middle = (
    <div key="mid" className={s.mid}>
      <h1 aria-label={spoken(g, t.title)} className={s.title} data-just={g.many ? "" : undefined}>
        <span>
          {g.many && g.many !== g.lead ? (
            <>
              <span className={s.wide}>{g.lead}</span>
              <span className={s.narrow}>{g.many}</span>
            </>
          ) : (
            g.lead
          )}
        </span>{" "}
        {g.word && (
          <span>
            {g.word}
            {g.many && <span className={s.comma}>,</span>}
          </span>
        )}{" "}
        {g.time && <span className={s.time}>{g.time}</span>}
      </h1>
      <div className={s.event}>
        <p className={s.name} {...tall(t.title)}>
          <Link href={`/event/${t.slug}`}>
            <span>{t.title}</span>
          </Link>
        </p>
        <p className={s.by}>
          by <Host host={t.host} />
        </p>
      </div>
      <div className={s.place}>
        <p className={s.venue}>{t.place?.venue ?? "Online"}</p>
        {t.place?.address && <p>{t.place.address}</p>}
        {ends && <p>{ends}</p>}
      </div>
      {(ways.length > 0 || saved) && (
        <div className={s.ways}>
          {ways.includes("calendar") && (
            <a href={calendarLink(t)} target="_blank" rel="noopener noreferrer" className={`${glass.btn} ${glass.clear}`}>
              Add to calendar
            </a>
          )}
          {ways.includes("directions") && t.place && (
            <a href={directions(t.place)} target="_blank" rel="noopener noreferrer" className={`${glass.btn} ${glass.clear}`}>
              Directions
            </a>
          )}
          {ways.includes("event") && (
            <Link href={`/event/${t.slug}`} className={`${glass.btn} ${glass.bright}`}>
              See the event
            </Link>
          )}
          {ways.includes("share") && <Share t={t} glassy />}
          {again && (
            <button type="button" onClick={again} className={`${glass.btn} ${glass.clear}`}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
  const admit = card && <Door key="card" card={card} t={t} moved={moved} used={moved.dims ? cardOf(t, now) : null} />;
  const says = !saved && t.says && <Says key="says" t={t} says={t.says} fresh={moved.said} />;

  return (
    <div className={s.ticket} data-pic={pic} data-first={first ? "" : undefined} data-saved={saved ? "" : undefined}>
      {/* On a phone the day changes what comes first, and a reader goes the same way */}
      <div className={s.top} data-swapped={moved.swapped ? "" : undefined}>
        {first ? [admit, middle, says, picture] : [picture, middle, admit, says]}
      </div>
      <Facts t={held} now={now} just={just} signedIn={signedIn} />
    </div>
  );
}

/** Its page opens only for a public host; any other is named without a link, never one to a 404. */
function Host({ host }: { host: Shown["host"] }) {
  const named = (
    <>
      <span>{host.name}</span>
      {host.verified && (
        <>
          {"\u00a0"}
          <VerifiedIcon />
        </>
      )}
    </>
  );
  return host.slug ? <Link href={`/h/${host.slug}`}>{named}</Link> : <span className={s.host}>{named}</span>;
}

/** Shares the event, never this page: its link is the ticket. */
function Share({ t, glassy }: { t: Shown; glassy?: boolean }) {
  const { note, share } = useShare(t.minAge === 21 ? `${t.title} (21+)` : t.title, `/event/${t.slug}`);
  return (
    <>
      <button type="button" onClick={share} className={glassy ? `${glass.btn} ${glass.clear}` : s.link}>
        {note || "Share the event"}
      </button>
      <span role="status" className="sr-only">
        {note}
      </span>
    </>
  );
}

/** What gets them in. `used`: what it's turning into, over it while its light goes out. */
function Door({ card, t, moved, used }: { card: Card; t: Shown; moved: Moved; used: Card | null }) {
  const code = (
    <p className={s.code}>
      <span aria-hidden="true">
        {t.code.slice(0, 4)} {t.code.slice(4)}
      </span>
      <span className="sr-only">Ticket code {[...t.code].join(" ")}</span>
    </p>
  );
  switch (card.kind) {
    case "code":
      return (
        <section aria-label="Your ticket, for the door" className={s.card}>
          <Qr value={t.qr} className={s.qr} />
          <div className={s.words}>
            <p className={s.admits}>
              {moved.was && (
                <span key={moved.was} aria-hidden="true" className={s.was}>
                  {moved.was}
                </span>
              )}
              <span key={card.admits} className={moved.was ? s.is : undefined}>
                {card.admits}
              </span>
            </p>
            {code}
            <p className={s.line}>{card.line}</p>
            {card.age && (
              <div className={s.age}>
                <p>{card.age}+ only</p>
                <p className={s.line}>Bring a photo ID</p>
              </div>
            )}
          </div>
          {used?.kind === "used" && (
            <div aria-hidden="true" className={s.out}>
              {code}
              <p className={s.line}>{used.line}</p>
            </div>
          )}
        </section>
      );
    case "used":
      return (
        <section aria-label="Your ticket, for the door" className={`${s.card} ${s.dark}`}>
          {code}
          <p className={s.line}>{card.line}</p>
        </section>
      );
    case "went":
      return (
        <section aria-label="Your ticket, for the door" className={`${s.card} ${s.dark}`}>
          <p className={s.went}>{card.title}</p>
        </section>
      );
    default:
      return (
        <section aria-label="Your ticket" className={`${s.card} ${s.join}`}>
          <p className={s.admits}>{card.title}</p>
          <p className={s.line}>{card.line}</p>
          {card.href && (
            <a href={card.href} target="_blank" rel="noopener noreferrer" className={`${glass.btn} ${glass.ink}`}>
              Join online
            </a>
          )}
        </section>
      );
  }
}

/** The host's newest word to everyone with a ticket, cut at five lines with Read it all when that cuts anything. */
function Says({ t, says, fresh }: { t: Shown; says: NonNullable<Shown["says"]>; fresh?: boolean }) {
  const box = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    if (open) return;
    const size = new ResizeObserver(() => setCut(box.current!.scrollHeight > box.current!.clientHeight + 2));
    size.observe(box.current!);
    return () => size.disconnect();
  }, [open, says.text]);
  return (
    <section key={says.at} aria-label="From the host" className={s.says} data-fresh={fresh ? "" : undefined}>
      <p ref={box} className={s.word} data-cut={open ? undefined : ""} {...tall(says.text)}>
        {says.text}
      </p>
      {(open || cut) && (
        <button type="button" aria-expanded={open} className={s.read} onClick={() => setOpen(!open)}>
          <span>{open ? "Read less" : "Read it all"}</span>
        </button>
      )}
      <div className={s.who}>
        {t.host.logo ? (
          // The API's /media link, already sized; the name is right beside it
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.host.logo} alt="" width={44} height={44} className={s.disc} />
        ) : (
          <span aria-hidden="true" className={s.disc}>
            {letters(t.host.name)}
          </span>
        )}
        <p>
          <span className={s.sayer}>{t.host.name}</span>
          <span className={s.when}>
            {day(says.at)}, {timeUp(says.at)}
          </span>
        </p>
      </div>
    </section>
  );
}

/** What was booked, and what to know while it still lets someone in. */
function Facts({ t, now, just, signedIn }: { t: Shown; now: number; just?: Just | null; signedIn: boolean }) {
  const team = !!t.team && t.teamOpen > 0;
  const state = stateOf(t, now);
  const done = state === "in" || state === "shut" || (state === "over" && !t.place);
  return (
    <div className={s.facts}>
      <div>
        <p className={s.fact}>{typeOf(t)}</p>
        <p>{paidOf(t, just)}</p>
      </div>
      {!done && team && (
        <div>
          <p className={s.fact}>{openOf(t.teamOpen)}</p>
          <p>
            Invite teammates from your ticket in the{" "}
            <a href="/app" className={s.link}>
              Orbit app
            </a>
            .
          </p>
        </div>
      )}
      {!done && (
        <div>
          <p className={s.fact}>Keep this page to yourself</p>
          <p>
            Anyone with its link can {t.place ? "get in" : "join"}. <Share t={t} /> instead.
          </p>
        </div>
      )}
      {!done && !team && (
        <div>
          <p className={s.fact}>It’s in the Orbit app too</p>
          <p>
            {!signedIn && "Sign in to the account that booked it. "}
            <a href="/app" className={s.link}>
              Get the app
            </a>
          </p>
        </div>
      )}
    </div>
  );
}
