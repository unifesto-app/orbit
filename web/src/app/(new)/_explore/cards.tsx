import type { EventCard } from "@orbit/contract";
import Link from "next/link";
import { Fragment } from "react";
import { tall } from "../_home/rules";
import { Opens } from "../_event/opening";
import glass from "../_shell/glass.module.css";
import s from "./cards.module.css";
import c from "./colours.module.css";
import { LetGo } from "./kept";
import { type Card, hoursOf, type Line } from "./view";

// Explore's cards (docs/design/website/explore/explore-what-opens.html): the photo opens the first event, the kind's name
// and All N open the kind, a line opens its event.

/** The cards in a laptop's order; a tablet and a phone have theirs by --o. What a wide, a small and a phone's half-width
 * card look like goes by the card's own width (cards.module.css). `eager`: the page opens on the first one's photo.
 * `letGo`: they're other cities', so their kinds' links let go of the kept one (kept.tsx). */
export function Cards({ cards, eager, letGo, children }: { cards: Card[]; eager?: boolean; letGo?: boolean; children?: React.ReactNode }) {
  return (
    <div className={s.cards}>
      {cards.map((x) => (
        <One key={x.key} x={x} eager={!!eager && x.first} To={letGo ? LetGo : Link} />
      ))}
      {children}
    </div>
  );
}

function One({ x, eager, To }: { x: Card; eager: boolean; To: typeof Link | typeof LetGo }) {
  const [first, ...more] = x.lines;
  return (
    <section
      aria-label={x.says}
      className={`${s.card} ${c.kind}`}
      data-kind={x.kind ?? undefined}
      data-size={x.size}
      data-tablet={x.tablet}
      data-pair={x.pair ? "" : undefined}
      data-first={x.first ? "" : undefined}
      data-every={x.size === "row" ? "" : undefined}
      style={{ "--o": x.order } as React.CSSProperties}
    >
      <div className={s.in}>
        {first && <Photo e={first.e} eager={eager} />}
        <div className={s.words}>
          <h2 className={`${x.word ? "res" : "num"} ${s.name}`} data-word={x.word ? "" : undefined}>
            {x.href ? <To href={x.href}>{x.label}</To> : x.label}
          </h2>
          <ul className={s.lines} data-hours={hoursOf(more)}>
            {first && <First l={first} />}
            {more.map((l) => (
              <More key={l.e.id} l={l} />
            ))}
          </ul>
          {x.all && x.href && (
            <To href={x.href} aria-label={`${x.all}, ${x.says}`} className={`${glass.btn} ${s.all}`}>
              {x.all}
            </To>
          )}
        </div>
      </div>
    </section>
  );
}

/** The first event's photo, melting into the card. With only a poster, a small card has it as wide as itself and a wide
 * one whole, over its own blurred colours. Not a link for screen readers or the keyboard, as the event's own says it. */
function Photo({ e, eager }: { e: EventCard; eager: boolean }) {
  const src = e.wide ?? e.poster;
  const how = { loading: eager ? undefined : ("lazy" as const), fetchPriority: eager ? ("high" as const) : undefined, decoding: "async" as const };
  return (
    <Opens slug={e.slug} src={e.wide} tabIndex={-1} aria-hidden="true" className={s.photo} data-poster={src && !e.wide ? "" : undefined}>
      {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && !e.wide && <img src={src} alt="" className={s.blur} {...how} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" className={s.pic} {...how} />}
    </Opens>
  );
}

function First({ l }: { l: Line }) {
  return (
    <li>
      <Link href={`/event/${l.e.slug}`} className={s.first} data-quiet={l.quiet ? "" : undefined}>
        <Price l={l} />
        <span className={s.title} {...tall(l.e.title)}>
          <Title text={l.e.title} />
        </span>{" "}
        <span className={s.when}>
          <span className={`num ${s.time}`}>{l.time}</span> <span className={s.place}>{l.place}</span>
        </span>{" "}
        <span className={s.fact}>{l.fact}</span>
      </Link>
    </li>
  );
}

function More({ l }: { l: Line }) {
  return (
    <li className={s.more}>
      <Link href={`/event/${l.e.slug}`} className={s.line} data-quiet={l.quiet ? "" : undefined}>
        <span className={`num ${s.time}`}>{l.time}</span>
        <span className={s.what}>
          <Price l={l} />
          <span className={s.title} {...tall(l.e.title)}>
            <Title text={l.e.title} />
          </span>{" "}
          <span className={s.place}>{l.place}</span>
        </span>
      </Link>
    </li>
  );
}

/** The price, and how the event stands under it. */
const Price = ({ l }: { l: Line }) => (
  <span className={s.cost}>
    <span className={`num ${s.price}`}>{l.price}</span>{" "}
    {l.notes.map((n) => (
      <Fragment key={n}>
        <span className={s.note}>{n}</span>{" "}
      </Fragment>
    ))}
  </span>
);

/** A short hyphened word ("year-end", "5-a-side") never breaks at its hyphen. */
const Title = ({ text }: { text: string }) => text.split(/(\S+-\S+)/).map((w, i) => (i % 2 && w.length < 12 ? <span key={i} className={s.whole}>{w}</span> : w));

/** Grey cards where the next ones will be, while a picked day is slow to come (days.tsx). */
export function Coming() {
  return (
    <div aria-hidden="true" className={s.coming}>
      {["wide", "small", "small", "wide"].map((size, i) => (
        <div key={i} data-size={size}>
          <div>
            {Array.from({ length: 7 }, (_, k) => (
              <i key={k} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
