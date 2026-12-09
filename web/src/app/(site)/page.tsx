import { categories, type EventCard, formatPrice, MAX_QUERY, qr, qrPath, type WhenChip } from "@orbit/contract";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { cache, Suspense } from "react";
import { API_URL } from "../api";
import { PosterCard } from "../cards";
import c from "../cards.module.css";
import { Categories } from "../categories";
import { dateParts, time } from "../format";
import { Icon } from "../icons";
import { CONTACT, DESCRIPTION, SITE, SOCIAL, STORES, STORES_LIVE } from "../site";
import ev from "./event/[slug]/event.module.css";
import x from "./explore/explore.module.css";
import h from "./home.module.css";

// Orbit's Home (heyorbit.in redesign, 7 Dec 2026: the Home artboard): the line and a search, this weekend, the
// categories, what's coming up, then the app and hosting. Every city: the lists are the same for everyone (kept a
// minute, below), and the city the tab bar keeps lives in the browser. Owner, 7 Dec: the app section shows the QR and
// both stores now; both host buttons go to For hosts until the host apps are out. The lists come with the page (a move
// within the site streams them in); a list that's empty or didn't load is left out, with no error.

// Home's own canonical, no longer the root layout's (every page inherited it, 8 Dec 2026).
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(LD) }} />
      <section className={h.hero}>
        <h1>There’s more to life beyond the usual.</h1>
        <form action="/explore" role="search" className={`${x.field} ${h.find}`}>
          <Icon name="search" size={20} />
          <input type="search" name="q" maxLength={MAX_QUERY} aria-label="Search Orbit" placeholder="Comedy, jams, turf, hackathons" />
        </form>
      </section>
      <Suspense fallback={<WeekendHold />}>
        <ThisWeekend />
      </Suspense>
      <section className={h.words}>
        <Categories as="h2" href={(slug) => `/explore?category=${slug}`} />
      </section>
      <Suspense fallback={<UpcomingHold />}>
        <ComingUp />
      </Suspense>
      <section className={h.duo}>
        <div className={h.side}>
          <h2>Your tickets live in the app</h2>
          <p>Book here or in Orbit. Tickets, saves and the hosts you follow stay on your phone, and the door QR works without signal.</p>
          <div className={h.get}>
            <svg role="img" aria-label="QR code that opens the Orbit app" viewBox={QR_BOX} width={112} height={112} shapeRendering="crispEdges" className={h.qr}>
              <path d={QR_PATH} />
            </svg>
            <div className={h.buttons}>
              {STORES.map(([name, , url]) => (
                <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="button">
                  {name}
                </a>
              ))}
            </div>
          </div>
        </div>
        <div className={h.side}>
          <h2>Hosting something?</h2>
          <p>Put it on Orbit with the Event Partner app. Turf, courts and gaming cafés run their slots in Play Partner.</p>
          <div className={`${h.buttons} ${h.get}`}>
            <Link href="/for-hosts#ep" className="button">
              Event Partner
            </Link>
            <Link href="/for-hosts#pp" className="button">
              Play Partner
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

// Both lists, once per request for both sections.
const lists = cache(() => kept());

// This weekend's first four, then the next 7 days' soonest six not already shown (what "See all" opens). Home is the
// busiest page and the API serves the apps too, so the reads are kept in this server for a minute and refreshed behind
// the scenes, rather than made on every view. Kept this long, they're part of the page Next prerenders (9 Dec 2026):
// the lists come in the page's first HTML, not a moment after it, when the holds below had already painted and then
// gave way, and the page jumped (PageSpeed: layout shift 0.236). A failed read is an empty list, kept a minute like any
// other: the build has no API, so that's what it prerenders. The first view after a deploy still gets those empty lists
// and starts the refresh; the views after it get the real ones.
async function kept(): Promise<{ weekend: EventCard[]; upcoming: EventCard[] }> {
  "use cache";
  // Each value is at Next's limit for prerendering: stale under 30, revalidate 0 or expire under 300 makes Home stream
  // its lists again, and the page jumps.
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const [wk, week] = await Promise.all([events("weekend"), events("week")]).catch(() => [[], []]);
  const weekend = wk.slice(0, 4);
  const shown = new Set(weekend.map((e) => e.id));
  return { weekend, upcoming: week.filter((e) => !shown.has(e.id)).slice(0, 6) };
}

