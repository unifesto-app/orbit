import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, OPEN_GRAPH, PRIVACY_UPDATED, X_HANDLE } from "../../site";
import styles from "../legal.module.css";

// The website's privacy policy: exactly what the site and the API keep (the visit log, contract visit.ts; job
// applications; Orbit accounts) and why. A draft written to India's DPDP Act; a lawyer reviews it before launch
// (orbit-plan.md, open item 17). The waitlist was removed on 4 Dec 2026, merged into matching accounts; the policy says
// so. Accounts were added on 6 Dec 2026 with sign-in on the site (owner: "also update the privacy page for accounts"),
// from what the API keeps: users, sessions, identities, passkeys, legal_acceptances, activity (api/src/db/schema.ts),
// codes (auth/codes.ts) and deletion (auth/deletion.ts). The apps link here too.
const DESCRIPTION = "What Orbit keeps when you visit heyorbit.in, have an Orbit account or apply for a job, why, and how to have it deleted.";
export const metadata: Metadata = {
  title: "Privacy Policy",
  description: DESCRIPTION,
  alternates: { canonical: "/privacy" },
  openGraph: { ...OPEN_GRAPH, url: "/privacy", title: "Privacy Policy · Orbit", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Privacy Policy · Orbit", description: DESCRIPTION },
};

export default function Privacy() {
  const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className={styles.updated}>Last updated {PRIVACY_UPDATED}</p>

      <p>
        This policy covers the Orbit website at heyorbit.in (“Orbit”, “we”), your Orbit account, which you can make here
        or in the Orbit app, and job applications sent from its careers pages.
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
        We count visits to see which links bring people and how the site works for them. We use no cookies for this, and
        we don’t keep your IP address, name or number with these counts. To count a visitor once a day, we make a code from your
        network address and browser using a random key that changes every day; the key is deleted when its day ends, so
        the code can’t be made again afterwards. We keep these counts for up to 180 days.
      </p>

      <h2>Your Orbit account</h2>
      <p>When you sign up, here or in the Orbit app, we keep:</p>
      <ul>
        <li>Your name, WhatsApp number and date of birth, and your email address if you add one.</li>
        <li>Your gender, city and photo, only if you add them in the app.</li>
        <li>
          How you sign in: Google or Apple if you use them (they tell us your account’s ID and its email address), and
          passkeys (a public key from your device, never your fingerprint or face).
        </li>
        <li>
          Each device you’re signed in on: its name, like “Chrome on macOS”, whether it’s the app or this site, and when it
          was last used.
        </li>
        <li>Which version of the Terms you accepted, and when.</li>
        <li>The days you use Orbit while signed in, and whether in the app or on this site.</li>
      </ul>
      <p>
        Your date of birth is there to check you’re 18 or over, and only Orbit support can change it. Your city is for
        showing you what’s on near you, and nobody else sees it. We send you messages about your account by WhatsApp or
        email: a welcome, a note when a way of signing in changes or your number moves to another account, and notices
        about deleting it.
      </p>

      <h2>Signing in</h2>
      <p>
        We sign you in with a 6-digit code sent by WhatsApp or email. We keep only a scrambled copy of it, for 10 minutes.
        To stop abuse, Cloudflare checks you’re not a bot before this site sends a code, and for a short time we count the
        codes each number, email address and network asks for and tries.
      </p>
      <p>
        Signing in on this site sets three cookies, used only for signing in: two keep you signed in (one lasts about 15
        minutes and renews itself, the other ends after 30 days without a visit, or when you sign out), and one remembers
        this browser for a year so you aren’t asked “Is this you?” each time. Scripts on the page can’t read them. Signing
        in can’t work without them, so we don’t ask before setting them.
      </p>

      <h2>Deleting your account</h2>
      <p>
        You can delete your account in the Orbit app, under Account, or at <Link href="/account">heyorbit.in/account</Link>.
        Every device signs out at once, and the account is deleted 30 days later; sign in before then to keep it. If you
        started a host that’s still running, or you’re the only one who can manage Orbit’s staff, that has to be handed
        over first.
      </p>
      <p>
        When it’s deleted, these go: your sign-in methods and passkeys, devices, roles on hosts and staff access, the hosts
        you follow, your photo, requests to host that weren’t approved, your messages to Orbit support and our replies,
        your room cards, connections and blocks, and papers you were asked to sign and didn’t. Your name, phone, email,
        date of birth, gender and city are wiped from what stays. We keep bookings, payments, refunds and payouts, with your details wiped, for 8 years as our books
        of account; reports you sent, without your notes; and papers you signed, as you signed them, since they’re a legal
        record.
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
        <li>To keep the site and your account secure.</li>
        <li>To run your account: signing you in, and telling you about changes to it.</li>
        <li>To see which pages and links bring visitors, how many people use Orbit, and to make the site faster.</li>
        <li>To consider you for a role you apply for.</li>
      </ul>
      <p>We never sell your data or use it for advertising.</p>

      <h2>Your consent</h2>
      <p>
        We keep your account because you agree to it when you create it, and you can withdraw that by deleting it. We keep
        a job application because you agree to it when you send it. You can withdraw that at any time by writing to {mail};
        we then delete it.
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
      <p>
        Your account, until you delete it, as above. The days you use Orbit, 90 days. Sign-in codes, 10 minutes. Visit
        counts and the access log, up to 180 days. Job applications, as above.
      </p>

      <h2>How we protect it</h2>
      <p>
        It travels encrypted and is stored on our own servers. Only the Orbit staff who need it can see it, and every
        time they look is recorded.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to see what we keep about you, to correct it, or to delete it, and you can name someone to act for you.
        Write to {mail} from the email address you used, or the one on your Orbit account. We reply within 30 days. If you’re unhappy with our answer, you
        can complain to the Data Protection Board of India.
      </p>

      <h2>Under 18</h2>
      <p>Orbit is for people 18 and over, and we don’t make accounts for anyone younger.</p>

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
