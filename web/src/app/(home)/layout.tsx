import localFont from "next/font/local";
import { LitDefs } from "./defs";
import { Footer } from "./footer";
import { Header } from "./header";
import { OffHome } from "./nav-link";
import s from "./shell.module.css";

// Resolution (© Unusual Studios Private Limited, approved 9 Dec 2026): the new Home's display face. Loaded here, not in
// the root layout, so only Home preloads it. A glyph it lacks falls back to the system face, not a metric-matched Arial.
const res = localFont({
  src: "../fonts/Resolution.woff2",
  // One weight only: claiming the whole range keeps a bold heading (display is 800) from drawing a faux bold over it.
  weight: "100 900",
  variable: "--font-res",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["system-ui"],
});

export default function Home({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${res.variable} ${s.shell}`}>
      <LitDefs />
      <OffHome>
        <Header />
      </OffHome>
      <main>{children}</main>
      <Footer />
    </div>
  );
}
