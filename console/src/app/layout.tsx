import type { Metadata } from "next";
import { DM_Sans, Plus_Jakarta_Sans, Sacramento } from "next/font/google";
import localFont from "next/font/local";
import "@orbit/tokens/tokens.css";
import "./globals.css";

// Galaxy's type: Plus Jakarta Sans for headings, titles and buttons; DM Sans for text (latin-ext carries ₹, U+20B9);
// Sacramento for the name "Console", as Galaxy's is drawn.
const display = Plus_Jakarta_Sans({ variable: "--font-display", subsets: ["latin"] });
const text = DM_Sans({ variable: "--font-text", subsets: ["latin", "latin-ext"] });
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
  title: { default: "Console", template: "%s | Console" },
  description: "Everything you run or help run on Orbit",
  // A tool behind sign-in, never a search result.
  robots: { index: false, follow: false },
};

// Dark unless this browser chose light (the switch in shell.tsx). Read here, before paint, so a light page never flashes
// dark. Not a cookie: reading cookies() in the root layout would make every page wait (cacheComponents).
const THEME = `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${display.variable} ${text.variable} ${script.variable} ${inverter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      {/* The shell is (console)/layout.tsx's, so sign-in shows none of it. */}
      <body>{children}</body>
    </html>
  );
}
