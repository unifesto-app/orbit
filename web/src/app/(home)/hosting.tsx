import Link from "next/link";
import eventPartner from "./event-partner.webp";
import s from "./hosting.module.css";
import playPartner from "./play-partner.webp";

// Hosting something? (Take 3 and Mobile boards, approved 10 Dec 2026): the two host apps, each to its place on For hosts
// (owner, Q10, 10 Dec 2026). The icons are the approved indigo ones at 144px, as static imports (see hero.tsx).

const APPS = [
  ["Event Partner", "Create events, sell tickets, check people in", eventPartner, "/for-hosts#ep"],
  ["Play Partner", "Sell turf, court and gaming slots by the hour", playPartner, "/for-hosts#pp"],
] as const;

export function Hosting() {
  return (
    <section aria-labelledby="hosting-title" className={s.section}>
      <div className={s.words}>
        <h2 id="hosting-title">Hosting something?</h2>
        <p>Put it on Orbit and run it from your phone.</p>
      </div>
      <div className={s.apps}>
        {APPS.map(([name, line, icon, href]) => (
          <div key={name} className={s.app}>
            <div className={s.about}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={icon.src} alt="" width={72} height={72} className={s.icon} />
              <div>
                <div className={s.name}>{name}</div>
                <div className={s.line}>{line}</div>
              </div>
            </div>
            <Link href={href} className={`button ${s.get}`}>
              Get {name}
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
