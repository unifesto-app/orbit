import type { PublicEvent } from "@orbit/contract";
import type { Metadata } from "next";
import { day, inLanguage, when } from "../../../format";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { eventShare, priceWords } from "../../../share/rules";
import { event } from "./event";

// The page's title, description, share picture and search data, apart from how it looks, so they stay as they are when
// the page changes.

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

// schema.org Event for search (PM P6.8), public events only. Every "<" escaped so the event's own text can't end the
// script.
export function JsonLd({ e, open }: { e: PublicEvent; open: boolean }) {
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
