import { bookAction, categories, eventStatus, formatPrice, type PublicEvent, type Status, statusEvent } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Art, PosterCard } from "../../../cards";
import { day, directions, festDays, initials, oneDay, priceRange, runtime, time, when } from "../../../format";
import { Icon, Verified } from "../../../icons";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { event, now, weekend } from "./event";
import s from "./event.module.css";
import { Save } from "./save";
import { Share } from "./share";

// An event's page (heyorbit.in redesign, 7 Dec 2026: the Event artboard): its picture, the panel beside it (title, host,
// status, when, where, price, Save and Share), then what the event has to say, and more on this weekend.
// Book opens /event/<slug>/book while booking is open (on a phone, a bar along the bottom in the tab bar's place). The
// host and its acts link to their host pages, its people to theirs (/p/<id>).

export async function generateMetadata({ params }: PageProps<"/event/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  const e = await event(slug);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!e) return { title: "Event", alternates: { canonical: `/event/${slug}` }, robots: { index: false } };
  // The facts first, so a search result answers "when, where, how much" before the about (8 Dec 2026): "Comedy night,
  // Pune · Sat 13 Dec", then "Sat 13 Dec, 9 pm · The Venue, Pune · From ₹299. About…".
  const title = `${e.title}, ${e.place?.city ?? "Online"} · ${day(e.startsAt)}`;
  const prices = e.tiers.map((t) => t.pricePaise);
  const lo = Math.min(...prices);
  const price = !prices.length ? null : prices.every((p) => p === 0) ? "Free" : lo === 0 ? priceRange(e.tiers) : `From ${formatPrice(lo)}`;
  const facts = [when(e.startsAt), e.place ? `${e.place.venue}, ${e.place.city}` : "Online", price].filter(Boolean).join(" · ");
  const description = `${facts}. ${e.about ?? ""}`.replace(/\s+/g, " ").trim().slice(0, 160);
  const url = `/event/${e.slug}`;
  const image = e.wide ?? e.poster;
  const images = image ? [{ url: image, alt: e.title }] : OPEN_GRAPH.images;
  return {
    title,
    description,
    alternates: { canonical: url },
    // Link-only events stay out of search, and so do cancelled ones.
    ...((e.visibility === "link" || e.status === "cancelled") && { robots: { index: false } }),
    openGraph: { ...OPEN_GRAPH, url, title: `${title} · Orbit`, description, images },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${title} · Orbit`, description, images },
  };
}

export default function EventScreen({ params }: PageProps<"/event/[slug]">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <EventPage params={params} />
    </Suspense>
  );
}

async function EventPage({ params }: { params: PageProps<"/event/[slug]">["params"] }) {
  const e = await event((await params).slug);
  if (!e) return <p className={s.note}>This event can’t load right now. Try again in a minute.</p>;
  const status = eventStatus(statusEvent(e), now());
  const more = await weekend(e);
  return (
    <>
      {e.visibility === "public" && <JsonLd e={e} open={bookAction(status, false).can} />}
      <article className={s.ev}>
        <Art e={e} alt={e.title} className={s.ph} />
        <Panel e={e} status={status} />
        <Body e={e} status={status} />
      </article>
      {more.length > 0 && (
        <section className={s.more}>
          <h2>More this weekend</h2>
          <div className={s.wk}>
            {more.map((c) => (
              <PosterCard key={c.id} e={c} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Panel({ e, status }: { e: PublicEvent; status: Status }) {
  const paid = e.tiers.some((t) => t.pricePaise > 0);
  // Book while it's open (no waitlist on the web yet): beside Save and Share, and along the bottom on a phone.
  const book = bookAction(status, !paid);
  const canBook = book.can && status.kind !== "waitlist" && e.tiers.length > 0;
  return (
    <aside className={s.panel}>
      <div className={s.head}>
        <h1>{e.title}</h1>
        <span className={s.by}>
          by <HostName e={e} />
          {e.host.verified && <Verified />}
        </span>
        <span className={s.status}>
          <span aria-hidden="true" className={`${s.dot} ${s[status.tone]}`} />
          {status.label}
        </span>
      </div>
      <div className={s.facts}>
        <Fact value={when(e.startsAt)} label={oneDay(e.startsAt, e.endsAt) ? `runs ${runtime(e.startsAt, e.endsAt)}` : `until ${when(e.endsAt)}`} />
        <Fact value={e.place?.venue ?? "Online"} label={e.place ? e.place.address : undefined} />
        <Fact value={priceRange(e.tiers)} label={paid ? "Booking fee shown at checkout" : undefined} />
      </div>
      <div className={s.actions}>
        {canBook && (
          <Link href={`/event/${e.slug}/book`} prefetch={false} className={`button ${s.book}`}>
            {book.label}
          </Link>
        )}
        <Save eventId={e.id} className={`button ${s.round}`} errorClassName={s.line} />
        <Share title={e.title} path={`/event/${e.slug}`} className={`button ${s.round}`} noteClassName={s.line} />
      </div>
      {canBook && (
        <div className={s.buy} role="region" aria-label="Book">
          <span className={s.fact}>
            <span className={s.buyPrice}>{!paid ? "Free" : `${new Set(e.tiers.map((t) => t.pricePaise)).size > 1 ? "Starting from " : ""}${formatPrice(e.pricePaise ?? 0)}`}</span>
            <span className={s.buyWhen}>{`${day(e.startsAt)} · ${time(e.startsAt)}`}</span>
          </span>
          <Link href={`/event/${e.slug}/book`} prefetch={false} className={`button ${s.buyGo}`}>
            {paid ? "Book" : book.label}
          </Link>
        </div>
      )}
    </aside>
  );
}

// The host's page opens only for a public host, and a private host's events read as link-only (the API's
// effectiveVisibility), as link-only events do: those name the host without a link, never one to a 404.
function HostName({ e }: { e: PublicEvent }) {
  return e.visibility === "public" ? <Link href={`/h/${e.host.slug}`}>{e.host.name}</Link> : e.host.name;
}

function Body({ e, status }: { e: PublicEvent; status: Status }) {
  const open = bookAction(status, false).can; // seats left say something only while you can book
  const about = e.about?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const age = e.minAge && e.category !== "comedy" ? `${e.minAge}+` : null;
  const kind = categories.find((c) => c.slug === e.category)?.label;
  return (
    <div className={s.body}>
      {about.length > 0 && (
        <Section title="About">
          {about.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </Section>
      )}
      <Kind e={e} ended={status.kind === "ended"} />
      {(e.people.length > 0 || e.acts.length > 0) && (
        <Section title="With">
          <ul role="list" className={s.with}>
            {e.people.map((p) => (
              <Person key={p.id} name={p.name} line={p.role} href={`/p/${p.id}`} />
            ))}
            {e.acts.map((h) => (
              <Person key={h.id} name={h.name} href={`/h/${h.slug}`} />
            ))}
          </ul>
        </Section>
      )}
      {e.tiers.length > 0 && (
        <Section title="Tickets">
          <ul role="list" className={s.tiers}>
            {e.tiers.map((t) => {
              const left = !open || t.left === null ? null : t.left <= 0 ? "Sold out" : t.left <= 10 ? `${t.left} left` : null;
              const line = [t.note, left].filter(Boolean).join(" · ");
              return (
                <li key={t.id}>
                  <span className={s.fact}>
                    <span className={s.value}>{t.name}</span>
                    {line && <span className={s.label}>{line}</span>}
                  </span>
                  <span className={s.price}>{formatPrice(t.pricePaise)}</span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {e.place && (
        <Section title="Where">
          <Fact value={e.place.venue} label={e.place.address} />
          <div>
            <a
              className={`button ${s.go}`}
              href={directions(e.place)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Get directions
              <Icon name="external" size={16} />
            </a>
          </div>
        </Section>
      )}
      {e.agenda.length > 0 && (
        <Section title="Agenda">
          <ul role="list" className={s.list}>
            {e.agenda.map((a, i) => (
              <li key={i} className={s.fact}>
                <span className={s.value}>{oneDay(e.startsAt, e.endsAt) ? time(a.at) : `${day(a.at).split(" ")[0]} ${time(a.at)}`}</span>
                <span className={s.label}>{a.item}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {(e.faq.length > 0 || age) && (
        <Section title="Good to know">
          {age && <Fact value={`${age} only`} label="Bring a photo ID" />}
          {e.faq.map((f, i) => (
            <div key={i} className={s.qa}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </div>
          ))}
        </Section>
      )}
      {e.terms.length > 0 && (
        <Section title="Terms & Conditions">
          <ul className={s.terms}>
            {e.terms.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Hosted by">
        <div className={s.host}>
          {e.host.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={e.host.logo} alt="" width={64} height={64} className={s.logo} />
          ) : (
            <span aria-hidden="true" className={s.logo}>
              {initials(e.host.name)}
            </span>
          )}
          <span className={s.fact}>
            <span className={s.hostName}>
              <HostName e={e} />
              {e.host.verified && <Verified />}
            </span>
            {(kind || e.host.city) && <span className={s.label}>{[kind, e.host.city].filter(Boolean).join(" · ")}</span>}
          </span>
        </div>
      </Section>
    </div>
  );
}

// Its category's own section (app/src/kindSections.tsx, a real event's branches): the show, the jam, how a hackathon
// works, the room, the fest.
function Kind({ e, ended }: { e: PublicEvent; ended: boolean }) {
  const d = e.details;
  const runs = runtime(e.startsAt, e.endsAt);
  switch (e.category) {
    case "comedy":
      return (
        <Section title="The show">
          <Facts>
            <Fact value={runs} label="Runtime" />
            {d.language && <Fact value={d.language} label="Language" />}
            {e.minAge && <Fact value={`${e.minAge}+`} label="Age" />}
            {d.seating && <Fact value={d.seating} label="Seating" />}
          </Facts>
        </Section>
      );
    case "jams":
      return (
        <Section title="The jam">
          <Facts>
            {d.style && <Fact value={d.style} label="Playing" />}
            {d.bring && <Fact value={d.bring} label="Bring" />}
            {d.onSite && <Fact value={d.onSite} label="There already" />}
            <Fact value={runs} label="Runs" />
          </Facts>
        </Section>
      );
    case "hackathons": {
      const team = (d.teamMin ?? d.teamMax) !== undefined ? ([d.teamMin ?? 1, d.teamMax ?? 10] as const) : null;
      const size = team && (team[0] === team[1] ? `${team[0]} people` : `${team[0]} to ${team[1]} people`);
      const count = e.teams === null ? null : ended ? `${e.teams} teams took part` : `${e.teams} teams in so far`;
      return (
        <>
          {(size || count || !!d.rounds?.length) && (
            <Section title="How it works">
              <Facts>
                {(size || count) && <Fact value={size ?? count!} label={size && count ? `Teams · ${count}` : "Teams"} />}
                {d.rounds?.map((r, i) => (
                  <Fact key={i} value={r.name} label={`Round ${i + 1} · ${r.when}`} />
                ))}
              </Facts>
            </Section>
          )}
          {!!d.tracks?.length && (
            <Section title="Tracks">
              <ul role="list" className={s.list}>
                {d.tracks.map((t, i) => (
                  <li key={i} className={s.fact}>
                    <span className={s.value}>{t.name}</span>
                    <span className={s.label}>{t.brief}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {!!d.prizes?.length && (
            <Section title="Prizes">
              <Facts>
                {d.prizes.map((p, i) => (
                  <Fact key={i} value={p.prize} label={p.place} />
                ))}
              </Facts>
            </Section>
          )}
          {!!d.criteria?.length && (
            <Section title="Judged on">
              <Facts>
                {d.criteria.map((c, i) => (
                  <Fact key={i} value={c.name} label={`${c.weight}%`} />
                ))}
              </Facts>
            </Section>
          )}
        </>
      );
    }
    case "meetups":
      return e.inRoom ? (
        <Section title="Meet people here">
          <Fact value="See who’s here once you’re checked in" label="Join the room once you’re in and swap ways to reach each other. It stays open for a week after." />
        </Section>
      ) : null;
    case "fests":
      return (
        <>
          <Section title="The fest">
            <Facts>
              {d.festType && <Fact value={d.festType} label="Kind of fest" />}
              <Fact value={festDays(e.startsAt, e.endsAt)} label="When" />
            </Facts>
            {!!d.highlights?.length && (
              <div className={s.fact}>
                <ul role="list" className={s.plain}>
                  {d.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
                <span className={s.label}>What’s on</span>
              </div>
            )}
          </Section>
          {e.festItems.length > 0 && (
            <Section title="Inside the fest">
              <ul role="list" className={s.list}>
                {e.festItems.map((it) => (
                  <li key={it.id} className={s.fact}>
                    <span className={s.value}>{it.title}</span>
                    <span className={s.label}>{[it.when, it.kind, it.where].join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      );
    default:
      return null;
  }
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className={s.section}>
    <h2>{title}</h2>
    {children}
  </section>
);

const Facts = ({ children }: { children: React.ReactNode }) => <div className={s.f4}>{children}</div>;

// A value over its label, as the artboard's facts.
const Fact = ({ value, label }: { value: string; label?: string }) => (
  <div className={s.fact}>
    <span className={s.value}>{value}</span>
    {label && <span className={s.label}>{label}</span>}
  </div>
);

// A person links to their page, an act to its host page.
const Person = ({ name, line, href }: { name: string; line?: string; href?: string }) => (
  <li className={s.person}>
    <span aria-hidden="true" className={s.disc}>
      {initials(name)}
    </span>
    <span className={s.fact}>
      <span className={s.personName}>{href ? <Link href={href}>{name}</Link> : name}</span>
      {line && <span className={s.label}>{line}</span>}
    </span>
  </li>
);

// schema.org Event for search (PM P6.8), public events only. Every "<" escaped so the event's own text can't end the
// script.
function JsonLd({ e, open }: { e: PublicEvent; open: boolean }) {
  const url = `${SITE}/event/${e.slug}`;
  const place = e.place && {
    "@type": "Place",
    name: e.place.venue,
    address: { "@type": "PostalAddress", streetAddress: e.place.address, addressLocality: e.place.area, addressRegion: e.place.city, addressCountry: "IN" },
  };
  const online = e.online && { "@type": "VirtualLocation", url };
  const image = [e.wide, e.poster].filter(Boolean);
  const performer = [
    ...e.acts.map((a) => ({ "@type": "PerformingGroup", name: a.name, url: `${SITE}/h/${a.slug}` })),
    ...e.people.map((p) => ({ "@type": "Person", name: p.name, url: `${SITE}/p/${p.id}` })),
  ];
  const ld = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    url,
    startDate: e.startsAt,
    endDate: e.endsAt,
    eventStatus: `https://schema.org/${e.status === "cancelled" ? "EventCancelled" : "EventScheduled"}`,
    eventAttendanceMode: `https://schema.org/${place && online ? "Mixed" : online ? "Online" : "Offline"}EventAttendanceMode`,
    location: place && online ? [place, online] : (place ?? online ?? undefined),
    ...(image.length && { image }),
    ...(e.about && { description: e.about.slice(0, 5000) }),
    // JsonLd is drawn for public events only, whose host is public too, so its page opens.
    organizer: { "@type": "Organization", name: e.host.name, url: `${SITE}/h/${e.host.slug}`, ...(e.host.logo && { logo: e.host.logo }) },
    ...(performer.length && { performer }),
    ...(e.tiers.length && e.tiers.every((t) => t.pricePaise === 0) && { isAccessibleForFree: true }),
    ...(e.minAge && { typicalAgeRange: `${e.minAge}-` }),
    offers: e.tiers.map((t) => ({
      "@type": "Offer",
      name: t.name,
      price: t.pricePaise / 100,
      priceCurrency: "INR",
      ...(t.salesStartAt && { validFrom: t.salesStartAt }),
      // In stock only while booking is open; otherwise (not yet, closed, cancelled or over) nothing, unless it sold out.
      ...(t.left !== null && t.left <= 0 ? { availability: "https://schema.org/SoldOut" } : open && { availability: "https://schema.org/InStock" }),
      url,
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}
