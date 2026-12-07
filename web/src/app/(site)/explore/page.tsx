import { categories, eventStatus, type EventCard, formatPrice, HOST_KINDS, type HostCard, isNews, MAX_QUERY, statusEvent, WHEN } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Art } from "../../cards";
import { Categories } from "../../categories";
import { cardWhen, initials } from "../../format";
import { Icon } from "../../icons";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../site";
import ev from "../event/[slug]/event.module.css";
import { now } from "../event/[slug]/event";
import { places, search } from "./explore";
import s from "./explore.module.css";
import { exploreHref, heading, narrowed, type Params, readParams, seo } from "./params";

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
        <Categories as="h1" on={p.category} href={(slug) => exploreHref(p, { category: p.category === slug ? undefined : slug })} />
      </section>
    </>
  );
}

const CANT = "Explore can’t load right now. Try again in a minute.";

// Events as the artboard's rows: the picture small, title, when, category and venue, the status with its dot when it's
// news (Filling fast, Almost full, Sold out…), and the price at the right.
function Events({ events }: { events: EventCard[] }) {
  const at = now();
  return (
    <div className={s.rows}>
      {events.map((e) => {
        const st = eventStatus(statusEvent(e), at);
        const label = categories.find((c) => c.slug === e.category)?.label;
        return (
          <Link key={e.id} href={`/event/${e.slug}`} className={`${s.row} ${s.ev}`}>
            <Art e={e} alt="" />
            <span className={ev.fact}>
              <span className={s.name}>{e.title}</span>
              <span className={ev.label}>{cardWhen(e.startsAt, e.endsAt)}</span>
              <span className={ev.label}>{[label, e.place ? e.place.venue : "Online"].filter(Boolean).join(" · ")}</span>
              {isNews(st) && (
                <span className={`${ev.status} ${s.status}`}>
                  <span aria-hidden="true" className={`${ev.dot} ${ev[st.tone]}`} />
                  {st.short}
                </span>
              )}
            </span>
            <span className={s.price}>{formatPrice(e.pricePaise ?? 0)}</span>
          </Link>
        );
      })}
    </div>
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

// Narrowed: one grid of events, then the hosts the words found.
async function Results({ p }: { p: Params }) {
  const r = await search(p);
  if (!r) return <p className={ev.note}>{CANT}</p>;
  if (!r.events.length && !r.hosts.length)
    return (
      <section className={s.section}>
        <h2>{heading(p)}</h2>
        <p className={s.none}>Nothing matches yet. Try another day, or another city.</p>
      </section>
    );
  return (
    <>
      {r.events.length > 0 && (
        <section className={s.section}>
          <ItemList events={r.events} />
          <h2>{heading(p)}</h2>
          <Events events={r.events} />
        </section>
      )}
      {r.hosts.length > 0 && (
        <section className={s.section}>
          <h2>Hosts</h2>
          <div className={s.rows}>
            {r.hosts.map((h) => (
              <Row key={h.id} h={h} line={[HOST_KINDS[h.kind as keyof typeof HOST_KINDS], h.city].filter(Boolean).join(" · ")} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// The events shown, in order, for search engines and AI answers (schema.org ItemList). Titles are the API's text, so
// `<` is escaped.
function ItemList({ events }: { events: EventCard[] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: events.map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/event/${e.slug}`, name: e.title })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}

// A host as a row: its logo or initials, its name, and one line under it.
function Row({ h, line }: { h: HostCard; line: string }) {
  return (
    <Link href={`/h/${h.slug}`} className={s.row}>
      {h.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={h.logo} alt="" width={64} height={64} className={ev.logo} />
      ) : (
        <span aria-hidden="true" className={ev.logo}>
          {initials(h.name)}
        </span>
      )}
      <span className={ev.fact}>
        <span className={s.name}>{h.name}</span>
        {line && <span className={ev.label}>{line}</span>}
      </span>
    </Link>
  );
}

function Chip({ on, href, children }: { on: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "true" : undefined} className={on ? `${s.chip} ${s.on}` : s.chip}>
      {children}
    </Link>
  );
}
