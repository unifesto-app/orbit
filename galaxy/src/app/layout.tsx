import type { Metadata } from "next";
import "@orbit/tokens/tokens.css";
import "./globals.css";
import { fonts } from "./fonts";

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
    <html lang="en" className={fonts}>
      <body>
        {children}
      </body>
    </html>
  );
}
