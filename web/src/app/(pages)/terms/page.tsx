import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, LEGAL_UPDATED, OPEN_GRAPH, X_HANDLE } from "../../site";
import styles from "../legal.module.css";

// The website's terms (the waitlist they were written for was removed on 4 Dec 2026). A draft; a lawyer reviews it before launch (orbit-plan.md, open item 17). The app gets its own terms at launch.
export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using the Orbit website.",
  alternates: { canonical: "/terms" },
  openGraph: { ...OPEN_GRAPH, url: "/terms", title: "Terms · Orbit", description: "The terms for using the Orbit website." },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Terms · Orbit", description: "The terms for using the Orbit website." },
};

export default function Terms() {
  const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
  return (
    <article>
      <h1>Terms</h1>
      <p className={styles.updated}>Last updated {LEGAL_UPDATED}</p>

      <p>
        These terms cover the Orbit website at heyorbit.in (“Orbit”, “we”). By using it you agree to them and to the{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>What the site is</h2>
      <p>
        Orbit isn’t open yet. The site says what Orbit will have. We don’t promise a date, a city, or any feature: the
        features listed are what we’re building, and they may change.
      </p>

      <h2>Fair use</h2>
      <p>Don’t use bots or scripts on the site, and don’t try to break or overload it.</p>

      <h2>Our name and look</h2>
      <p>The Orbit name, wordmark, symbols and this site are ours. Please don’t copy them.</p>

      <h2>Liability</h2>
      <p>
        The site is free and provided as it is. As far as the law allows, we aren’t liable for any loss from using it or
        from Orbit not opening when or as you expected.
      </p>

      <h2>Changes</h2>
      <p>We may change these terms; we’ll update this page and its date.</p>

      <h2>Law</h2>
      <p>These terms are governed by the laws of India, and the courts at Hyderabad, Telangana, decide any dispute.</p>

      <h2>Contact</h2>
      <p>{mail}</p>
    </article>
  );
}
