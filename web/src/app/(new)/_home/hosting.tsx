import Link from "next/link";
import jams from "../../(home)/_hero/jams.webp";
import jamsM from "../../(home)/_hero/jams-m.avif";
import sports from "../../(home)/_hero/sports.webp";
import sportsM from "../../(home)/_hero/sports-m.avif";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import s from "./hosting.module.css";
import photo from "./photo.module.css";

// Hosting something?: the two host apps, each a door with its place on For hosts behind it. The pass over each photo's
// foot is a made-up example and says so; it carries no number. The photos are two of today's Home (the owner's fourth
// answer).
const DOORS = [
  {
    name: "Event Partner",
    line: "Create events, sell tickets, check people in",
    href: "/for-hosts#ep",
    pic: jams,
    avif: jamsM,
    alt: "A host checking a phone while the stage is set up",
    what: "Tickets sold",
    parts: [5, -2], // for its bar: taken parts, and free ones below 0
    ends: ["Sold", "Left"],
  },
  {
    name: "Play Partner",
    line: "Sell turf, court and gaming slots by the hour",
    href: "/for-hosts#pp",
    pic: sports,
    avif: sportsM,
    alt: "A floodlit turf with a game on",
    what: "Hours booked",
    parts: [1, 1, -1, 1, 1, 1, -1],
    ends: ["5 PM", "12 AM"],
  },
] as const;

export function Hosting() {
  const cost = (
    <Link href="/for-hosts" className={`${glass.btn} ${glass.clear}`}>
      What it costs
    </Link>
  );
  return (
    <Section tone="ww" aria-labelledby="hosting" className={s.hosting}>
      <div className={s.head}>
        <div>
          <h2 id="hosting">Hosting something?</h2>
          <p>Run it from your phone. Free events have no fee.</p>
        </div>
        {cost}
      </div>
      <div className={s.doors}>
        {DOORS.map((d) => (
          <div key={d.name}>
            <div className={photo.frame}>
              <picture>
                <source srcSet={d.avif.src} type="image/avif" />
                <img src={d.pic.src} alt={d.alt} width={1200} height={900} loading="lazy" decoding="async" className={s.pic} />
              </picture>
            </div>
            <div role="img" aria-label={`${d.name}, as a host sees it: an example`} className={s.pass}>
              <span className={s.ends}>
                <b>{d.what}</b>
                <span>Example</span>
              </span>
              <span className={s.bar}>
                {d.parts.map((n, i) => (
                  <i key={i} style={{ flex: Math.abs(n) }} data-free={n < 0 ? "" : undefined} />
                ))}
              </span>
              <span className={`num ${s.ends}`}>
                <span>{d.ends[0]}</span>
                <span>{d.ends[1]}</span>
              </span>
            </div>
            <div className={s.about}>
              <div>
                <h3>{d.name}</h3>
                <p>{d.line}</p>
              </div>
              <Link href={d.href} aria-label={`Get ${d.name}`} className={`${glass.btn} ${glass.iris}`}>
                Get <span className={s.full}>{d.name}</span>
                <span className={s.it}>it</span>
              </Link>
            </div>
          </div>
        ))}
      </div>
      <div className={s.foot}>{cost}</div>
    </Section>
  );
}
