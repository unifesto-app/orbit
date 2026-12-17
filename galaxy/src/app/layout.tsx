import type { Metadata } from "next";
import { DM_Sans, Sacramento } from "next/font/google";
import localFont from "next/font/local";
import "@orbit/tokens/tokens.css";
import "./globals.css";

// The four fonts (owner, 16 Dec 2026): DM Sans for text and labels (latin-ext carries ₹, U+20B9).
const text = DM_Sans({ variable: "--font-text", subsets: ["latin", "latin-ext"] });
// Sacramento, the app's Explore script (web's explore.tsx), for the name "hq" after the wordmark (owner, 17 Nov 2026,
// galaxy being HQ's codename: "for galaxy use explore font from web/app").
const script = Sacramento({ variable: "--font-script", weight: "400", subsets: ["latin"] });
// Inverter (© Unusual Studios Private Limited): headings, titles, buttons and every number, price, date and time. One
// file in @orbit/tokens, one face (700); the whole weight range is claimed so nothing draws a faux bold over it.
const inverter = localFont({
  src: "../../../tokens/fonts/Inverter-Bold.woff2",
  weight: "100 900",
  variable: "--font-inverter",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["system-ui", "sans-serif"],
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
      className={`${text.variable} ${script.variable} ${inverter.variable}`}
    >
      <body>
        {children}
      </body>
    </html>
  );
}
