import Link from "next/link";
import { time } from "../format";
import { homeData } from "./data";
import { startHref } from "./h/[slug]/venue.ts";
import s from "./play.module.css";

// Play by the hour (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W5): up to 3 venues with their next free
// 1-hour starts. A start opens its venue with it picked (WEB55). No venue with a start: left out.
// Not in a Suspense, as Week and Big: its rows come in the first HTML (cached a minute in homeData), not swapped in
// after the page paints. Next's instant-navigation check is off for Home (page.tsx).
export async function Play() {
  const { play } = await homeData();
  if (!play.length) return null;
  return (
    <section aria-labelledby="play" className={s.play}>
      <div className={s.top}>
        <h2 id="play">Play by the hour</h2>
        <Link href="/explore" className={s.all}>
          All venues
        </Link>
      </div>
      <div className={s.list}>
        {play.map((v) => (
          <div key={v.id} className={s.venue}>
            <Link href={`/h/${v.slug}`} className={s.card}>
              <Tile name={v.name} banner={v.banner} />
              <span className={s.words}>
                <span className={s.name}>{v.name}</span>
                <span className={s.line}>{v.line}</span>
                {v.price && <span className={`num ${s.price}`}>{v.price}</span>}
              </span>
            </Link>
            <div role="group" aria-label={`Free slots ${v.tomorrow ? "tomorrow" : "today"} at ${v.name}`} className={s.slots}>
              {v.tomorrow && <span className={s.when}>Tomorrow</span>}
              {v.starts.map((x) => (
                <Link key={x.at} href={startHref(v.slug, v.day, x)} className={`button ${s.slot}`}>
                  <span className="num">{time(x.at)}</span>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** A place's 4:3 tile: its banner, else its name in Resolution on Ink. Explore sizes it with `className` (plan F48 W15). */
export function Tile({ name, banner, className }: { name: string; banner: string | null; className?: string }) {
  const more = className ? ` ${className}` : "";
  return banner ? (
    <span className={`${s.tile}${more}`}>
      {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={banner} alt="" width={400} height={300} loading="lazy" decoding="async" />
    </span>
  ) : (
    <span
      aria-hidden="true"
      className={`${s.tile} ${s.named}${more}`}
      style={{ "--n": Math.max(...name.split(/\s+/).map((w) => w.length)) } as React.CSSProperties}
    >
      <span>{name}</span>
    </span>
  );
}
