import { HOST_KINDS, type PublicHost, type PublicSlots, type Week } from "@orbit/contract";
import { SITE } from "../../../site.ts";
import { stationLine } from "../../slots.ts";

// What search reads of a host's page (WEB55), pure so host.test.ts runs it on Node. `slots` is a venue's, when it's read.

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]; // as the week's: Sunday first
const clock = (min: number) => [Math.floor(min / 60) % 24, min % 60].map((n) => String(n).padStart(2, "0")).join(":");

/** A week as schema.org has it, closed days left out. A close past midnight is the next morning's time ("02:00", before it
 * opens). One at midnight, or 24 hours on, is a minute early, so it never reads as closed. */
export const hoursLd = (week: Week) =>
  week.flatMap((h, i) => {
    if (!h) return [];
    const [opens, closes] = h;
    const early = closes === 24 || closes - opens === 24 ? 1 : 0;
    return [{ "@type": "OpeningHoursSpecification", dayOfWeek: DAYS[i]!, opens: clock(opens * 60), closes: clock(closes * 60 - early) }];
  });

/** Who the host is (schema.org, 8 Dec 2026). Only a public host's page opens (host.ts), so every one drawn is public. Its
 * own website is its sameAs. A venue is a place, with its address, point and hours when the API sent them. */
export function hostLd(h: PublicHost, slots?: PublicSlots | null) {
  const venue = h.kind === "venue" ? slots?.venue : undefined;
  const hours = venue ? hoursLd(venue.week) : [];
  return {
    "@context": "https://schema.org",
    "@type": h.kind === "venue" ? "LocalBusiness" : "Organization",
    name: h.name,
    url: `${SITE}/h/${h.slug}`,
    ...(h.logo && { logo: h.logo }),
    ...(h.banner && { image: h.banner }),
    ...(h.about && { description: h.about.slice(0, 5000) }),
    ...((venue || h.city) && {
      address: { "@type": "PostalAddress", ...(venue && { streetAddress: venue.address }), ...(h.city && { addressLocality: h.city }), addressCountry: "IN" },
    }),
    ...(venue && { geo: { "@type": "GeoCoordinates", latitude: venue.lat, longitude: venue.lng } }),
    ...(hours.length > 0 && { openingHoursSpecification: hours }),
    ...(h.website && { sameAs: [h.website] }),
  };
}

/** The page's description: the host's about, else its kind and city. A venue's starts with what's there and where. */
export function hostDescription(h: PublicHost, slots?: PublicSlots | null): string {
  const about = h.about?.trim();
  const here = h.kind === "venue" && slots?.stations.length ? stationLine(slots.stations, slots.venue?.area ?? h.city) : "";
  const words = here ? [here, about].filter(Boolean).join(". ") : about || `${HOST_KINDS[h.kind]} · ${h.city}`;
  return words.replace(/\s+/g, " ").trim().slice(0, 160);
}
