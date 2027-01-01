import { formatPrice } from "@orbit/contract";
import Link from "next/link";
import { startHref } from "../../(home)/h/[slug]/venue.ts";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { homeNext } from "./data";
import s from "./play.module.css";
import { dayWord, stretchLabel } from "./rules";

// Play by the hour: each venue's evening as a lane from 5 PM to midnight, its free stretches as blocks on it, one link a
// block to that start on the venue's page.
export async function Play() {
  const { play, quiet, now, mixed } = await homeNext();
  if (!play.venues.length) return null;
  const all = (
    <Link href="/explore?venues=all#play" className={`${glass.btn} ${glass.clear}`}>
      All venues
    </Link>
  );
  return (
    <Section tone="ww" aria-labelledby="play" className={quiet ? s.close : undefined}>
      <div className={s.head}>
        <h2 id="play">Play by the hour {play.tomorrow ? "tomorrow" : dayWord(now)}</h2>
        {all}
      </div>
      <ul className={s.venues}>
        {play.venues.map((v) => (
          <li key={v.id}>
            <Link href={`/h/${v.slug}`} className={s.venue}>
              {v.banner ? (
                // The API's /media link, already sized
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.banner} alt="" width={400} height={300} loading="lazy" decoding="async" className={s.tile} />
              ) : (
                <span aria-hidden="true" className={`${s.tile} ${s.named}`} data-long={Math.max(...v.name.split(/\s+/).map((w) => w.length)) > 6 ? "" : undefined}>
                  <span>{v.name}</span>
                </span>
              )}
              <span>
                <span className={s.name}>{v.name}</span>
                <span className={s.what}>{[v.what, mixed ? v.city : v.area].filter(Boolean).join(", ")}</span>
              </span>
            </Link>
            <div className={s.lane}>
              {v.stretches.map((x) => {
                const [from, to] = [hour(v.day, x.from), hour(v.day, x.to)];
                const price = `${x.vary ? "from " : ""}${formatPrice(x.pricePaise)}`;
                return (
                  <Link
                    key={x.from}
                    href={startHref(v.slug, v.day, { at: x.from, station: x.station })}
                    aria-label={`${v.name}, ${stretchLabel(x.from, x.to)}, ${price} an hour`}
                    className={`num ${s.block}`}
                    data-short={to - from <= 1 ? "" : undefined}
                    style={{ "--from": from, "--for": to - from } as React.CSSProperties}
                  >
                    <span className={s.wide}>{stretchLabel(x.from, x.to)}</span>
                    <span className={s.narrow}>{stretchLabel(x.from, x.to, true)}</span>
                    <span className={s.price} data-long={price.length > 4 ? "" : undefined}>
                      {price}
                      <span className={s.each}> an hour</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <div className={s.foot}>{all}</div>
    </Section>
  );
}

/** Hours into the lane, which starts at the day's 5 PM in India. */
const hour = (day: string, at: string) => (Date.parse(at) - Date.parse(`${day}T17:00:00+05:30`)) / 3_600_000;
