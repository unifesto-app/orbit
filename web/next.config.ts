import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Until launch the site is a few pages: the homepage, the waitlist (at / until the owner moved it to /waitlist, 22
  // Nov 2026: "lets move the waitlist from homepage"), terms and privacy (owner, 18 Nov 2026: "remove
  // /coming-soon", "add terms & privacy pages"). Any other address, old
  // links like /coming-soon too, opens /. Temporary (307), so search engines keep / as the page. Left out: those pages,
  // Next's own files, what search, link previews and the welcome email read (robots, sitemap, llms.txt, icons, social
  // and email images), and /v, where the page sends its visits (app/v/route.ts). Regex: dots escaped.
  async redirects() {
    const keep = ["waitlist$", "orb\\.webp", "home-on\\.webp", "terms$", "privacy$", "_next/", "__nextjs", "robots\\.txt", "sitemap\\.xml", "llms\\.txt", "icon\\.svg", "apple-icon", "favicon\\.ico", "opengraph-image", "twitter-image", "email/", "v$"];
    return [{ source: `/:path((?!${keep.join("|")}).+)`, destination: "/", permanent: false }];
  },
};

export default nextConfig;
