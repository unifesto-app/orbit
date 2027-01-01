import { type EventCard, formatPrice } from "@orbit/contract";
import Link from "next/link";
import { ByAge } from "../../(home)/by-age";
import { Art } from "../../cards";
import { timeUp } from "../../format";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { homeNext } from "./data";
import { Glide } from "./glide";
import photo from "./photo.module.css";
import { firstDay, openPass, passAction, passNote, passPrice, placeLine, tall, type WeekDay } from "./rules";
import s from "./tonight.module.css";

// What's on, a day at a time: the rail picks the day, the stack opens one of its passes, and the photo is the open one's.
// Both are radio groups, so the arrow keys move them and it all works before any script does; :has() shows the rest.
export async function Tonight() {
  const { week, quiet, building, now, mixed } = await homeNext();
  if (!week) {
    return building ? null : (
      <Section tone="ww" aria-label="What’s on" className={s.quiet}>
        <p>We couldn’t load what’s on. Try again in a minute.</p>
      </Section>
    );
  }
  // No "Look at the weekend" here: the week read holds the weekend, so with nothing in the one there's nothing in the other
  if (quiet) {
    return (
      <Section tone="ww" aria-labelledby="whats-on" className={s.quiet}>
        <h2 id="whats-on">Nothing listed {week[0]!.long}</h2>
        <p>New listings land through the week.</p>
      </Section>
    );
  }
  const first = firstDay(week);
  return (
    <Section tone="ww" aria-label="What’s on" className={s.tonight}>
      <fieldset className={s.rail}>
        <legend className="sr-only">Day</legend>
        {week.slice(0, 2).map((d, i) => (
          <label key={d.date} className={`res ${s.word}`}>
            <PickDay day={d} i={i} first={first} />
            <span>{d.label}</span>
          </label>
        ))}
        {week.slice(2).map((d, i) => (
          <label key={d.date} className={s.date}>
            <PickDay day={d} i={i + 2} first={first} />
            <span data-date="" className="num">{d.label}</span>
          </label>
        ))}
        <Glide />
      </fieldset>
      {week.map((d, i) => (
        <div key={d.date} data-panel={i} data-first={i === first ? "" : undefined} className={s.panel}>
          {d.events.length ? (
            <ByAge events={d.events}>{(shown) => <Day day={d} all={shown} at={`${i}${shown === d.events ? "" : "y"}`} now={now} mixed={mixed} eager={i === first && shown === d.events} />}</ByAge>
          ) : d.count === null ? (
            <p className={s.none}>
              <Link href={`/explore?day=${d.date}`}>See what’s on {onDay(d)}</Link>
            </p>
          ) : (
            <p className={s.none}>Nothing listed yet. Try another day.</p>
          )}
        </div>
      ))}
    </Section>
  );
}

const PickDay = ({ day, i, first }: { day: WeekDay; i: number; first: number }) => (
  <input type="radio" name="day" data-day={i} data-none={day.events.length ? (day.events.every((e) => e.minAge === 21) ? "21" : undefined) : ""} defaultChecked={i === first} autoComplete="off" className="sr-only" />
);

/** "tonight", "tomorrow", "on Saturday". */
const onDay = (d: WeekDay) => (d.long === d.weekday ? `on ${d.long}` : d.long);

function Day({ day, all, at, now, mixed, eager }: { day: WeekDay; all: EventCard[]; at: string; now: number; mixed: boolean; eager: boolean }) {
  if (!all.length) return <p className={s.none}>Nothing listed yet. Try another day.</p>;
  const rows = all.slice(0, 5);
  const open = openPass(rows, now);
  return (
    <>
      <div className={`${photo.frame} ${s.photo}`}>
        {rows.map((e, i) => (
          <div key={e.id} className={s.pic}>
            <Art e={e} alt="" lazy={!(eager && i === open)} first={eager && i === open} sync className={photo.pic} />
          </div>
        ))}
      </div>
      <div role="radiogroup" aria-label={`What’s on ${onDay(day)}`} className={s.stack} style={{ "--n": rows.length } as React.CSSProperties}>
        {rows.map((e, i) => (
          <Pass key={e.id} e={e} group={`pass${at}`} open={i === open} now={now} mixed={mixed} />
        ))}
      </div>
      {(day.count === null || all.length > rows.length) && (
        <Link href={day.long === "tonight" || day.long === "today" ? "/explore?when=today" : `/explore?day=${day.date}`} className={`${glass.btn} ${s.all}`}>
          All {day.count !== null && `${all.length} `}
          {onDay(day)}
        </Link>
      )}
    </>
  );
}

function Pass({ e, group, open, now, mixed }: { e: EventCard; group: string; open: boolean; now: number; mixed: boolean }) {
  const place = placeLine(e, mixed);
  const action = passAction(e, now);
  const note = passNote(e, now);
  return (
    <div className={s.pass}>
      {/* Over the whole pass, one at a time: closed, a tap opens it; open, it goes to the event. The row is only paint, but
          for the button. */}
      <label className={s.pick}>
        <input type="radio" name={group} defaultChecked={open} autoComplete="off" className="sr-only" aria-label={`${timeUp(e.startsAt)}, ${e.title}`} />
      </label>
      <Link href={`/event/${e.slug}`} className={s.go} aria-label={e.title} />
      <div className={s.row}>
        {/* The time and the title are said by the radio and the link over them */}
        <span aria-hidden="true" className={`num ${s.time}`}>{timeUp(e.startsAt)}</span>
        <span className={s.what}>
          <span aria-hidden="true" className={s.title} {...tall(e.title)}>{e.title}</span>
          <span className={s.place}>
            {place === "Online" ? place : place.venue}
            {place !== "Online" && place.second && <span data-area={place.second.kind === "area" ? "" : undefined}>, {place.second.text}</span>}
            {e.minAge === 21 && <span className="num"> 21+</span>}
          </span>
        </span>
        <span className={s.end}>
          <span className={`num ${s.price}`}>{formatPrice(passPrice(e, now))}</span>
          {action && (
            <Link href={action.href} className={`${glass.btn} ${s.book}`}>
              {action.label}
            </Link>
          )}
          {note && <span className={s.note}>{note}</span>}
        </span>
      </div>
    </div>
  );
}
