import type { EventCard } from "@orbit/contract";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { mixedCities, tall } from "../_home/rules";
import { Dates } from "./dates";
import { Passes, PassesStyle } from "./passes";
import { nightOf, pastDay, type Price } from "./rules";
import s from "./run.module.css";
import { Walk } from "./walk";
import { Whole } from "./whole";

const LIST = 5; // from this many nights, "All 14 dates" puts a list in the picture's place

/** Everything coming up, as one long picture: each night's photo melts into the next, with its words under its own part. One
 * night isn't a run, so its photo is lifted, with its words beside it. */
export function Nights({ events, now }: { events: EventCard[]; now: number }) {
  const mixed = mixedCities(events);
  if (events.length === 1)
    return (
      <section aria-label="Coming up" className={s.one}>
        <h2 className="sr-only">Coming up</h2>
        <Link href={`/event/${events[0]!.slug}`}>
          <Lifted e={events[0]!} className={s.lone} />
          <Words e={events[0]!} now={now} mixed={mixed} />
        </Link>
      </section>
    );
  return (
    <section aria-label="Coming up" className={s.run} data-n={events.length > 3 ? "more" : events.length}>
      <PassesStyle />
      <h2 className="sr-only">Coming up</h2>
      <Walk all={events.length >= LIST ? `All ${events.length} dates` : null} dates={events.length >= LIST && <Dates events={events} now={now} mixed={mixed} />} arrows>
        {events.map((e, i) => (
          <Passes key={e.id}>
            <li>
              <Link href={`/event/${e.slug}`}>
                <Photo e={e} lazy={i > 4} />
                <Words e={e} now={now} mixed={mixed} />
              </Link>
            </li>
          </Passes>
        ))}
      </Walk>
    </section>
  );
}

/** What was on, in a smaller run. */
export const Past = ({ events, now }: { events: EventCard[]; now: number }) => (
  <div className={`${s.run} ${s.past}`} data-n={events.length > 3 ? "more" : events.length}>
    <Walk all={null} dates={null} arrows={events.length > 3}>
      {events.map((e) => (
        <li key={e.id} {...from21(e)}>
          <Link href={`/event/${e.slug}`}>
            <Photo e={e} lazy />
            <span className={s.words}>
              <h3 {...tall(e.title)}>
                <Whole text={e.title} />
              </h3>
              <span className={s.day}>{pastDay(e.startsAt, now)}</span>
            </span>
          </Link>
        </li>
      ))}
    </Walk>
  </div>
);

// The API's /media links, already sized; next/image would fetch them again through this server
/* eslint-disable @next/next/no-img-element */

/** Its part of the long picture. With only a poster, the poster is as wide as the words and melts at its foot and sides,
 * over its own blurred colours. `lazy`: far along the picture, or down the page, so it's fetched on the way there. */
const Photo = ({ e, lazy }: { e: EventCard; lazy: boolean }) => {
  const loading = lazy ? "lazy" : undefined;
  return e.wide || !e.poster ? (
    <span className={s.photo}>{e.wide && <img src={e.wide} alt="" loading={loading} />}</span>
  ) : (
    <>
      <span className={s.photo}>
        <img src={e.poster} alt="" className={s.blur} loading={loading} />
      </span>
      <span className={s.poster}>
        <img src={e.poster} alt="" loading={loading} />
      </span>
    </>
  );
};

/** A photo on its own, lifted and never faded; a poster stands whole. */
export const Lifted = ({ e, className }: { e: EventCard; className: string | undefined }) => {
  const src = e.wide ?? e.poster;
  return (
    src && (
      <span className={`${s.lifted} ${className}`} data-poster={e.wide ? undefined : ""}>
        <img src={src} alt="" />
      </span>
    )
  );
};
/* eslint-enable @next/next/no-img-element */

/** When, what, where and how much. */
function Words({ e, now, mixed }: { e: EventCard; now: number; mixed: boolean }) {
  const n = nightOf(e, now, mixed);
  return (
    <span className={s.words}>
      <span className={s.when}>
        {n.far ? (
          <span className="num">{n.far.replace(/ ([AP]M)$/, "\u00a0$1")}</span>
        ) : (
          <>
            <span className={n.res ? "res" : "num"}>{n.label}</span>
            <span className={n.on ? `num ${s.till}` : "num"}>{n.time}</span>
          </>
        )}
      </span>
      <h3 {...tall(e.title)}>
        <Whole text={e.title} />
      </h3>
      <span className={s.where}>{n.where}</span>
      <Costs price={n.price} className={s.costs} />
    </span>
  );
}

/** What it costs, and what stands beside that; nothing when there's nothing to say. */
export const Costs = ({ price, className }: { price: Price; className: string | undefined }) =>
  (price.says || price.note) && (
    <span className={`${s.cost} ${className}`}>
      {price.says && (
        <span className="num" data-quiet={price.quiet ? "" : undefined}>
          {price.says}
        </span>
      )}
      {price.note && <span className={s.note}>{price.note}</span>}
    </span>
  );
