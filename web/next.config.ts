import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Two pages from before launch that people may still have a link to open Home (gone 4 Dec 2026). Temporary (307), so
  // search engines keep / as the page. Any other address with no page is not found (app/global-not-found.tsx; owner, 2 Jan 2027:
  // until then every one opened Home).
  async redirects() {
    return ["/coming-soon", "/waitlist"].map((source) => ({ source, destination: "/", permanent: false }));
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
          // Nor does any other site show it inside its own page, as with sign-in's
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      // A claim link's the same, but same-origin: no-referrer can blank the Origin its button's Server Action is checked by.
      // The access log masks it in both (deploy/Caddyfile).
      {
        source: "/claim/:link",
        headers: [
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // One tap on it takes the ticket, and tells its holder who did
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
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
  experimental: {
    // A job application's PDF résumé passes through a Server Action: up to 5 MB, plus the form around it (the API caps
    // the file).
    serverActions: { bodySizeLimit: "6mb" },
    globalNotFound: true, // app/global-not-found.tsx
  },
};

export default nextConfig;
