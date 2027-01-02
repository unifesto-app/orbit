import Link from "next/link";
import { CONTACT } from "../../site";
import c from "../_company/page.module.css";
import { Whole } from "../_host/whole";
import glass from "../_shell/glass.module.css";
import { openings } from "./openings";
import s from "./roles.module.css";
import { byCity, type City, jumps, roleLine, titleIn } from "./rules";

/** The open roles, by city, A to Z. Each is its own link, its name and the line under it. */
export function Roles({ cities }: { cities: City[] }) {
  return (
    <div className={s.cities}>
      {cities.map(({ city, id, roles }) => (
        <section key={id} id={id} aria-labelledby={`${id}-name`} className={s.city}>
          <h3 id={`${id}-name`}>{city}</h3>
          <ul role="list">
            {roles.map((o) => (
              <li key={o.slug}>
                <Link href={`/careers/${o.slug}`} className={s.role}>
                  <span className={s.name}><Whole text={titleIn(o.title, city)} /></span>
                  <span className={s.line}>{roleLine(o, city)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Careers' own part, read on each visit: the roles, none, or that they can't load. */
export async function Open() {
  const list = await openings();
  if (!list)
    return (
      <>
        <h2 id="open">Openings can’t load right now</h2>
        <p className={s.sorry}>Try again in a minute.</p>
        <p className={c.ways}>
          <a href="" className={`${glass.btn} ${glass.bright}`}>
            Try again
          </a>
        </p>
      </>
    );
  if (!list.length)
    return (
      <>
        <h2 id="open">No openings right now</h2>
        <p className={s.none}>
          If you’d like to build Orbit with us anyway, write to{" "}
          <a href={`mailto:${CONTACT}`} className={c.link}>
            {CONTACT}
          </a>{" "}
          and tell us what you’d do.
        </p>
      </>
    );
  const cities = byCity(list);
  return (
    <>
      <h2 id="open">Open roles</h2>
      {jumps(cities) && (
        <nav aria-label="Cities" className={s.jumps}>
          {cities.map(({ city, id }) => (
            <a key={id} href={`#${id}`} className={`${glass.btn} ${glass.clear}`}>
              {city}
            </a>
          ))}
        </nav>
      )}
      <Roles cities={cities} />
    </>
  );
}

/** Where the first few will be. */
export const Waiting = () => (
  <>
    <h2 id="open">Open roles</h2>
    <p role="status" className="sr-only">
      Loading the roles
    </p>
    <div className={`${c.wait} ${s.wait}`}>
      {[1, 2, 3].map((n) => (
        <div key={n}>
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  </>
);
