import { channels, palette } from "@orbit/tokens";
import localFont from "next/font/local";
import { LitDefs } from "./defs";
import { Footer } from "./footer";
import { Header } from "./header";
import s from "./shell.module.css";

// Resolution (© Unusual Studios Private Limited, approved 9 Dec 2026): the new Home's display face. Loaded here, not in
// the root layout, so only Home preloads it. A glyph it lacks falls back to Plus Jakarta Sans, not a metric-matched Arial.
const res = localFont({
  src: "../fonts/Resolution.woff2",
  // One weight only: claiming the whole range keeps a bold heading (display is 800) from drawing a faux bold over it.
  weight: "100 900",
  variable: "--font-res",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["var(--font-display)"],
});

// The new Home (owner, 10 Dec 2026: indigo for the new Home only): focus rings and bars turn Lilac in here; every other
// page stays green.
export default function Home({ children }: { children: React.ReactNode }) {
  const accent = { "--orbit-accent": "var(--orbit-lilac)", "--orbit-accent-rgb": channels(palette.lilac).join(" ") };
  return (
    <div className={`${res.variable} ${s.shell}`} style={accent as React.CSSProperties}>
      <LitDefs />
      <Header />
      <main>{children}</main>
      <Footer />
    </div>
  );
}
