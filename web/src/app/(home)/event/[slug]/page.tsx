import { bookAction, categories, eventStatus, formatPrice, isNews, type PublicEvent, type Status, statusEvent } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Art } from "../../../cards";
import { dateParts, day, directions, festDays, inLanguage, languageOf, oneDay, runtime, timeUp, when } from "../../../format";
import { Icon, Verified } from "../../../icons";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { eventShare, priceWords } from "../../../share/rules";
import { from21 } from "../../age";
import { Band } from "../../band";
import { BuyBar, Down, Fact, Mono, Part } from "../../detail";
import r from "../../reading.module.css";
import { Figures } from "../../figures";
import { Card } from "../../week";
import w from "../../week.module.css";
import { event, now, weekend } from "./event";
import s from "./event.module.css";
import { Save, Saves } from "./save";
import { Share } from "./share";
import { statusOf } from "./status";
import { teamLine } from "../../../(flow)/event/[slug]/book/tiers";
import { Join, Waited, Waits } from "./waitlist";

// An event's page (plan F51 W24; the Event boards, Take 1, 16 Dec 2026): Home's band with the title, host and status,
// the picture beside its facts (when, price, where) and Book, Save and Share, then what the event has to say, and more
// on this weekend. On a phone Save and Share sit by the status and Book is a bar along the bottom.
// Book opens /event/<slug>/book while booking is open. The host and its acts link to their host pages, its people to
// theirs (/p/<id>). A 21+ event says so with its facts, and has no Book or waitlist for someone under 21 (age.ts). Every amount and time is .num, never Resolution (numbers.test.ts).

