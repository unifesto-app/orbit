import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, OPEN_GRAPH, PRIVACY_UPDATED, X_HANDLE } from "../../site";
import styles from "../legal.module.css";

// The website's privacy policy: exactly what the site and the API keep (the visit log, contract visit.ts; job
// applications) and why. A draft written to India's DPDP Act; a lawyer reviews it before launch (orbit-plan.md, open
// item 17). The waitlist was removed on 4 Dec 2026, merged into matching accounts; the policy says so.
export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What Orbit keeps when you visit heyorbit.in or apply for a job, why, and how to have it deleted.",
  alternates: { canonical: "/privacy" },
  openGraph: { ...OPEN_GRAPH, url: "/privacy", title: "Privacy Policy · Orbit", description: "What Orbit keeps when you visit heyorbit.in or apply for a job, why, and how to have it deleted." },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Privacy Policy · Orbit", description: "What Orbit keeps when you visit heyorbit.in or apply for a job, why, and how to have it deleted." },
};

export default function Privacy() {
  const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className={styles.updated}>Last updated {PRIVACY_UPDATED}</p>

      <p>
        This policy covers the Orbit website at heyorbit.in (“Orbit”, “we”), and job applications sent from its careers
        pages.
      </p>

      <h2>What we keep</h2>
      <p>
        Like most websites, our servers also keep a short access log (IP address, time, the page asked for and the browser)
        for up to 180 days, to keep the site secure. We don’t ask for payment details, and we don’t use advertising or
        analytics cookies.
      </p>
      <p>What we count from every visit:</p>
      <ul>
        <li>
          The page you open, where you came from (as a name like Instagram or LinkedIn), the kind of device and browser,
          and the country, region and city our network provider reads from your IP address.
        </li>
        <li>How long the page was on screen, how fast it loaded, and whether you sent a job application.</li>
      </ul>
      <p>
        We count visits to see which links bring people and how the site works for them. We use no cookies, and we don’t
        keep your IP address, name or number with these counts. To count a visitor once a day, we make a code from your
        network address and browser using a random key that changes every day; the key is deleted when its day ends, so
        the code can’t be made again afterwards. We keep these counts for up to 180 days.
      </p>

      <h2>If you apply for a job</h2>
      <p>
        When you apply for a role at heyorbit.in/careers, we keep what you send: your name and email address, your
        résumé, and your phone number, LinkedIn, work link and note if you give them, with when you applied and your IP
        address. We use it only to consider you for that role and to write to you about it. Only the Orbit staff who
        handle hiring can see it, and every time they open it is recorded. We keep it while the role is open, and delete
        it, résumé included, within 12 months of the role closing, or sooner if you ask by writing to {mail}. When
        it’s in, we send you one email to say so.
      </p>

      <h2>The waitlist</h2>
      <p>
        In December 2026 we closed the waitlist that heyorbit.in had. If you joined it with the WhatsApp number or email
        address of an Orbit account, the date you joined was added to that account, with your name and date of birth where
        the account had none. Every other entry, and everything else the waitlist kept, was deleted.
      </p>

      <h2>Why we keep it</h2>
      <ul>
        <li>To keep the site secure.</li>
        <li>To see which pages and links bring visitors, and to make the site faster.</li>
        <li>To consider you for a role you apply for.</li>
      </ul>
      <p>We never sell your data or use it for advertising.</p>

      <h2>Your consent</h2>
      <p>
        We keep a job application because you agree to it when you send it. You can withdraw that at any time by writing to
        {mail}; we then delete it.
      </p>

      <h2>Who handles it for us</h2>
      <ul>
        <li>Amazon Web Services, which runs our servers and database and sends our emails.</li>
        <li>Cloudflare, which runs our network and the check that you’re not a bot.</li>
        <li>Meta, which delivers our WhatsApp messages.</li>
        <li>Sentry, which tells us when something on our servers breaks.</li>
        <li>Anthropic, which runs the model behind Ask Orbit and receives your first name, your bookings and what you ask it.</li>
      </ul>
      <p>They handle it only to provide these services to us.</p>

      <h2>How long we keep it</h2>
      <p>Visit counts and the access log, up to 180 days. Job applications, as above.</p>

      <h2>How we protect it</h2>
      <p>
        It travels encrypted and is stored on our own servers. Only the Orbit staff who need it can see it, and every
        time they look is recorded.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to see what we keep about you, to correct it, or to delete it, and you can name someone to act for you.
        Write to {mail} from the email address you used. We reply within 30 days. If you’re unhappy with our answer, you
        can complain to the Data Protection Board of India.
      </p>

      <h2>Under 18</h2>
      <p>Orbit is for people 18 and over.</p>

      <h2>Changes</h2>
      <p>
        If this policy changes, we’ll update this page and its date. If a change affects what we keep or why, we’ll tell
        you by WhatsApp or email first.
      </p>

      <h2>Contact</h2>
      <p>
        Questions, requests and complaints: {mail}. See also the <Link href="/terms">Terms</Link>.
      </p>
    </article>
  );
}
