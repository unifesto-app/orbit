import { categories, type EventCard, eventStatus, isNews, MAX_QUERY, type PlaceCard, statusEvent, WHEN } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { now } from "../../(site)/event/[slug]/event";
import { CANT, Results } from "../../(site)/explore/results";
import { narrowed, type Params, readParams } from "../../(site)/explore/params";
import { dateParts } from "../../format";
import { Liquid } from "../hero";
import { Tile } from "../play";
import { Card } from "../week";
import { City } from "./city";
import { exploreData } from "./data";
import { whenDates } from "./dates";
import { href } from "./href";
import s from "./explore.module.css";

// The new Explore (plan F48 W15; Explore and ExploreMobile boards, approved 11 Dec 2026), built at /explore-next in
// Home's shell until it replaces /explore; kept out of search till then. The top (glass, search, city), the kinds and
// When rows, then This weekend and Places to play, or today's result rows when anything narrows the list.
export const metadata: Metadata = { title: "Explore", robots: { index: false, follow: false } };

// Lists and picked states come in the first HTML (no Suspense, no fallback that swaps): the page waits on searchParams
// and the minute-cached read, so a move here waits on the server. Next's instant-navigation check would flag that, and
// instant = false also lifts the static-shell check for this route; it's meant, as on Home.
export const instant = false;

export default async function ExploreNext({ searchParams }: PageProps<"/explore-next">) {
  const p = readParams(await searchParams);
  if (narrowed(p))
    return (
      <>
        <Top p={p} />
        <Filters p={p} now={now()} />
        <div className={s.results}>
          <Results p={p} />
        </div>
      </>
    );
  const data = await exploreData(p.in);
  return (
    <>
      <Top p={p} />
      <Filters p={p} now={data.now} />
      <Browse p={p} {...data} />
    </>
  );
}

function Top({ p }: { p: Params }) {
  return (
    <div className={s.top}>
      <Liquid className={s.liquid} />
      <section className={s.head}>
        <h1>Explore</h1>
        <form action="/explore-next" role="search" className={s.search}>
          <label htmlFor="explore-q">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="sr-only">Search events, hosts and places</span>
          </label>
          <input
            key={p.q ?? ""}
            id="explore-q"
            type="search"
            name="q"
            defaultValue={p.q}
            maxLength={MAX_QUERY}
            placeholder="Search events, hosts and places"
          />
          {p.when && <input type="hidden" name="when" value={p.when} />}
          {p.free && <input type="hidden" name="free" value="1" />}
          {p.category && <input type="hidden" name="category" value={p.category} />}
          {p.in && <input type="hidden" name="in" value={p.in} />}
        </form>
        <City p={p} />
      </section>
    </div>
  );
}

// The kinds in Resolution, then When and Free: each a link that toggles its part of the URL. A picked one gets the Lilac
// bar and its group's others turn grey; Free is its own group.
function Filters({ p, now }: { p: Params; now: number }) {
  const dates = whenDates(now);
  return (
    <section aria-labelledby="filters" className={s.filters}>
      <h2 id="filters" className="sr-only">
        Filters
      </h2>
      <nav aria-label="Kinds" className={`${s.res} ${s.kinds} ${s.pick}`}>
        {categories.map((c, i) => (
          <Fragment key={c.slug}>
            {i > 0 && (
              <span aria-hidden="true" className={s.star}>
                ✦
              </span>
            )}
            <Link href={href(p, { category: p.category === c.slug ? undefined : c.slug })} aria-current={p.category === c.slug ? "true" : undefined}>
              {c.label}
            </Link>
          </Fragment>
        ))}
      </nav>
      <div className={s.when}>
        <div role="group" aria-label="When" className={`${s.days} ${s.pick}`}>
          {WHEN.map((w) => (
            <Pick key={w.id} on={p.when === w.id} to={href(p, { when: p.when === w.id ? undefined : w.id })} n={dates[w.id]} label={w.label} />
          ))}
        </div>
        <div role="group" aria-label="Price" className={`${s.free} ${s.pick}`}>
          <Pick on={!!p.free} to={href(p, { free: p.free ? undefined : true })} n="₹0" label="Free" />
        </div>
      </div>
    </section>
  );
}

function Pick({ on, to, n, label }: { on: boolean; to: string; n: string; label: string }) {
  return (
    <Link href={to} aria-current={on ? "true" : undefined} className={s.item}>
      <span className={`${s.res} ${s.n}`}>{n}</span>
      <span className={s.label}>{label}</span>
    </Link>
  );
}

// Nothing narrowed: This weekend (the board's 6) and every place to play. A section with nothing in it is left out; a
// read that failed says so, as on /explore.
function Browse({ p, now, weekend, places }: { p: Params; now: number; weekend: EventCard[] | null; places: PlaceCard[] | null }) {
  const events = weekend?.slice(0, 6) ?? [];
  const spots = places ?? [];
  return (
    <>
      {events.length > 0 && (
        <section aria-labelledby="weekend" className={s.section}>
          <div className={s.bar}>
            <h2 id="weekend">This weekend</h2>
            <Link href={href({ in: p.in }, { when: "weekend" })} className={s.all}>
              See all
            </Link>
          </div>
          <div className={s.cards}>
            {events.map((e) => {
              const st = eventStatus(statusEvent(e), now);
              const { weekday, date } = dateParts(e.startsAt);
              return (
                <Card key={e.id} e={e} place={`${weekday} ${date} · ${e.place ? e.place.venue : "Online"}`}>
                  {isNews(st) && <span className={s.status}>{st.short}</span>}
                </Card>
              );
            })}
          </div>
        </section>
      )}
      {spots.length > 0 && (
        <section aria-labelledby="places" className={s.section}>
          <div className={s.bar}>
            <h2 id="places">Places to play</h2>
          </div>
          <div className={s.places}>
            {spots.map((x) => (
              <Link key={x.id} href={`/h/${x.slug}`} className={s.place}>
                <Tile name={x.name} banner={x.banner} className={s.tile} />
                <span className={s.words}>
                  <span className={s.name}>{x.name}</span>
                  <span className={s.line}>
                    {[x.stations, x.area].filter(Boolean).map((t, i) => (
                      <span key={i}>
                        {i > 0 && <span className={s.dot}> · </span>}
                        {t}
                      </span>
                    ))}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {!weekend || !places ? (
        <p className={`${s.section} ${s.none}`}>{CANT}</p>
      ) : (
        !events.length &&
        !spots.length && (
          <section aria-labelledby="weekend" className={s.section}>
            <h2 id="weekend">This weekend</h2>
            <p className={s.none}>{p.in ? `Nothing on in ${p.in} yet. Try another city.` : "Nothing on yet. Check back soon."}</p>
          </section>
        )
      )}
    </>
  );
}
