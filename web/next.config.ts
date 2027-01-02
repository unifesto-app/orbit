import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Until launch the site is a few pages: the homepage, terms, privacy, careers, and sign-in with the account page
  // (owner, 18 Nov 2026: "remove /coming-soon", "add terms & privacy pages"; 22 Nov: "careers page at
  // heyorbit.in/careers"; 6 Dec: "add login/signup to heyorbit.in website"; 7 Dec: /delete-account, the stores' link,
  // the redesign's /for-hosts, /explore, and
  // its event pages, /event/<slug>, host pages, /h/<slug>, with a venue's slot being booked, /h/<slug>/book/<claim>, and people's pages, /p/<id>, public on deploy; the new Home at /, and /app, the link in
  // its QR, app/app/route.ts); booking an event on the web, /event/<slug>/book, and a ticket's own link, /t/<link>, and a claim link, /claim/<link>, and what a walk-in pays on, /door/<link>; each at its one
  // address (owner, 2 Jan 2027: no second one while a page is rebuilt). Any other address, old links like
  // /coming-soon and /waitlist (gone 4 Dec 2026) too, opens /. Temporary (307), so search engines keep / as the page.
  // Left out: those pages, Next's own files, what search, link previews and emails read (robots, sitemap, llms.txt,
  // icons, social and email images, events' share images under /share/), the App Review demo's posters under /demo/ (api/src/auth/review-events.ts), /v, where the page sends its visits (app/v/route.ts), and /app. Also /.well-known/:
  // tools read files there as JSON or text, so one the site doesn't have answers 404, not Home's HTML (PageSpeed, 9 Dec
  // 2026: "ARD manifest is invalid"). Regex: dots escaped.
  async redirects() {
    const keep = ["terms$", "privacy$", "careers$", "careers/", "login$", "account$", "delete-account$", "for-hosts$", "explore$", "event/", "h/", "p/", "t/", "claim/", "door/", "\\.well-known/", "_next/", "__nextjs", "robots\\.txt", "sitemap\\.xml", "llms\\.txt", "icon\\.svg", "apple-icon", "favicon\\.ico", "opengraph-image", "twitter-image", "email/", "demo/", "share/", "v$", "app$"];
    return [
      { source: `/:path((?!${keep.join("|")}).+)`, destination: "/", permanent: false },
    ];
  },
  // A ticket's link is the ticket: its page goes nowhere else (no Referer) and is never indexed, from the first byte (the
  // page's own metadata says so too, but streamed late).
  async headers() {
    return [
      {
        source: "/t/:link",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      // A claim link's the same, but same-origin: no-referrer can blank the Origin its button's Server Action is checked by.
      // The access log masks it in both (deploy/Caddyfile).
      {
        source: "/claim/:link",
        headers: [
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      // Sign-in's ?next= may hold a claim's or a door's link, and its page has Cloudflare's check and a host's photo on it:
      // other sites get heyorbit.in and never the address. Never indexed; the log masks it too.
      {
        source: "/login",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // No other site may show it inside its own page, where what's around it could lie about what it's for
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      // The Door's QR (EVENT15), whose link takes one order: never indexed, and masked in the log too. Other sites get
      // heyorbit.in and never the link: a claim's same-origin would tell Razorpay nothing, and it only takes payments from
      // the website it knows (WEB53).
      {
        source: "/door/:link",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      // Someone's own hold or booking (WEB52): signed in only. Other sites get heyorbit.in and never the address, as they do
      // from event Book: Razorpay only takes payments from the website it knows (WEB53).
      {
        source: "/h/:slug/book/:claim",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      // Booking an event, which is paid for here: Razorpay gets heyorbit.in and never the address, as from a held slot,
      // and no other site may show the page inside its own, as sign-in's.
      {
        source: "/event/:slug/book",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  // A job application's PDF résumé passes through a Server Action: up to 5 MB, plus the form around it (the API caps
  // the file).
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
