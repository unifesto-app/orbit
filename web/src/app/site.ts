// What the site says about itself, in one place: its address, its search description and who runs it.

export const SITE = "https://heyorbit.in";

// The search and link-preview descriptions (owner, 18 Nov 2026: "make it seo friendly"): what Orbit has, so search and
// AI answers can say what it is. They name no place (owner, 21 Nov 2026: was "coming to Hyderabad").
export const DESCRIPTION =
  "There’s more to life beyond the usual. Fests in one click, turf, courts and gaming by the hour, hackathons, meetups, and the comedians and bands you love, on Orbit.";

// Who Orbit is for, so the right people see themselves and the rest pass (owner, 19 Nov 2026), on the homepage.
export const FIT = [
  "You’ve said “there’s nothing to do this weekend” and didn’t quite believe it.",
  "You usually hear about the good stuff a day late.",
  "You’d try a jam, a comedy night or a hackathon with people you haven’t met yet.",
  "You’d rather book the turf than plan it over twenty messages.",
  "You want what’s on near you in one place, not spread across ten WhatsApp groups.",
];

// One address with Orbit's emails (their reply-to).
export { CONTACT } from "@orbit/contract";
export const LEGAL_UPDATED = "4 December 2026";
// Both changed on 4 Dec 2026 (the waitlist removed); privacy again on 6 Dec 2026 (accounts, with sign-in on the site).
export const PRIVACY_UPDATED = "6 December 2026";

// Orbit's accounts, for the footers and the structured data (owner, 18 Nov 2026: "add X account to web"); the X handle
// also marks link previews on X as Orbit's.
export const SOCIAL = [
  ["Instagram", "https://www.instagram.com/heyorbit.in"],
  ["X", "https://x.com/HeyOrbitIn"],
] as const;
export const X_HANDLE = "@HeyOrbitIn";

// The new footer's page links (heyorbit.in redesign, 7 Dec 2026). Explore joins the front of this list in its own PR,
// once that page exists.
export const FOOTER_LINKS = [
  ["For hosts", "/for-hosts"],
  ["Careers", "/careers"],
  ["Terms", "/terms"],
  ["Privacy", "/privacy"],
  ["Delete account", "/delete-account"],
] as const;

// Every footer's last line. The redesign's "© 2027 Unusual Studios Private Limited" waits on the company name's approval.
export const COPYRIGHT = "© 2027 Orbit";

// Where to get the Orbit app (owner, 29 Nov 2026: store badges, ready for launch). Both apps are in review, India only;
// flip STORES_LIVE to true once both are released, and the homepage end and every footer show these links.
export const STORES_LIVE = false;
export const STORES = [
  ["App Store", "Download on the App Store", "https://apps.apple.com/in/app/id6834901997"],
  ["Google Play", "Get it on Google Play", "https://play.google.com/store/apps/details?id=in.heyorbit.app"],
] as const;

// Link previews for every page: a page that sets its own openGraph replaces the root's whole object, so each spreads
// this (the image is app/opengraph-image.png).
export const OPEN_GRAPH = {
  type: "website" as const,
  siteName: "Orbit",
  locale: "en_IN",
  images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: "Orbit: There’s more to life beyond the usual." }],
};
