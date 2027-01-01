import Link from "next/link";
import glass from "../_shell/glass.module.css";
import { Cards } from "./cards";
import { LetGo } from "./kept";
import { dayName, exploreHref, narrowed, type Params } from "./params";
import s from "./states.module.css";
import type { elsewhere } from "./view";

// What Explore says when there's nothing to show (docs/design/website/explore/: explore-down, explore-nothing-on,
// explore-nothing-in-city, explore-no-results), and what's on elsewhere under it.

const Say = ({ title, line, children }: { title: string; line: string; children: React.ReactNode }) => (
  <div className={s.say}>
    <h2>{title}</h2>
    <p>{line}</p>
    <div>{children}</div>
  </div>
);

const bright = `${glass.btn} ${glass.bright}`;

/** A read that failed: the same address again, asked of the server. */
export const Down = () => (
  <Say title="Explore can’t load right now" line="Try again in a minute.">
    <a href="" className={bright}>
      Try again
    </a>
  </Say>
);

/** Why there's nothing: a day gone by, words or filters that match none, a city with nothing on, or nothing anywhere. */
function Why({ p, gone }: { p: Params; gone: boolean }) {
  const clear = exploreHref({ in: p.in }, {});
  if (p.q)
    return (
      <Say title={`Nothing matches “${p.q}”`} line="Try another word, day or city.">
        <Link href={clear} scroll={false} className={bright}>
          Clear search
        </Link>
      </Say>
    );
  if (gone)
    return (
      <Say title={`Nothing on ${dayName(p.day!)}`} line="That day has gone by.">
        <Link href={exploreHref(p, { day: undefined })} scroll={false} className={bright}>
          See what’s next
        </Link>
      </Say>
    );
  if (narrowed(p) || p.day)
    return (
      <Say title="Nothing matches yet" line="Try another kind, day or city.">
        <Link href={clear} scroll={false} className={bright}>
          Clear filters
        </Link>
      </Say>
    );
  return (
    <Say title={p.in ? `Nothing on in ${p.in} yet` : "Nothing on yet"} line="Check back soon, or put your own on Orbit.">
      {p.in && <LetGo href="/explore" scroll={false} className={bright}>See every city</LetGo>}
      <Link href="/for-hosts" className={p.in ? `${glass.btn} ${glass.clear}` : bright}>
        For hosts
      </Link>
    </Say>
  );
}

/** Why there's nothing, then three kinds on the next day with anything on. `away`: in other cities than the picked one, which
 * their links let go of, or it would come back with nothing again. */
export const Nothing = ({ p, today, on, away }: { p: Params; today: string; on: ReturnType<typeof elsewhere>; away: boolean }) => (
  <>
    <Why p={p} gone={!!p.day && p.day < today} />
    {on && (
      <div className={s.elsewhere}>
        <h2>
          <span className={on.word ? "res" : "num"}>{on.label}</span> {away && <span className={s.where}>in other cities</span>}
        </h2>
        <Cards cards={on.cards} letGo={away} />
      </div>
    )}
  </>
);
