import type { Metadata } from "next";
import Link from "next/link";
import { Contents } from "../../contents";
import { CONTACT, LEGAL_UPDATED, OPEN_GRAPH, X_HANDLE } from "../../site";
import styles from "../../shell.module.css";

// The website's terms (the waitlist they were written for was removed on 4 Dec 2026). A draft; a lawyer reviews it before launch (orbit-plan.md, open item 17). The app gets its own terms at launch.
export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using the Orbit website.",
  alternates: { canonical: "/terms" },
  openGraph: { ...OPEN_GRAPH, url: "/terms", title: "Terms · Orbit", description: "The terms for using the Orbit website." },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Terms · Orbit", description: "The terms for using the Orbit website." },
};

// The headings, in order, and what each says; the ids are the contents list's links.
const SECTIONS = [
  {
    id: "what-the-site-is",
    title: "What the site is",
    body: (
      <>
        Orbit isn’t open yet. The site says what Orbit will have. We don’t promise a date, a city, or any feature: the
        features listed are what we’re building, and they may change.
      </>
    ),
  },
  { id: "fair-use", title: "Fair use", body: "Don’t use bots or scripts on the site, and don’t try to break or overload it." },
  { id: "our-name-and-look", title: "Our name and look", body: "The Orbit name, wordmark, symbols and this site are ours. Please don’t copy them." },
  {
    id: "liability",
    title: "Liability",
    body: (
      <>
        The site is free and provided as it is. As far as the law allows, we aren’t liable for any loss from using it or
        from Orbit not opening when or as you expected.
      </>
    ),
  },
  { id: "changes", title: "Changes", body: "We may change these terms; we’ll update this page and its date." },
  { id: "law", title: "Law", body: "These terms are governed by the laws of India, and the courts at Hyderabad, Telangana, decide any dispute." },
  { id: "contact", title: "Contact", body: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> },
];
const CONTENTS = SECTIONS.map(({ id, title }) => ({ id, title }));

export default function Terms() {
  return (
    <div className={styles.legal}>
      <div className={styles.title}>
        <h1>Terms</h1>
        <p>Last updated {LEGAL_UPDATED}</p>
      </div>
      <Contents sections={CONTENTS} />
      <article className={styles.doc}>
        <p className={styles.intro}>
          These terms cover the Orbit website at heyorbit.in (“Orbit”, “we”). By using it you agree to them and to the{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
        {SECTIONS.map(({ id, title, body }) => (
          <section key={id} id={id}>
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
      </article>
    </div>
  );
}
