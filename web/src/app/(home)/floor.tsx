import { formatPrice } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import { when } from "../format";
import { from21 } from "./age";
import { Tag21 } from "./age-tag";
import { homeData } from "./data";
import { floorRows, howMany } from "./floor-rows";
import s from "./floor.module.css";

// Home's last band, above the footer (UI pattern 18, owner 23 and 25 Dec 2026): this week's real posters lie on a floor
// that runs off to a lit horizon, and the one under the pointer stands up with its name. Phones get two flat rows. The
// posters repeat What's on this week, so they're out of the reading and Tab order: the line and Explore say it all.
export async function Floor() {
  const { floor, weekCount } = await homeData();
  const rows = floorRows(floor);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="floor" className={s.floor} {...from21(...floor)}>
      <h2 id="floor" className={s.res}>
        every night, somewhere
      </h2>
      <div className={s.go}>
        <p>
          <span className="num">{howMany(weekCount)}</span> on this week
        </p>
        <Link href="/explore?when=week" className="button">
          Explore
        </Link>
      </div>
      <div aria-hidden="true" className={s.room}>
        <div className={s.ground}>
          {rows.map((row, r) => (
            <div key={r} className={s.row}>
              {row.map((e, c) => (
                <Link key={c} href={`/event/${e.slug}`} tabIndex={-1} prefetch={false} className={`${s.spot} ${r === 2 && c === 5 ? s.up : ""}`} {...from21(e)}>
                  <span className={s.stand}>
                    <Art e={e} alt="" lazy />
                    <span className={s.about}>
                      <span className={s.name}>{e.title}</span>
                      <span className={`num ${s.when}`}>
                        {when(e.startsAt)} · {formatPrice(e.pricePaise ?? 0)}
                        <Tag21 e={e} />
                      </span>
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
