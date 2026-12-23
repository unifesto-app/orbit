import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Next dev prints a Server Function's arguments, which would put a bank account number or a WhatsApp code (WEB20's
  // Money actions) in the terminal.
  logging: { serverFunctions: false },
  // The Host page's logo and banner go through a Server Action (WEB22): up to 5 MB (PHOTO_MAX_BYTES) plus the form's
  // own bytes. Server Actions take 1 MB by default. The proxy's own limit (proxyClientMaxBodySize) is 10 MB already.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