async function events(when: WhenChip): Promise<EventCard[]> {
  const res = await fetch(`${API_URL}/public/search?when=${when}`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error(`/public/search ${res.status}`);
  return ((await res.json()) as { events: EventCard[] }).events;
}

async function ThisWeekend() {
  const { weekend } = await lists();
  return weekend.length > 0 && <Weekend events={weekend} />;
}

async function ComingUp() {
  const { upcoming } = await lists();
  return upcoming.length > 0 && <Upcoming events={upcoming} />;
}

function Weekend({ events }: { events: EventCard[] }) {
  return (
    <section className={h.list}>
      <Top title="This weekend" href="/explore?when=weekend" />
      <div className={ev.wk}>
        {events.map((e) => (
          <PosterCard key={e.id} e={e} />
        ))}
      </div>
    </section>
  );
}

// A row as drawn: the day's number over its weekday, the title over "Category · venue · 7 pm", and the price.
function Upcoming({ events }: { events: EventCard[] }) {
  return (
    <section className={h.list}>
      <Top title="Coming up" href="/explore?when=week" />
      <div className={h.rows}>
        {events.map((e) => {
          const { date, weekday } = dateParts(e.startsAt);
          const label = categories.find((k) => k.slug === e.category)?.label;
          return (
            <Link key={e.id} href={`/event/${e.slug}`} className={h.row}>
              <span className={h.day}>
                <span className={h.date}>{date}</span>
                <span className={h.weekday}>{weekday}</span>
              </span>
              <span className={h.what}>
                <span className={h.name}>{e.title}</span>
                <span className={h.meta}>{[label, e.place ? e.place.venue : "Online", time(e.startsAt)].filter(Boolean).join(" · ")}</span>
              </span>
              <span className={h.price}>{formatPrice(e.pricePaise ?? 0)}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

// While a list loads, its section holds its usual height, unseen: the heading, then blank cards or rows of one line each.
const NBSP = "\u00a0";

function WeekendHold() {
  return (
    <section className={`${h.list} ${h.blank}`} aria-hidden="true">
      <Top title="This weekend" href="/explore?when=weekend" />
      <div className={ev.wk}>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`${c.card} ${h.card}`}>
            <span className={c.art} />
            <span className={c.title}>{NBSP}</span>
            <span className={c.meta}>{NBSP}</span>
            <span className={c.price}>{NBSP}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

function UpcomingHold() {
  return (
    <section className={`${h.list} ${h.blank}`} aria-hidden="true">
      <Top title="Coming up" href="/explore?when=week" />
      <div className={h.rows}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className={h.row}>
            <span className={h.day}>
              <span className={h.date}>{NBSP}</span>
              <span className={h.weekday}>{NBSP}</span>
            </span>
            <span className={h.what}>
              <span className={h.name}>{NBSP}</span>
              <span className={h.meta}>{NBSP}</span>
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}

function Top({ title, href }: { title: string; href: string }) {
  return (
    <div className={h.top}>
      <h2>{title}</h2>
      {/* Two of these on the page: the name says which list, as a screen reader's list of links has no headings. */}
      <Link href={href} aria-label={`See all: ${title.toLowerCase()}`}>
        See all
      </Link>
    </div>
  );
}

// The QR for heyorbit.in/app as one path, a rectangle per run of dark modules in a row, with the standard's four modules
// of quiet zone round it (not the artboard's two), so a phone reads it against the dark page.
const QUIET = 4;
const MODULES = qr(`${SITE}/app`);
const QR_BOX = `${-QUIET} ${-QUIET} ${MODULES.length + 2 * QUIET} ${MODULES.length + 2 * QUIET}`;
const QR_PATH = qrPath(MODULES);

// Who Orbit is, for search engines and AI answers (schema.org).
const LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE}/#org`,
      name: "Orbit",
      alternateName: ["heyorbit", "Orbit: Events, Gigs, Meetups"], // the handle, and the stores' name
      url: SITE,
      logo: { "@type": "ImageObject", url: `${SITE}/apple-icon.png`, width: 180, height: 180 }, // app/apple-icon.png's size
      slogan: "There’s more to life beyond the usual.",
      description: DESCRIPTION,
      areaServed: { "@type": "Country", name: "India" },
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: CONTACT, areaServed: "IN", availableLanguage: ["en"] },
      // LinkedIn here only, not in SOCIAL (that's the footer's); the stores once both apps are out.
      sameAs: [
        ...SOCIAL.map(([, url]) => url),
        "https://www.linkedin.com/showcase/heyorbit-in",
        ...(STORES_LIVE ? STORES.map(([, , url]) => url) : []),
      ],
    },
    { "@type": "WebSite", "@id": `${SITE}/#site`, name: "Orbit", url: SITE, inLanguage: "en-IN", publisher: { "@id": `${SITE}/#org` } },
  ],
};
