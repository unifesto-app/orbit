import { categories, type EventCard, eventStatus, isNews, type PlaceCard, statusEvent, WHEN } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment } from "react";
import { now } from "../event/[slug]/event";
import { dateParts } from "../../format";
import { exploreShare, viewOf } from "../../share/rules";
import { OPEN_GRAPH, X_HANDLE } from "../../site";
import { Band } from "../band";
import { Tile } from "../play";
import { Card } from "../week";
import { City } from "./city";
import { exploreData } from "./data";
import { whenDates } from "./dates";
import { search } from "./explore";
import { exploreHref, narrowed, type Params, readParams, seo } from "./params";
import { Failed, Narrowed, NothingOn } from "./states";
import { Typing } from "./typing";
import s from "./explore.module.css";
import { Figures } from "../figures";

// heyorbit.in/explore (plan F48 W15–W18; Explore and ExploreMobile boards, approved 11 Dec 2026), in Home's shell: the
// top (glass, search, city), the kinds and When rows, then This weekend and Places to play, or what the search found
// (states.tsx) when anything narrows the list.

// A category and a city are each a page search can find ("Comedy in Hyderabad", params.ts seo()). A view with words in
// it, or with nothing on, stays out of the index; its links are still followed (8 Dec 2026).
export async function generateMetadata({ searchParams }: PageProps<"/explore">): Promise<Metadata> {
  const p = readParams(await searchParams);
  const { canonical, title, description } = seo(p);
  const thin = !!p.q || (await empty(p));
  const share = await card(p);
  const images = share ? [{ url: share.path, width: 1200, height: 630, alt: share.alt }] : OPEN_GRAPH.images;
  return {
    title,
    description,
    alternates: { canonical },
    ...(thin && { robots: { index: false, follow: true } }),
    openGraph: { ...OPEN_GRAPH, url: canonical, title: `${title} · Orbit`, description, images },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${title} · Orbit`, description, images },
  };
}

// The view's own card, drawn at /share/ (plan NB25 WZ6): its category and city's events, by the read its page makes (the
// same one when nothing else narrows it). Words, a day or Free share it, as they share its canonical. None for plain
// /explore, or when the read fails or has no pictures: the site's image.
async function card(p: Params) {
  const v = viewOf(p);
  if (!v.category && !v.in) return null;
  const events = v.category ? (await search(v))?.events : (await exploreData(v.in)).weekend;
  return events ? exploreShare(v, events) : null;
}

// Nothing on, by the same reads the page draws from: the search, or a city's This weekend and Places to play. A read
// that failed (null) isn't "nothing on", so an API blip never takes a page out of the index.
async function empty(p: Params): Promise<boolean> {
  if (narrowed(p)) {
    const r = await search(p);
    return !!r && !r.events.length;
  }
  if (!p.in) return false;
  const { weekend, places } = await exploreData(p.in);
  return !!weekend && !!places && !weekend.length && !places.length;
}

// Lists and picked states come in the first HTML (no Suspense, no fallback that swaps): the page waits on searchParams
// and the minute-cached read, so a move here waits on the server. Next's instant-navigation check would flag that, and
// instant = false also lifts the static-shell check for this route; it's meant, as on Home.
export const instant = false;

export default async function Explore({ searchParams }: PageProps<"/explore">) {
  const p = readParams(await searchParams);
  if (narrowed(p)) {
    await connection(); // the clock is read per request (not while prerendering), as search() reads
    return (
      <>
        <Top p={p} />
        <Filters p={p} now={now()} />
        <Narrowed p={p} />
      </>
    );
  }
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
    <Band title="Explore" className={s.top}>
      <Typing p={p} />
      <City p={p} />
    </Band>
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
            <Link href={exploreHref(p, { category: p.category === c.slug ? undefined : c.slug })} aria-current={p.category === c.slug ? "true" : undefined}>
              {c.label}
            </Link>
          </Fragment>
        ))}
      </nav>
      <div className={s.when}>
        <div role="group" aria-label="When" className={`${s.days} ${s.pick}`}>
          {WHEN.map((w) => (
            <Pick key={w.id} on={p.when === w.id} to={exploreHref(p, { when: p.when === w.id ? undefined : w.id })} n={dates[w.id]} label={w.label} />
          ))}
        </div>
        <div role="group" aria-label="Price" className={`${s.free} ${s.pick}`}>
          <Pick on={!!p.free} to={exploreHref(p, { free: p.free ? undefined : true })} n="₹0" label="Free" />
        </div>
      </div>
    </section>
  );
}

function Pick({ on, to, n, label }: { on: boolean; to: string; n: string; label: string }) {
  return (
    <Link href={to} aria-current={on ? "true" : undefined} className={s.item}>
      <span className={`num ${s.n}`}>{n}</span>
      <span className={s.label}>
        <Figures text={label} />
      </span>
    </Link>
  );
}

// Nothing narrowed: This weekend (the board's 6) and every place to play. A section with nothing in it is left out; a
// read that failed says so after what loaded, and nothing at all says nothing's on (states.tsx).
function Browse({ p, now, weekend, places }: { p: Params; now: number; weekend: EventCard[] | null; places: PlaceCard[] | null }) {
  const events = weekend?.slice(0, 6) ?? [];
  const spots = places ?? [];
  return (
    <>
      {events.length > 0 && (
        <section aria-labelledby="weekend" className={s.section}>
          <div className={s.bar}>
            <h2 id="weekend">This weekend</h2>
            <Link href={exploreHref({ in: p.in }, { when: "weekend" })} className={s.all}>
              See all
            </Link>
          </div>
          <div className={s.cards}>
            {events.map((e) => {
              const st = eventStatus(statusEvent(e), now);
              const { weekday, date } = dateParts(e.startsAt);
              return (
                <Card key={e.id} e={e} when={`${weekday} ${date}`} place={e.place ? e.place.venue : "Online"}>
                  {isNews(st) && (
                    <span className={s.status}>
                      <Figures text={st.short} />
                    </span>
                  )}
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
      {!weekend || !places ? <Failed p={p} /> : !events.length && !spots.length && <NothingOn city={p.in} />}
    </>
  );
}
