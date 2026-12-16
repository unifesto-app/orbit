import Link from "next/link";
import { Art } from "../cards";
import { dateParts } from "../format";
import { bigPrice, bigWhen, seats } from "./big-lines";
import s from "./big.module.css";
import { homeData } from "./data";

// Big ones coming up (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W8): the top 3 from GET /public/big, a
// big date beside each. Left out when there's none (open question 4). No <Suspense>, as in What's on: with one, the
// prerendered rows sit in a hidden div that React swaps in after the first paint, and the page under them jumps. Next's
// instant-navigation check is off for Home (page.tsx).
export async function Big() {
  const { big } = await homeData();
  if (!big.length) return null;
  return (
    <section aria-labelledby="big" className={s.big}>
      <div className={s.top}>
        <h2 id="big">Big ones coming up</h2>
        <Link href="/explore" className={s.all}>
          See all
        </Link>
      </div>
      <div className={s.list}>
        {big.map((e) => {
          const left = seats(e);
          return (
            <Link key={e.id} href={`/event/${e.slug}`} className={s.row}>
              <span className={s.date}>
                <span className={`num ${s.n}`}>{dateParts(e.startsAt).date}</span>
                <span className={s.when}>{bigWhen(e.startsAt, e.endsAt)}</span>
              </span>
              <span className={s.text}>
                <span className={s.title}>{e.title}</span>
                {/* Home lists all of India, so the place says the city. */}
                <span className={s.place}>{e.place ? `${e.place.venue} · ${e.place.city}` : "Online"}</span>
                <span className={`num ${s.price}`}>{bigPrice(e)}</span>
                {left && (
                  <span className={s.seats}>
                    <span className={s.line}>
                      <span className="num">{left.taken}</span> of <span className="num">{left.total}</span> taken
                    </span>
                    <span className={s.bar} aria-hidden>
                      <span style={{ width: `${left.pct}%` }} />
                    </span>
                  </span>
                )}
              </span>
              {/* Beside its title: alt "". Below the fold: lazy. */}
              <Art e={e} alt="" className={s.art} lazy />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
