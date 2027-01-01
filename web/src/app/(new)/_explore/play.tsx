import Link from "next/link";
import { startHref } from "../../(home)/h/[slug]/venue.ts";
import { initials } from "../../format";
import { tall } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { explorePlay } from "./data";
import { freeAt, HOURS, opensOn, type Stand } from "./hours";
import { exploreHref, type Params } from "./params";
import s from "./play.module.css";

/** Play at (docs/design/website/explore/explore-play-hours.html, `close` to a page with nothing else on it): the evening's hours, of which only the picked one grows,
 * and how each place stands at it. The hours are a radio group, so the arrow keys move them and it works before any
 * script does; :has() shows each place's words for the hour. */
export async function Play({ p, tomorrow, close }: { p: Params; tomorrow: boolean; close: boolean }) {
  const play = await explorePlay(p.in, tomorrow, !!p.venues);
  if (!play) return null;
  const { venues, now } = play;
  // Its key: another day's or city's hours open on their own, not on the last one's pick
  const free = freeAt(venues);
  const first = opensOn(free);
  const gone = (h: number) => Date.parse(`${venues[0]!.day}T00:00:00+05:30`) + h * 3_600_000 <= now;
  return (
    <Section tone="ww" id="play" aria-labelledby="play-at" className={s.play} data-tomorrow={play.tomorrow ? "" : undefined} data-close={close ? "" : undefined}>
      <div className={s.head}>
        <h2 id="play-at">{play.tomorrow ? "Play tomorrow at" : "Play at"}</h2>
        <fieldset key={`${venues[0]!.day} ${p.in ?? ""}`} className={s.hours}>
          <legend className="sr-only">Hour</legend>
          {HOURS.map((h, i) => (
            <label key={h} className={`num ${s.hour}`}>
              <input type="radio" name="hour" data-h={h} defaultChecked={i === first} disabled={gone(h)} autoComplete="off" className="sr-only" aria-label={`${h - 12} PM, ${gone(h) ? "gone" : `${free[i]} free`}`} />
              <span className={s.n}>{h - 12}</span>
              <span className={s.pm}>PM</span>
            </label>
          ))}
        </fieldset>
        {(play.more || p.venues) && (
          <Link href={`${exploreHref(p, { venues: p.venues ? undefined : true })}#play`} scroll={false} className={`${glass.btn} ${glass.clear}`}>
            {p.venues ? "Fewer venues" : "All venues"}
          </Link>
        )}
      </div>
      <ul className={s.venues}>
        {venues.map((v) => (
          <li key={v.id} className={s.venue} data-taken={HOURS.filter((_, i) => !v.stands[i]!.free).join(" ")}>
            <span className={s.pic}>
              {v.banner ? (
                // The API's /media link, already sized
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.banner} alt="" width={400} height={300} loading="lazy" decoding="async" />
              ) : (
                <span aria-hidden="true" className={`res ${s.letters}`}>
                  {initials(v.name)}
                </span>
              )}
            </span>
            <span className={s.name} {...tall(v.name)}>{v.name}</span>
            <span className={s.what}>{[v.what, p.in ? v.area : v.city].filter(Boolean).join(", ")}</span>
            {/* Hours that say the same are one link, shown at each of them */}
            {runs(v.stands).map(({ stand, at }) => (
              <Link key={at[0]} href={stand.at ? startHref(v.slug, v.day, { at: stand.at, station: stand.station! }) : `/h/${v.slug}`} prefetch={false} className={s.stand} data-at={at.join(" ")} data-first={at.includes(HOURS[first]!) ? "" : undefined}>
                <span className="sr-only">{v.name}, </span>
                <span className={`num ${s.says}`}>{stand.says}</span>{" "}
                {stand.price && (
                  <span className={s.price}>
                    <span className="num">{stand.price}</span> an hour
                  </span>
                )}
              </Link>
            ))}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Each thing a place says, with the hours it says it at. A free hour's link picks that hour, so those stay apart. */
function runs(stands: readonly Stand[]): { stand: Stand; at: number[] }[] {
  const out: { stand: Stand; at: number[] }[] = [];
  stands.forEach((stand, i) => {
    const last = out.at(-1);
    if (last && last.stand.says === stand.says && last.stand.at === stand.at) last.at.push(HOURS[i]!);
    else out.push({ stand, at: [HOURS[i]!] });
  });
  return out;
}
