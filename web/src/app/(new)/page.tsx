import type { Metadata } from "next";
import { CONTACT, DESCRIPTION, SITE, SOCIAL, STORES, STORES_LIVE } from "../site";
import { AskCity } from "./_home/ask-city";
import { Banner } from "./_home/banner";
import { Big } from "./_home/big";
import { Hosting } from "./_home/hosting";
import { Loved } from "./_home/loved";
import { Play } from "./_home/play";
import { Saturday } from "./_home/saturday";
import { Ticket } from "./_home/ticket";
import { Tonight } from "./_home/tonight";

// Orbit's Home at / (docs/design/website/home-plan.md): one component a section, in page order.

// Home's own canonical, no longer the root layout's (every page inherited it, 8 Dec 2026).
export const metadata: Metadata = { alternates: { canonical: "/" } };

// Home's lists come in the first HTML on purpose (_home/data.ts), not streamed in a Suspense, so a move to Home from
// another page waits on the server for the minute-cached read. Next's instant-navigation check would flag that; it's meant.
export const instant = false;

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(LD) }} />

      <h1 className="sr-only">What’s on, on Orbit</h1>
      <AskCity />
      <Banner />
      <Tonight />
      <Play />
      <Saturday />
      <Big />
      <Loved />
      <Ticket />
      <Hosting />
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
