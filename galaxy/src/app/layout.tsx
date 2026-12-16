import type { Metadata } from "next";
import { DM_Sans, Plus_Jakarta_Sans, Sacramento } from "next/font/google";
import localFont from "next/font/local";
import "@orbit/tokens/tokens.css";
import "./globals.css";

// Same type as the web app: Plus Jakarta Sans for headings, titles and
// buttons; DM Sans for text. latin-ext carries ₹ (U+20B9).
const display = Plus_Jakarta_Sans({ variable: "--font-display", subsets: ["latin"] });
const text = DM_Sans({ variable: "--font-text", subsets: ["latin", "latin-ext"] });
// Sacramento, the app's Explore script (web's explore.tsx), for the name "Galaxy" (owner, 17 Nov 2026: "for galaxy use
// explore font from web/app"), as on the app's Galaxy lock.
const script = Sacramento({ variable: "--font-script", weight: "400", subsets: ["latin"] });
// Inverter (© Unusual Studios Private Limited, 16 Dec 2026): every number, price, date and time, through .num in
// globals.css. One file for every surface, in @orbit/tokens. Preloaded: every page has a number. One face (700); the
// whole range is claimed so nothing draws a faux bold over it. A glyph it lacks falls back to Plus Jakarta Sans.
const inverter = localFont({
  src: "../../../tokens/fonts/Inverter-Bold.woff2",
  weight: "100 900",
  variable: "--font-inverter",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["var(--font-display)"],
});

export const metadata: Metadata = {
  // "Orbit" up front and no indexing: a brand-protection firm reported the bare "Sign in | Galaxy" page as phishing
  // (Cloudflare abuse report 893f664e3fa2c04b, 30 Nov 2026).
  // galaxy/ is the codename; the product is Orbit HQ at hq.heyorbit.in (owner, 6 Dec 2026, after the Doppel phishing report on the word Galaxy).
  title: { default: "Orbit HQ", template: "%s | Orbit HQ" },
  description: "Platform admin for Orbit",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${text.variable} ${script.variable} ${inverter.variable}`}
    >
      <body>
        {children}
      </body>
    </html>
  );
}
