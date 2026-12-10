import Link from "next/link";
import { Suspense } from "react";
import { time } from "../format";
import { homeData } from "./data";
import s from "./play.module.css";

// Play by the hour (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W5): up to 3 venues with their next free
// 1-hour starts. The web can't book a slot, so a start goes to the app section. No venue with a start: left out.
// In a Suspense, as the live Home's lists: the minute-long cache still lands in the prerendered HTML, and a move from
// another page isn't held up by it (Next's instant-navigation check flags a short-lived cache read outside one).
export function Play() {
  return (
    <Suspense>
      <Venues />
    </Suspense>
  );
}

async function Venues() {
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
              {v.banner ? (
                <span className={s.tile}>
                  {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={v.banner} alt="" width={400} height={300} loading="lazy" decoding="async" />
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className={`${s.tile} ${s.named}`}
                  style={{ "--n": Math.max(...v.name.split(/\s+/).map((w) => w.length)) } as React.CSSProperties}
                >
                  <span>{v.name}</span>
                </span>
              )}
              <span className={s.words}>
                <span className={s.name}>{v.name}</span>
                <span className={s.line}>{v.line}</span>
                {v.price && <span className={s.price}>{v.price}</span>}
              </span>
            </Link>
            <div role="group" aria-label={`Free slots ${v.tomorrow ? "tomorrow" : "today"} at ${v.name}`} className={s.slots}>
              {v.tomorrow && <span className={s.when}>Tomorrow</span>}
              {v.starts.map((at) => (
                <a key={at} href="#app" className={`button ${s.slot}`}>
                  {time(at)}
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
