import Link from "next/link";
import { initials } from "../format";
import { homeData } from "./data";
import { lit } from "./defs";
import s from "./loved.module.css";

// Most loved this month (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W13): the top 5 people and hosts from
// GET /public/loved, a monogram (or a host's logo) over each name. Left out when there's none (open question 4); no
// <Suspense>, as in Big ones. No "See all": no page lists most loved.
export async function Loved() {
  const { loved } = await homeData();
  if (!loved.length) return null;
  return (
    <section aria-labelledby="loved" className={s.loved}>
      <div className={s.top}>
        <h2 id="loved">Most loved this month</h2>
      </div>
      <ul className={s.list}>
        {loved.map((l, i) => (
          <li key={`${l.kind}-${l.id}`}>
            <Link href={l.kind === "person" ? `/p/${l.id}` : `/h/${l.slug}`} className={`${s.item} ${s[`c${i}`]}`}>
              {l.kind === "host" && l.logo ? (
                // The name is right under it: alt "". Below the fold: lazy.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.logo} alt="" width={200} height={200} loading="lazy" className={`${s.mono} ${s.host}`} />
              ) : (
                // The initials in their own span: cqw measures the box around them, not the box that is the container.
                <span aria-hidden="true" className={`${s.mono} ${l.kind === "host" ? s.host : ""}`}>
                  <span className={`${s.res} ${s.ini}`}>{initials(l.name)}</span>
                </span>
              )}
              <span className={s.name}>{l.name}</span>
              {l.line && <span className={s.line}>{l.line}</span>}
              <span className={s.count}>
                <svg aria-hidden="true" viewBox="0 0 100 110" width="20" height="22">
                  <use href={`#${lit.heart}`} />
                </svg>
                <span>
                  <b className="num">{l.loves.toLocaleString("en-IN")}</b> loved it
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
