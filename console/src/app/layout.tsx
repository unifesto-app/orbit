import type { Metadata } from "next";
import { DM_Sans, Sacramento } from "next/font/google";
import localFont from "next/font/local";
import "@orbit/tokens/tokens.css";
import "./globals.css";

// The four fonts (owner, 16 Dec 2026): DM Sans for text and labels (latin-ext carries ₹, U+20B9); Sacramento for the
// name "console".
const text = DM_Sans({ variable: "--font-text", subsets: ["latin", "latin-ext"] });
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
      className={`${text.variable} ${script.variable} ${inverter.variable}`}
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
