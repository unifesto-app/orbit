import { type BigEvent, formatPrice, indiaDay } from "@orbit/contract";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { ByAge } from "../../(home)/by-age";
import { bigWhen, seats } from "../../(home)/big-lines";
import { Art } from "../../cards";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import s from "./big.module.css";
import { homeNext } from "./data";
import photo from "./photo.module.css";
import { passAction, passNote, passPrice, placeLine, tall } from "./rules";

// Big ones coming up: a deck of up to three, the last by date in front. Picking one tucked behind brings it forward (a
// radio group, so the arrow keys do too), and the words under the deck follow it.
export async function Big() {
  const { big, play, saturday, quiet, now, mixed } = await homeNext();
  if (!big.length) return null;
  const all = (
    <Link href="/explore" className={`${glass.btn} ${glass.clear}`}>
      See all
    </Link>
  );
  return (
    <Section tone="ww" aria-labelledby="big" className={!saturday && (play.venues.length || quiet) ? s.close : undefined} {...from21(...big)}>
      <div className={s.head}>
        <h2 id="big">Big ones coming up</h2>
        {all}
      </div>
      <ByAge events={big}>{(shown) => (shown.length ? <Deck events={shown} group={shown === big ? "big" : "bigy"} now={now} mixed={mixed} /> : null)}</ByAge>
      <div className={s.foot}>{all}</div>
    </Section>
  );
}

/** "16 Jan". */
const date = (at: string) => indiaDay(at).split(" ").slice(1).join(" ");

function Deck({ events, group, now, mixed }: { events: BigEvent[]; group: string; now: number; mixed: boolean }) {
  return (
    <div className={s.deck} data-n={events.length}>
      <div role="radiogroup" aria-label="Which one is in front" className={s.cards}>
        {events.map((e, i) => (
          <div key={e.id} className={`${photo.frame} ${s.card}`}>
            <Art e={e} alt="" lazy className={photo.pic} />
            <span className={s.shade} />
            <span aria-hidden="true" className={s.small}>
              <span className="num">{date(e.startsAt)}</span>
              <span className={s.label}>{e.title}</span>
            </span>
            <span aria-hidden="true" className={`num ${s.large}`}>
              {date(e.startsAt)}
            </span>
            <label aria-hidden={events.length === 1 || undefined} className={s.pick}>
              <input tabIndex={events.length === 1 ? -1 : undefined} type="radio" name={group} defaultChecked={i === events.length - 1} autoComplete="off" className="sr-only" aria-label={`${e.title}, ${date(e.startsAt)}`} />
            </label>
            <Link href={`/event/${e.slug}`} className={s.go} aria-label={e.title} />
          </div>
        ))}
      </div>
      <ul className={s.words}>
        {events.map((e) => (
          <Words key={e.id} e={e} now={now} mixed={mixed} />
        ))}
      </ul>
    </div>
  );
}

/** An event's words, both ways: under a tucked photo, and under the front one. */
function Words({ e, now, mixed }: { e: BigEvent; now: number; mixed: boolean }) {
  const days = bigWhen(e.startsAt, e.endsAt).split(" · ")[1]; // the photo has the date
  const place = placeLine(e, mixed);
  const venue = place === "Online" ? place : place.venue;
  const taken = seats(e);
  const action = passAction(e, now);
  const price = formatPrice(passPrice(e, now));
  const age = e.minAge === 21 && <span className="num"> 21+</span>;
  const bar = taken && (
    <span className={s.bar} style={{ "--taken": e.taken / e.tiers.reduce((n, t) => n + (t.quantity ?? 0), 0) } as React.CSSProperties}>
      <span className={`num ${s.taken}`}>
        {taken.taken} of {taken.total} taken
      </span>
    </span>
  );
  return (
    <li>
      <Link href={`/event/${e.slug}`} className={s.tucked}>
        <span className={s.title} {...tall(e.title)}>{e.title}</span>
        <span className={s.where}>
          {days}, {place !== "Online" && mixed && place.second ? `${venue}, ${place.second.text}` : venue}
          {age}
        </span>
        {bar}
        <span className={`num ${s.price}`}>{price}</span>
      </Link>
      <div className={s.front}>
        <div className={s.line}>
          <div>
            <h3 {...tall(e.title)}>{e.title}</h3>
            <p>
              {days}, {venue}
              {place !== "Online" && place.second && `, ${place.second.text}`}
              {age}
            </p>
          </div>
          {action ? (
            <Link href={action.href} className={`${glass.btn} ${glass.bright}`}>
              {action.label}
            </Link>
          ) : (
            <span className={s.note}>{passNote(e, now) ?? price}</span>
          )}
        </div>
        {bar}
      </div>
    </li>
  );
}
