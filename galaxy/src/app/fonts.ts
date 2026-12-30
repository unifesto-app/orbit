import { DM_Sans, Sacramento } from "next/font/google";
import localFont from "next/font/local";

// The four fonts (owner, 16 Dec 2026), for layout.tsx and global-error.tsx, which stands in for it: DM Sans for text and
// labels (latin-ext carries ₹, U+20B9).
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

/** For <html>: the three variables globals.css reads. */
export const fonts = `${text.variable} ${script.variable} ${inverter.variable}`;
