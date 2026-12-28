import type { Metadata } from "next";
import { CONTACT, DESCRIPTION, SITE, SOCIAL, STORES, STORES_LIVE } from "../site";
import { Big } from "./big";
import { Floor } from "./floor";
import { homeData } from "./data";
import { Blank, Hero } from "./hero";
import { Hosting } from "./hosting";
import { Kinds } from "./kinds";
import s from "./light.module.css";
import { Loved } from "./loved";
import { Play } from "./play";
import { Ticket, Words } from "./ticket";
import { Week } from "./week";

// Orbit's Home at / (plan F48; built at /home-next, moved onto / on 10 Dec 2026). One slot per section, in page order.

// Home's own canonical, no longer the root layout's (every page inherited it, 8 Dec 2026).
export const metadata: Metadata = { alternates: { canonical: "/" } };

// Home's lists come in the first HTML on purpose (data.ts), not streamed in a Suspense, so a move to Home from another
// page waits on the server for the minute-cached read. Next's instant-navigation check would flag that; it's meant.
export const instant = false;

export default async function Home() {
  // A week with nothing on isn't in the Duo, and nor are the kinds: they keep their place on the page.
  const any = (await homeData()).week.some((d) => d.events.length);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(LD) }} />

      <Hero />

      <Blank backdrop />

      <Blank>
        <Words />
      </Blank>

      <div className={s.lit}>
        <div aria-hidden="true" className={s.light} />

        <Week />

        <Big />

        <Kinds page={any} />

        <Loved />

        <Play />

        <Ticket moved />

        <Hosting />

        <Floor />
      </div>
    </>
  );
}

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
      // LinkedIn here only, not in SOCIAL (that's the footer's); the stores once both apps are out. Orbit's own company
      // page since 10 Dec 2026 (the showcase page is gone).
      sameAs: [
        ...SOCIAL.map(([, url]) => url),
        "https://www.linkedin.com/company/orbit-in",
        ...(STORES_LIVE ? STORES.map(([, , url]) => url) : []),
      ],
    },
    { "@type": "WebSite", "@id": `${SITE}/#site`, name: "Orbit", url: SITE, inLanguage: "en-IN", publisher: { "@id": `${SITE}/#org` } },
  ],
};
