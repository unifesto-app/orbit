import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // App content's image uploads pass through a Server Action: up to 5 MB, plus the form around it (the API caps the file).
  // serverSourceMaps: with Node's --enable-source-maps (Dockerfile), an error names our file and line, not the bundle's.
  experimental: { serverActions: { bodySizeLimit: "6mb" }, serverSourceMaps: true },
  // Sentry patches modules as they load, so it runs from node_modules, not the bundle (src/sentry.ts).
  serverExternalPackages: ["@sentry/node"],
  // The PM board became Tickets (Galaxy staff plan, PR 6); old links and bookmarks still land.
  redirects: async () => [{ source: "/pm-board/:path*", destination: "/tickets/:path*", permanent: true }],
};

export default nextConfig;
