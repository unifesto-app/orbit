import localFont from "next/font/local";

// Resolution (© Unusual Studios Private Limited, approved 9 Dec 2026): the site's display face, for words only. Used by
// the (home) and (new) layouts and not the root one, so only their pages preload it. A glyph it lacks falls back to the
// system face, not a metric-matched Arial.
export const res = localFont({
  src: "./fonts/Resolution.woff2",
  // One weight only: claiming the whole range keeps a bold heading (display is 800) from drawing a faux bold over it.
  weight: "100 900",
  variable: "--font-res",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["system-ui"],
});
