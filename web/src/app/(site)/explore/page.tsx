import { MAX_QUERY, WHEN } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Categories } from "../../categories";
import { Icon } from "../../icons";
import { OPEN_GRAPH, X_HANDLE } from "../../site";
import ev from "../event/[slug]/event.module.css";
import { places, search } from "./explore";
import s from "./explore.module.css";
import { exploreHref, narrowed, type Params, readParams, seo } from "./params";
import { CANT, Events, Results, Row } from "./results";

// heyorbit.in/explore (heyorbit.in redesign, 7 Dec 2026: the Search artboard): the search field, the When and Free
// chips, the categories, then This weekend and Places to play, or one grid of what the search found. The city is the
// tab bar's picker (`in`). Owner, 7 Dec: places have no price yet, so "From ₹…/hr" waits.

// A category and a city are each a page search can find ("Comedy in Hyderabad", params.ts seo()). A view with words in
// it, or with nothing on, stays out of the index; its links are still followed (8 Dec 2026).
export async function generateMetadata({ searchParams }: PageProps<"/explore">): Promise<Metadata> {
  const p = readParams(await searchParams);
  const { canonical, title, description } = seo(p);
  const thin = !!p.q || (await empty(p));
  return {
    title,
    description,
    alternates: { canonical },
    ...(thin && { robots: { index: false, follow: true } }),
    openGraph: { ...OPEN_GRAPH, url: canonical, title: `${title} · Orbit`, description },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${title} · Orbit`, description },
  };
}

// Nothing on, by the same reads the page draws from: the results grid, or a city's This weekend and Places to play. A
// read that failed (null) isn't "nothing on", so an API blip never takes a page out of the index.
async function empty(p: Params): Promise<boolean> {
  if (narrowed(p)) {
    const r = await search(p);
    return !!r && !r.events.length;
  }
  if (!p.in) return false;
  const [wk, pl] = await Promise.all([search({ when: "weekend", in: p.in }), places(p.in)]);
  return !!wk && !!pl && !wk.events.length && !pl.places.length;
}

// The fallback is the same page with nothing picked, so a chip or a category keeps the page in place while the list
// loads, rather than blanking it.
export default function Explore({ searchParams }: PageProps<"/explore">) {
  return (
    <Suspense
      fallback={
        <>
          <Top p={{}} />
          <div className={ev.space} />
        </>
      }
    >
      <ExplorePage searchParams={searchParams} />
    </Suspense>
  );
}

async function ExplorePage({ searchParams }: { searchParams: PageProps<"/explore">["searchParams"] }) {
  const p = readParams(await searchParams);
  return (
    <>
      <Top p={p} />
      {narrowed(p) ? <Results p={p} /> : <Browse city={p.in} />}
    </>
  );
}

function Top({ p }: { p: Params }) {
  return (
    <>
      <section className={s.top}>
        <form action="/explore" role="search" className={s.field}>
          <Icon name="search" size={22} />
          <input
            key={p.q ?? ""}
            type="search"
            name="q"
            defaultValue={p.q}
            maxLength={MAX_QUERY}
            aria-label="Search events, hosts and places"
            placeholder="Search events, hosts and places"
          />
          {p.when && <input type="hidden" name="when" value={p.when} />}
          {p.free && <input type="hidden" name="free" value="1" />}
          {p.category && <input type="hidden" name="category" value={p.category} />}
          {p.in && <input type="hidden" name="in" value={p.in} />}
        </form>
        <div className={s.chips}>
          <div className={s.seg} role="group" aria-label="When">
            {WHEN.map((w) => (
              <Chip key={w.id} on={p.when === w.id} href={exploreHref(p, { when: p.when === w.id ? undefined : w.id })}>
                {w.label}
              </Chip>
            ))}
          </div>
          <div className={s.seg} role="group" aria-label="Price">
            <Chip on={!!p.free} href={exploreHref(p, { free: p.free ? undefined : true })}>
              Free
            </Chip>
          </div>
        </div>
      </section>
      <section className={s.words}>
        <Categories on={p.category} href={(slug) => exploreHref(p, { category: p.category === slug ? undefined : slug })} />
      </section>
    </>
  );
}

// Nothing narrowed: what's on this weekend, and places to play. A section with nothing in it is left out; one that
// didn't load leaves the other and says so.
async function Browse({ city }: { city: string | undefined }) {
  const [wk, pl] = await Promise.all([search({ when: "weekend", in: city }), places(city)]);
  const events = wk?.events ?? [];
  const spots = pl?.places ?? [];
  return (
    <>
      {events.length > 0 && (
        <section className={s.section}>
          <h2>This weekend</h2>
          <Events events={events} />
        </section>
      )}
      {spots.length > 0 && (
        <section className={s.section}>
          <h2>Places to play</h2>
          <div className={s.rows}>
            {spots.map((x) => (
              <Row key={x.id} h={x} line={[x.stations, x.area].filter(Boolean).join(" · ")} />
            ))}
          </div>
        </section>
      )}
      {!wk || !pl ? (
        <p className={ev.note}>{CANT}</p>
      ) : (
        !events.length &&
        !spots.length && (
          <section className={s.section}>
            <h2>This weekend</h2>
            <p className={s.none}>{city ? `Nothing on in ${city} yet. Try another city.` : "Nothing on yet. Check back soon."}</p>
          </section>
        )
      )}
    </>
  );
}

function Chip({ on, href, children }: { on: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "true" : undefined} className={on ? `${s.chip} ${s.on}` : s.chip}>
      {children}
    </Link>
  );
}
