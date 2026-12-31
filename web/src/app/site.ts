// What the site says about itself, in one place: its address, its search description and who runs it.

export const SITE = "https://heyorbit.in";

// The search and link-preview descriptions (owner, 18 Nov 2026: "make it seo friendly"): what Orbit has, so search and
// AI answers can say what it is. They name no place (owner, 21 Nov 2026: was "coming to Hyderabad").
export const DESCRIPTION =
  "There’s more to life beyond the usual. Fests in one click, turf, courts and gaming by the hour, hackathons, meetups, and the comedians and bands you love, on Orbit.";

// One address with Orbit's emails (their reply-to).
export { CONTACT } from "@orbit/contract";
export const LEGAL_UPDATED = "10 December 2026";
// Both changed on 4 Dec 2026 (the waitlist removed); privacy again on 6 Dec 2026 (accounts, with sign-in on the site) 24 Dec 2026 (the site asks for location) 25 Dec 2026 (waitlists of sold-out events) and 28 Dec 2026 (Loved it is kept, and its totals shown; claim links), 30 Dec 2026 (Crew no longer an app of its own) and 1 Jan 2027 (what deleting an account does to tickets, and everything that goes); terms again on 10 Dec 2026 (the apps, and no tolerance for abuse, for Apple 1.2).
export const PRIVACY_UPDATED = "1 January 2027";

// Orbit's accounts, for the footers and the structured data (owner, 18 Nov 2026: "add X account to web"); the X handle
// also marks link previews on X as Orbit's.
export const SOCIAL = [
  ["Instagram", "https://www.instagram.com/heyorbit.in"],
  ["X", "https://x.com/HeyOrbitIn"],
] as const;
export const X_HANDLE = "@HeyOrbitIn";

// The new footer's page links (heyorbit.in redesign, 7 Dec 2026), Explore first.
export const FOOTER_LINKS = [
  ["Explore", "/explore"],
  ["For hosts", "/for-hosts"],
  ["Careers", "/careers"],
  ["Terms", "/terms"],
  ["Privacy", "/privacy"],
  ["Delete account", "/delete-account"],
] as const;

// Every footer's last line (owner, 10 Dec 2026).
export const COPYRIGHT = "© 2027 Unusual Studios Private Limited";

// Where to get the Orbit app (owner, 29 Nov 2026: store badges, ready for launch). Both apps are in review, India only;
// flip STORES_LIVE to true once both are released, and every footer shows their badges. Home's app section shows
// them already (owner, 7 Dec 2026).
export const STORES_LIVE = false;
export const STORES = [
  ["App Store", "Download on the App Store", "https://apps.apple.com/in/app/id6834901997"],
  ["Google Play", "Get it on Google Play", "https://play.google.com/store/apps/details?id=in.heyorbit.app"],
] as const;

// The host apps' store links, for their columns on For hosts (plan F48 W20). Like Orbit's, they show before the apps
// are live.
export const HOST_STORES = {
  "Event Partner": [
    ["App Store", "Download Event Partner on the App Store", "https://apps.apple.com/in/app/id6840257197"],
    ["Google Play", "Get Event Partner on Google Play", "https://play.google.com/store/apps/details?id=in.heyorbit.launch"],
  ],
  "Play Partner": [
    ["App Store", "Download Play Partner on the App Store", "https://apps.apple.com/in/app/id6840257296"],
    ["Google Play", "Get Play Partner on Google Play", "https://play.google.com/store/apps/details?id=in.heyorbit.station"],
  ],
} as const;

/** Where heyorbit.in/app (Home's QR) sends a phone (proxy.ts), or null for the page itself, app/(home)/app/page.tsx.
 * - iPhone, iPad, iPod: the App Store. With Orbit installed, iOS opens the app before this runs (the Universal Link in
 *   deploy/Caddyfile's apple-app-site-association), except from heyorbit.in's own pages or a typed address.
 * - Android: Chrome opens Orbit through its heyorbit:// scheme if it's installed, else goes to Google Play (an intent:
 *   link). An in-app browser (Android WebView, "; wv)") may not know intent: links, so it gets Google Play's page.
 * - Anything else, an iPad on iPadOS 13 and later too (it says it's a Mac), and search crawlers that say they're
 *   phones (Googlebot, bingbot), so they read the page: null. */
export function appLinkFor(userAgent: string | null): string | null {
  const ua = userAgent ?? "";
  if (/Googlebot|bingbot/i.test(ua)) return null;
  if (/iPhone|iPad|iPod/.test(ua)) return STORES[0][2];
  if (/; wv\)/.test(ua)) return STORES[1][2];
  if (/Android/.test(ua)) return `intent:///#Intent;scheme=heyorbit;package=in.heyorbit.app;S.browser_fallback_url=${encodeURIComponent(STORES[1][2])};end`;
  return null;
}

// Link previews for every page: a page that sets its own openGraph replaces the root's whole object, so each spreads
// this (the image is app/opengraph-image.png). WhatsApp and X keep a picture per address and Next serves the file at
// one fixed address, so ?v= changes with the picture: "set" is the or/bit brand set's (30 Dec 2026).
export const OPEN_GRAPH = {
  type: "website" as const,
  siteName: "Orbit",
  locale: "en_IN",
  images: [{ url: "/opengraph-image.png?v=set", width: 1200, height: 630, alt: "Orbit: There’s more to life beyond the usual." }],
};

// The page a path is, as the contract's PAGES names it for the visit log (visit.tsx): never a slug, an id or a ticket's
// link. "/door/[id]" (EVENT15) isn't in PAGES, so the API drops it: not counted. "/event/x/book" is booking, "/event/book" the event called book; "/h/x/book/<claim>" is
// booking a slot, "/h/book" the host called book.
const PATTERNS: Record<string, string> = { careers: "/careers/[slug]", event: "/event/[slug]", h: "/h/[slug]", p: "/p/[id]", t: "/t/[id]", claim: "/claim/[id]", door: "/door/[id]" };
export function pageOf(path: string): string {
  const parts = path.split("/"); // "/event/x/book" → ["", "event", "x", "book"]
  const page = parts.length > 2 ? PATTERNS[parts[1]!] : undefined;
  if (!page) return path;
  if (page === "/event/[slug]" && parts[3] === "book") return "/event/[slug]/book";
  return page === "/h/[slug]" && parts[3] === "book" && parts[4] ? "/h/[slug]/book" : page;
}

/** Where a visit came from, for the visit log: nothing when it's this site, as our own pages are no source (contract
 * sourceOf) and their address may be a ticket's or a door's link. */
export const cameFrom = (referrer: string, origin: string) => (referrer === origin || referrer.startsWith(`${origin}/`) ? undefined : referrer.slice(0, 1000) || undefined);
