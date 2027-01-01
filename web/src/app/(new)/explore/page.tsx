import type { EventCard } from "@orbit/contract";
import type { Metadata } from "next";
import { indiaDate } from "../../(home)/slots";
import { under21 } from "../../(home)/age";
import { exploreShare, exploreView } from "../../share/rules";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../site";
import { daysUnder21, type WeekDay } from "../_home/rules";
import { Section } from "../_shell/section";
import { Cards, Coming } from "../_explore/cards";
import { exploreWeek, type Found, narrowing, onView, readElsewhere, readView } from "../_explore/data";
import { Kept } from "../_explore/kept";
import { narrowed, query, readParams, seo } from "../_explore/params";
import { People } from "../_explore/people";
import { Photos } from "../_explore/photos";
import { Play } from "../_explore/play";
import { Down, Nothing } from "../_explore/states";
import { Count, Top } from "../_explore/top";
import { drawnTwice, elsewhere, foundCards, heading, kindMenu, pickedDay, type Shown, weekCards } from "../_explore/view";
import s from "../_explore/page.module.css";

// Explore, /explore (docs/design/website/explore/): the shape of a night, every kind a card in its own colour and the kinds
// with most on first. The address says what's shown (_explore/params.ts), view.ts what that is.

// A category and a city are each a page search can find ("Comedy in Hyderabad", params.ts seo()). A view with words in
// it, or with nothing on, stays out of the index; its links are still followed (8 Dec 2026). A day's view stays out too,
// and its links aren't followed: every day would multiply the filters' addresses for a crawler.
export async function generateMetadata({ searchParams }: PageProps<"/explore">): Promise<Metadata> {
  const p = readParams(await searchParams);
  const { canonical, title, description } = seo(p);
  const [events, all] = await Promise.all([onView(exploreView(p)), p.q || p.day ? null : exploreWeek(narrowing(p))]);
  // A read that failed isn't "nothing on", so an API blip never takes a page out of the index
  const empty = !!all?.days && (narrowed(p) || !!p.in) && all.days.every((d) => !d.events.length && d.count !== null);
  const thin = !!p.q || !!p.day || empty;
  // The view's share image (plan NB25 WZ6), or the site's for plain Explore and when no event has a picture.
  const share = exploreShare(p, events ?? []);
  const images = share ? [{ url: SITE + share.path, width: 1200, height: 630, alt: share.alt }] : OPEN_GRAPH.images;
  return {
    title,
    description,
    alternates: { canonical },
    ...(thin && { robots: { index: false, follow: !p.day } }),
    openGraph: { ...OPEN_GRAPH, url: canonical, title: `${title} · Orbit`, description, images },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${title} · Orbit`, description, images },
  };
}

// The cards and the picked states come in the first HTML (no Suspense, no fallback that swaps): the page waits on
// searchParams and the minute-cached read, so a move here waits on the server. Next's instant-navigation check would flag
// that, and instant = false also lifts the static-shell check for this route; it's meant, as on Home.
export const instant = false;

export default async function Explore({ searchParams }: PageProps<"/explore">) {
  const p = readParams(await searchParams);
  const { now, rail, words, days, every } = await readView(p);
  const date = pickedDay(p, now);
  const picked = rail.findIndex((d) => d.date === date); // -1 for the week, and for a day past it
  const down = p.q ? !words : !days;
  const events = words?.events ?? days?.flatMap((d) => d.events) ?? [];

  const show = (on: EventCard[], of: WeekDay[]): Shown => (down ? NONE : words ? foundCards(on, words.known, p, now) : weekCards(of, p, now));
  const all = show(events, days ?? []);
  const less = show(under21(events), daysUnder21(days ?? []));
  const people = !!words && words.hosts.length + words.people.length > 0;

  // The kinds' menu counts the picked day's, or the week's
  const counted = (every ?? []).filter((d) => !date || d.date === date);
  const menu = (of: WeekDay[]) => kindMenu(of.flatMap((d) => d.events), of.length > 0 && of.every((d) => d.count !== null));

  // Nothing to show, for everyone or only under 21: what's on elsewhere goes under why
  const empty = (x: Shown) => !down && !people && !x.cards.length;
  const other = empty(all) || empty(less) ? await readElsewhere(p) : null;
  const twice = drawnTwice(events, other?.days?.flatMap((d) => d.events) ?? []);
  const body = (x: Shown, eager: boolean) =>
    empty(x) ? <Nothing p={p} today={indiaDate(now)} on={other?.days ? elsewhere(eager ? other.days : daysUnder21(other.days), now, other.city) : null} away={!!p.in && !other?.city} /> : <Listed cards={x.cards} words={words} eager={eager} />;

  const view = query({ ...p, venues: undefined });
  const lit = empty(all) && !p.day && !p.when ? null : date && picked < 0 ? undefined : date;
  // Play at goes with a plain evening: tonight's, tomorrow's, or the week's
  const plays = !down && !narrowed(p) && (!date || picked === 0 || picked === 1);
  return (
    <>
      <Section tone="ww" className={s.page} data-explore="">
        <h1 className="sr-only">{heading(p, now)}</h1>
        <Kept p={p} />
        {events.length > 0 && narrowed(p) && <ItemList events={events} />}
        <Top p={p} now={now} days={rail} lit={lit} kinds={{ all: menu(counted), young: menu(daysUnder21(counted)) }}>
          <Twice all={all.count && <Count>{all.count}</Count>} less={less.count && <Count>{less.count}</Count>} same={!twice} />
        </Top>
        <div key={view} className={s.body}>
          {down ? <Down /> : <Twice all={body(all, true)} less={twice && body(less, false)} same={!twice} />}
          <Photos />
        </div>
        <Coming />
      </Section>
      {plays && <Play p={p} tomorrow={picked === 1} close={empty(all)} />}
    </>
  );
}

const NONE: Shown = { cards: [], count: null };

/** What everyone is shown, and what someone under 21 is shown in its place (age.ts); one of them when they're the same. */
const Twice = ({ all, less, same }: { all: React.ReactNode; less: React.ReactNode; same: boolean }) =>
  same ? (
    all
  ) : (
    <>
      <div data-21="" className={s.twin}>{all}</div>
      <div data-under21="" className={s.twin}>{less}</div>
    </>
  );

function Listed({ cards, words, eager }: { cards: Shown["cards"]; words: Found | null; eager: boolean }) {
  const who = words ? words.hosts.length + words.people.length : 0;
  return (
    <Cards cards={cards} eager={eager}>
      {words && who > 0 && <People hosts={words.hosts} people={words.people} beside={who <= 3 && cards.length === 1 && cards[0]!.size === "wide"} />}
    </Cards>
  );
}

// The events shown, in order, for search engines and AI answers (schema.org ItemList). Titles are the API's text, so
// `<` is escaped.
function ItemList({ events }: { events: Found["events"] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: events.map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/event/${e.slug}`, name: e.title })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}
