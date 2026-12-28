import Link from "next/link";
import { Art } from "../cards";
import { dateParts } from "../format";
import { from21 } from "./age";
import { Tag21 } from "./age-tag";
import { bigPrice, bigWhen, seats } from "./big-lines";
import s from "./big.module.css";
import { homeData } from "./data";

// Big ones coming up (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W8): the top 3 from GET /public/big.
// Take 2 of its redesign (approved 17 Dec 2026, done 23 Dec, no props; plan NB27 LH2): the most taken one leads, the
// next two under it; each a picture and a poster's caption: the title, the date, the place, the price and how many are
// taken. Left out when there's none (open question 4). No <Suspense>, as in What's on: with one, the prerendered rows
// sit in a hidden div that React swaps in after the first paint, and the page under them jumps. Next's
// instant-navigation check is off for Home (page.tsx).
export async function Big() {
  const { big } = await homeData();
  if (!big.length) return null;
  return (
    <section aria-labelledby="big" className={s.big} {...from21(...big)}>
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
            <Link key={e.id} href={`/event/${e.slug}`} className={s.row} {...from21(e)}>
              {/* Beside its title: alt "". Below the fold: lazy. */}
              <Art e={e} alt="" lazy />
              <span className={s.text}>
                <span className={s.title}>{e.title}</span>
                <span className={`num ${s.when}`}>
                  {dateParts(e.startsAt).date} {bigWhen(e.startsAt, e.endsAt)}
                </span>
                {/* Home lists all of India, so the place says the city. */}
                <span className={s.place}>{e.place ? `${e.place.venue} · ${e.place.city}` : "Online"}<Tag21 e={e} /></span>
                <span className={s.price}>
                  <span className="num">{bigPrice(e)}</span>
                  {left && (
                    <span className={s.taken}>
                      {" · "}
                      <span className="num">{left.taken}</span> of <span className="num">{left.total}</span> taken
                    </span>
                  )}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
