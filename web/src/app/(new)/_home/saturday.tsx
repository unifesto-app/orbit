import { formatPrice } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../../cards";
import { timeUp } from "../../format";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { Skin } from "../_shell/skin";
import { homeNext } from "./data";
import { passPrice, placeLine, tall, type WeekDay } from "./rules";
import s from "./saturday.module.css";

// The coming Saturday (on a Saturday, Sunday) as three to five bands edge to edge, the morning's Pearl to the night's Ink,
// their tops on the sun's arc. The strip is the navbar's one split ground: dark ink over the morning, light over the
// night. On a phone the bands lie one over another, so each says its own.
export async function Saturday() {
  const { saturday, saturdayUnder21, play, now, mixed } = await homeNext();
  const own = { now, mixed, first: !play.venues.length };
  if (saturday === saturdayUnder21) return saturday && <Bands day={saturday} {...own} />;
  // Under 21 the bands and the number differ, or there's no section at all
  return (
    <>
      {saturday && <Bands day={saturday} {...own} data-21="" />}
      {saturdayUnder21 && <Bands day={saturdayUnder21} {...own} id="saturday-u21" data-under21="" />}
    </>
  );
}

function Bands({ day, now, mixed, first, id = "saturday", ...age }: { day: WeekDay; now: number; mixed: boolean; first: boolean; id?: string; "data-21"?: ""; "data-under21"?: "" }) {
  const all = (
    <Link href={`/explore?day=${day.date}`} className={`${glass.btn} ${glass.clear}`}>
      All {day.count !== null && `${day.count} `}on {day.weekday}
    </Link>
  );
  return (
    <Section tone={null} aria-labelledby={id} className={s.saturday} {...age}>
      <div className={`${s.head} ${first ? s.first : ""}`}>
        <h2 id={id}>{day.weekday}, sunrise to late</h2>
        {all}
        <Skin tone="ww" />
      </div>
      <ol className={s.strip} style={{ "--n": day.events.length } as React.CSSProperties}>
        {day.events.map((e, i) => {
          const place = placeLine(e, mixed);
          return (
            <li key={e.id}>
              <Link href={`/event/${e.slug}`}>
                <span className={`num ${s.hour}`}>{timeUp(e.startsAt)}</span>
                <Art e={e} alt="" lazy className={s.art} />
                <span className={s.words}>
                  <span className={s.title} {...tall(e.title)}>{e.title}</span>{" "}
                  <span className={s.place}>
                    {place === "Online" ? place : place.venue}
                    {place !== "Online" && mixed && place.second && `, ${place.second.text}`}
                    {e.minAge === 21 && <span className="num"> 21+</span>}
                  </span>{" "}
                  <span className={`num ${s.price}`}>{formatPrice(passPrice(e, now))}</span>
                </span>
              </Link>
              <span className={s.lying}>
                <Skin tone={i < 3 ? "kw" : "ww"} />
              </span>
            </li>
          );
        })}
        <li aria-hidden="true" className={s.standing}>
          <Skin tone="kw" />
        </li>
      </ol>
      <div className={s.foot}>
        {all}
        <Skin tone="ww" />
      </div>
    </Section>
  );
}
