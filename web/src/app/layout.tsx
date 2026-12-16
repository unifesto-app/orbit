import type { Metadata, Viewport } from "next";
import { DM_Sans, Plus_Jakarta_Sans, Sacramento } from "next/font/google";
import localFont from "next/font/local";
import { palette } from "@orbit/tokens";
import "@orbit/tokens/tokens.css";
import { Suspense } from "react";
import "./globals.css";
import { DESCRIPTION, OPEN_GRAPH, SITE, X_HANDLE } from "./site";
import { Visit } from "./visit";

// The kit's three typefaces: Plus Jakarta Sans for display, titles and buttons; DM Sans for text; Sacramento for asides.
const display = Plus_Jakarta_Sans({ variable: "--font-display", subsets: ["latin"] });
const text = DM_Sans({ variable: "--font-text", subsets: ["latin", "latin-ext"] }); // latin-ext carries ₹
// Only the done screen's "see you soon" uses it, so it isn't preloaded ahead of the page.
const script = Sacramento({ variable: "--font-script", subsets: ["latin"], weight: "400", preload: false });
// Inverter (© Unusual Studios Private Limited, owner 16 Dec 2026): every number, price, date and time. Preloaded here
// because every page has one. The one file is in @orbit/tokens, which every surface reads. One weight only: claiming the
// range keeps the browser from drawing a faux bold over it. A glyph it lacks falls back to Plus Jakarta Sans.
const inverter = localFont({
  src: "../../../tokens/fonts/Inverter-Bold.woff2",
  weight: "100 900",
  variable: "--font-inverter",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["var(--font-display)"],
});

// Search and link previews (owner, 18 Nov 2026: "make it seo friendly"). The social image is opengraph-image.png (and
// twitter-image.png), made from the page's own drawing; Next adds its tags.
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Orbit: There’s more to life beyond the usual.", template: "%s · Orbit" },
  description: DESCRIPTION,
  applicationName: "Orbit",
  // No canonical here (8 Dec 2026): every page without its own inherited "/", and told search it was a copy of Home.
  openGraph: { ...OPEN_GRAPH, url: "/", title: "Orbit: There’s more to life beyond the usual.", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Orbit: There’s more to life beyond the usual.", description: DESCRIPTION },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: palette.charcoal };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${display.variable} ${text.variable} ${script.variable} ${inverter.variable}`}>
      <body>
        {/* It reads the address (usePathname), which a page like /careers/[slug] only knows when asked for. It draws
            nothing, so it waits in its own boundary instead of holding up the page. */}
        <Suspense fallback={null}>
          <Visit />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
