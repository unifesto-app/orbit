import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Next dev prints a Server Function's arguments, which would put a bank account number or a WhatsApp code (WEB20's
  // Money actions) in the terminal.
  logging: { serverFunctions: false },
};

export default nextConfig;
