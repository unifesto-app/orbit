import { formatPrice } from "@orbit/contract";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { Art } from "../../cards";
import { timeUp } from "../../format";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { Skin } from "../_shell/skin";
import { homeNext } from "./data";
import { passPrice, placeLine } from "./rules";
import s from "./saturday.module.css";

// The coming Saturday (on a Saturday, Sunday) as three to five bands edge to edge, the morning's Pearl to the night's Ink,
// their tops on the sun's arc. The strip is the navbar's one split ground: dark ink over the morning, light over the
// night. On a phone the bands lie one over another, so each says its own.
export async function Saturday() {
  const { saturday: day, now, mixed } = await homeNext();
  if (!day) return null;
  const all = (
    <Link href={`/explore?day=${day.date}`} className={`${glass.btn} ${glass.clear}`}>
      All {day.count} on {day.weekday}
    </Link>
  );
  return (
    <Section tone={null} aria-labelledby="saturday" className={s.saturday} {...from21(...day.events)}>
      <div className={s.head}>
        <h2 id="saturday">{day.weekday}, sunrise to late</h2>
        {all}
        <Skin tone="ww" />
      </div>
      <ol className={s.strip} style={{ "--n": day.events.length } as React.CSSProperties}>
        {day.events.map((e, i) => {
          const place = placeLine(e, mixed);
          return (
            <li key={e.id} {...from21(e)}>
              <Link href={`/event/${e.slug}`}>
                <span className={`num ${s.hour}`}>{timeUp(e.startsAt)}</span>
                <Art e={e} alt="" lazy className={s.art} />
                <span className={s.words}>
                  <span className={s.title}>{e.title}</span>{" "}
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