export async function generateMetadata({ params }: PageProps<"/event/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  const e = await event(slug);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!e) return { title: "Event", alternates: { canonical: `/event/${slug}` }, robots: { index: false } };
  // The facts first, so a search result answers "when, where, how much" before the about (8 Dec 2026): "Comedy night,
  // Pune · Sat 13 Dec", then "Sat 13 Dec, 9 pm · The Venue, Pune · From ₹299. About…".
  const aged = e.minAge === 21 && "21+";
  const title = `${e.title}, ${e.place?.city ?? "Online"} · ${day(e.startsAt)}${aged ? ` · ${aged}` : ""}`;
  const facts = [when(e.startsAt), e.place ? `${e.place.venue}, ${e.place.city}` : "Online", priceWords(e.tiers), aged].filter(Boolean).join(" · ");
  const description = `${facts}. ${e.about ?? ""}`.replace(/\s+/g, " ").trim().slice(0, 160);
  const url = `/event/${e.slug}`;
  // Its share image (plan NB25 WZ3), but a cancelled event's is the site's: the card shows no status, so its date and
  // price would mislead.
  const share = eventShare(e);
  const images = e.status === "cancelled" ? OPEN_GRAPH.images : [{ url: SITE + share.path, width: 1200, height: 630, alt: share.alt }];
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
  const slug = (await params).slug;
  const e = await event(slug);
  // Couldn't read it (W25, EventDown): the message is the page's h1, and Try again opens the same address.
  if (!e) return <Down title="This event can’t load right now" lead="Try again in a minute." href={`/event/${slug}`} label="Try again" />;
  const { status, waitlist } = statusOf(e, now());
  // Cancelled or ended (W25): no Save, price or Book, and the sections about going there are left out.
  const over = status.kind === "cancelled" || status.kind === "ended";
  const more = await weekend(e);
  const paid = e.tiers.some((t) => t.pricePaise > 0);
  // Book while it's open, or Join waitlist once it's sold out (waitlist.tsx): beside Save and Share, and along the bottom
  // on a phone. How many one person can wait for, as the API has it: the largest limit (it sends
  // 1 on an 18+ or 21+ event, a team's size on a team ticket); from 1, or the smallest team where only teams book.
  const book = bookAction(status, !paid);
  const canBook = book.can && !waitlist && e.tiers.length > 0;
  const selling = e.tiers.filter((t) => !t.salesEndAt || Date.parse(t.salesEndAt) > now());
  const most = Math.max(1, ...selling.map((t) => t.perPersonLimit));
  const least = selling.length ? Math.min(...selling.map((t) => t.team?.min ?? 1)) : 1;
  const prices = e.tiers.map((t) => t.pricePaise);
  const [lo, hi] = prices.length ? [Math.min(...prices), Math.max(...prices)] : [0, 0];
  const rounds = (
    <>
      {!over && <Save className={`button ${s.round}`} errorClassName={s.line} />}
      <Share title={e.minAge === 21 ? `${e.title} (21+)` : e.title} path={`/event/${e.slug}`} className={`button ${s.round}`} noteClassName={s.line} />
    </>
  );
  return (
    <Saves eventId={e.id}>
    <Waits eventId={e.id} open={waitlist} least={least} most={most}>
      {e.visibility === "public" && <JsonLd e={e} open={bookAction(status, false).can} />}
      <Band title={e.title} className={s.band}>
        <p className={s.by}>
          by <HostName e={e} />
          {e.host.verified && <Verified size={20} />}
        </p>
        <div className={s.state}>
          <p className={`${s.status} ${s[status.tone]}`}>
            <Figures text={status.label} />
          </p>
          <div className={`${s.rounds} ${s.phone}`}>{rounds}</div>
        </div>
      </Band>

      <section aria-label="When, where and price" className={s.hero}>
        <Art e={e} alt={e.title} className={s.ph} />
        <div className={s.info}>
          <div className={s.facts}>
            <Fact
              big
              value={timeUp(e.startsAt)}
              label={
                over ? (
                  <span className="num">{day(e.startsAt)}</span>
                ) : (
                  <>
                    <span className="num">{day(e.startsAt)}</span>
                    {oneDay(e.startsAt, e.endsAt) ? (
                      <>
                        {" · runs "}
                        <span className="num">{runtime(e.startsAt, e.endsAt)}</span>
                      </>
                    ) : (
                      <>
                        {" · until "}
                        <span className="num">{`${day(e.endsAt)}, ${timeUp(e.endsAt)}`}</span>
                      </>
                    )}
                  </>
                )
              }
            />
            {!over && (
              <Fact
                big
                value={formatPrice(lo)}
                label={
                  paid ? (
                    hi > lo ? (
                      <>
                        {"to "}
                        <span className="num">{formatPrice(hi)}</span>
                        {" · booking fee shown at checkout"}
                      </>
                    ) : (
                      "Booking fee shown at checkout"
                    )
                  ) : undefined
                }
              />
            )}
            <div className={s.wide}>
              <Fact value={e.place?.venue ?? "Online"} label={e.place?.address} />
            </div>
            {/* A free event has nothing to refund (plan F51, small call 8) */}
            {status.kind === "cancelled" && paid && (
              <div className={s.wide}>
                <Fact value="Refunded" label="Every ticket, back to how it was paid" />
              </div>
            )}
            {/* Right over the buttons, so with those hidden it says why */}
            {e.minAge === 21 && (
              <div className={s.wide}>
                <Fact value={<Figures text="21+ only" />} label={!over && <span {...from21(e)}>Bring a photo ID</span>} />
              </div>
            )}
          </div>
          <div className={`${s.rounds} ${s.actions}`}>
            {canBook && (
              <Link href={`/event/${e.slug}/book`} prefetch={false} className={`button ${s.book}`} {...from21(e)}>
                {book.label}
              </Link>
            )}
            {waitlist && <Join {...from21(e)} />}
            {rounds}
          </div>
          {waitlist && (
            <div {...from21(e)}>
              <Waited free={!paid} />
            </div>
          )}
        </div>
      </section>

      <Body e={e} status={status} over={over} />

      {more.length > 0 && (
        <section aria-labelledby="more" className={s.more} {...from21(...more)}>
          <h2 id="more">More this weekend</h2>
          <div className={w.cards}>
            {more.map((c) => {
              const st = eventStatus(statusEvent(c), now());
              const { weekday, date } = dateParts(c.startsAt);
              return (
                <Card key={c.id} e={c} small when={`${weekday} ${date}`} place={c.place ? c.place.venue : "Online"}>
                  {isNews(st) && (
                    <span className={s.cardStatus}>
                      <Figures text={st.short} />
                    </span>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <div {...from21(e)}>
        {canBook && (
          <BuyBar price={formatPrice(lo)} when={<span className="num">{`${day(e.startsAt)} · ${timeUp(e.startsAt)}`}</span>} label={paid ? "Book" : book.label} href={`/event/${e.slug}/book`} />
        )}
        {waitlist && <BuyBar price={formatPrice(lo)} when={<span className="num">{`${day(e.startsAt)} · ${timeUp(e.startsAt)}`}</span>} act={<Join bar />} region="Waitlist" />}
      </div>
    </Waits>
    </Saves>
  );
}

// The host's page opens only for a public host, and a private host's events read as link-only (the API's
// effectiveVisibility), as link-only events do: those name the host without a link, never one to a 404.
function HostName({ e }: { e: PublicEvent }) {
  return e.visibility === "public" ? (
    <Link href={`/h/${e.host.slug}`} className={s.link}>
      {e.host.name}
    </Link>
  ) : (
    e.host.name
  );
}

function Body({ e, status, over }: { e: PublicEvent; status: Status; over: boolean }) {
  const open = bookAction(status, false).can; // seats left say something only while you can book
  const about = e.about?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const age = e.minAge === 18 && e.category !== "comedy" ? `${e.minAge}+` : null;
  const language = e.category !== "comedy" && languageOf(e); // comedy's card has its own, as its age
  const kind = categories.find((c) => c.slug === e.category)?.label;
  return (
    <div className={s.body}>
      {about.length > 0 && (
        <Part title="About">
          {about.map((p, i) => (
            <p key={i} className={s.text}>
              {p}
            </p>
          ))}
        </Part>
      )}
      <Kind e={e} ended={status.kind === "ended"} />
      {(e.people.length > 0 || e.acts.length > 0) && (
        <Part title="With">
          <ul role="list" className={s.with}>
            {e.people.map((p) => (
              <Person key={p.id} name={p.name} line={p.role} href={`/p/${p.id}`} />
            ))}
            {e.acts.map((h) => (
              <Person key={h.id} name={h.name} href={`/h/${h.slug}`} />
            ))}
          </ul>
        </Part>
      )}
      {!over && e.tiers.length > 0 && (
        <Part title="Tickets">
          <ul role="list" className={s.tiers}>
            {e.tiers.map((t) => {
              const gone = t.left !== null && t.left <= 0 && (open || status.kind === "soldOut");
              const left = gone ? "Sold out" : open && t.left !== null && t.left <= 10 ? `${t.left} left` : null;
              const words = [t.team && teamLine(t.team), t.note].filter(Boolean).join(" · "); // a hackathon team's size (APP23)
              const line = [words, left].filter(Boolean).join(" · ");
              return (
                <li key={t.id}>
                  <span className={s.tier}>
                    <span className={s.name}>{t.name}</span>
                    {line && (
                      <span className={s.muted}>
                        {t.team ? <Figures text={words} /> : words}
                        {words && left ? " · " : ""}
                        {left && <Figures text={left} />}
                      </span>
                    )}
                  </span>
                  <span className={gone ? `num ${s.price} ${s.muted}` : `num ${s.price}`}>
                    {formatPrice(t.pricePaise)}
                    {t.team && t.pricePaise > 0 && <span className={s.per}> a person</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </Part>
      )}
      {!over && e.place && (
        <Part title="Where">
          <Fact value={e.place.venue} label={e.place.address} />
          <a className={`button ${s.go}`} href={directions(e.place)} target="_blank" rel="noopener noreferrer">
            Get directions
            <Icon name="external" size={16} />
          </a>
        </Part>
      )}
      {e.agenda.length > 0 && (
        <Part title="Agenda">
          <ul role="list" className={s.list}>
            {e.agenda.map((a, i) => (
              <li key={i}>
                <Fact value={<span className="num">{oneDay(e.startsAt, e.endsAt) ? timeUp(a.at) : `${day(a.at).split(" ")[0]} ${timeUp(a.at)}`}</span>} label={a.item} />
              </li>
            ))}
          </ul>
        </Part>
      )}
      {!over && (e.faq.length > 0 || age || language) && (
        <Part title="Good to know">
          <div className={s.know}>
            {language && <Fact value={language} label="Language" />}
            {age && <Fact value={<Figures text={`${age} only`} />} label="Bring a photo ID" />}
            {e.faq.map((f, i) => (
              <div key={i}>
                <h3>{f.q}</h3>
                <p className={s.muted}>{f.a}</p>
              </div>
            ))}
          </div>
        </Part>
      )}
      {!over && e.terms.length > 0 && (
        <Part title="Terms & Conditions">
          <div className={r.read}>
            <ul>
              {e.terms.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        </Part>
      )}
      <Part title="Hosted by">
        <div className={s.host}>
          {e.host.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={e.host.logo} alt="" width={72} height={72} className={s.logo} />
          ) : (
            <Mono name={e.host.name} className={s.logo} />
          )}
          <span className={s.tier}>
            <span className={s.hostName}>
              <HostName e={e} />
              {e.host.verified && <Verified size={20} />}
            </span>
            {(kind || e.host.city) && <span className={s.muted}>{[kind, e.host.city].filter(Boolean).join(" · ")}</span>}
          </span>
        </div>
      </Part>
    </div>
  );
}

// Its category's own section (app/src/kindSections.tsx, a real event's branches): the show, the jam, how a hackathon
// works, the room, the fest.
function Kind({ e, ended }: { e: PublicEvent; ended: boolean }) {
  const d = e.details;
  const runs = runtime(e.startsAt, e.endsAt);
  const language = languageOf(e);
  switch (e.category) {
    case "comedy":
      return (
        <Part title="The show">
          <Facts>
            <Fact value={<span className="num">{runs}</span>} label="Runtime" />
            {language && <Fact value={language} label="Language" />}
            {e.minAge === 18 && <Fact value={<span className="num">18+</span>} label="Age" />}
            {d.seating && <Fact value={d.seating} label="Seating" />}
          </Facts>
        </Part>
      );
    case "jams":
      return (
        <Part title="The jam">
          <Facts>
            {d.style && <Fact value={d.style} label="Playing" />}
            {d.bring && <Fact value={d.bring} label="Bring" />}
            {d.onSite && <Fact value={d.onSite} label="There already" />}
            <Fact value={<span className="num">{runs}</span>} label="Runs" />
          </Facts>
        </Part>
      );
    case "hackathons": {
      const team = (d.teamMin ?? d.teamMax) !== undefined ? ([d.teamMin ?? 1, d.teamMax ?? 10] as const) : null;
      const size = team && (team[0] === team[1] ? `${team[0]} people` : `${team[0]} to ${team[1]} people`);
      const count = e.teams === null ? null : ended ? `${e.teams} teams took part` : `${e.teams} teams in so far`;
      return (
        <>
          {(size || count || !!d.rounds?.length) && (
            <Part title="How it works">
              <Facts>
                {(size || count) && (
                  <Fact value={<Figures text={size ?? count!} />} label={size && count ? <Figures text={`Teams · ${count}`} /> : "Teams"} />
                )}
                {d.rounds?.map((x, i) => (
                  <Fact
                    key={i}
                    value={x.name}
                    label={
                      <>
                        Round <span className="num">{i + 1}</span> · <Figures text={x.when} />
                      </>
                    }
                  />
                ))}
              </Facts>
            </Part>
          )}
          {!!d.tracks?.length && (
            <Part title="Tracks">
              <ul role="list" className={s.list}>
                {d.tracks.map((t, i) => (
                  <li key={i}>
                    <Fact value={t.name} label={t.brief} />
                  </li>
                ))}
              </ul>
            </Part>
          )}
          {!!d.prizes?.length && (
            <Part title="Prizes">
              <Facts>
                {d.prizes.map((p, i) => (
                  <Fact key={i} value={p.prize} label={p.place} />
                ))}
              </Facts>
            </Part>
          )}
          {!!d.criteria?.length && (
            <Part title="Judged on">
              <Facts>
                {d.criteria.map((c, i) => (
                  <Fact key={i} value={c.name} label={<span className="num">{`${c.weight}%`}</span>} />
                ))}
              </Facts>
            </Part>
          )}
        </>
      );
    }
    case "meetups":
      return e.inRoom ? (
        <Part title="Meet people here">
          <Fact value="See who’s here once you’re checked in" label="Join the room once you’re in and swap ways to reach each other. It stays open for a week after." />
        </Part>
      ) : null;
    case "fests":
      return (
        <>
          <Part title="The fest">
            <Facts>
              {d.festType && <Fact value={d.festType} label="Kind of fest" />}
              <Fact value={<Figures text={festDays(e.startsAt, e.endsAt)} />} label="When" />
            </Facts>
            {!!d.highlights?.length && (
              <div className={s.highlights}>
                <ul role="list">
                  {d.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
                <span className={s.muted}>What’s on</span>
              </div>
            )}
          </Part>
          {e.festItems.length > 0 && (
            <Part title="Inside the fest">
              <ul role="list" className={s.list}>
                {e.festItems.map((it) => (
                  <li key={it.id}>
                    <Fact
                      value={it.title}
                      label={
                        <>
                          <Figures text={it.when} />
                          {` · ${it.kind} · ${it.where}`}
                        </>
                      }
                    />
                  </li>
                ))}
              </ul>
            </Part>
          )}
        </>
      );
    default:
      return null;
  }
}

const Facts = ({ children }: { children: React.ReactNode }) => <div className={s.f4}>{children}</div>;

// A person links to their page, an act to its host page.
const Person = ({ name, line, href }: { name: string; line?: string; href?: string }) => (
  <li className={s.person}>
    <Mono name={name} round size={48} />
    <span className={s.tier}>
      <span className={s.name}>{href ? <Link href={href}>{name}</Link> : name}</span>
      {line && <span className={s.muted}>{line}</span>}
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
    inLanguage: inLanguage(e.languages),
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
