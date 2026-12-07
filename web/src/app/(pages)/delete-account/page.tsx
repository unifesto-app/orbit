import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, OPEN_GRAPH, X_HANDLE } from "../../site";

// The stores' link for deleting an Orbit account (PM task P23): Google Play's Data safety "Delete account URL" for each
// Orbit app, and Apple's User Privacy Choices URL. Google wants that page to name the app on its listing, show the steps
// and say what is deleted or kept, and for how long, to someone not signed in, so it's a page of its own rather than the
// sign-in that /account goes through (owner, 7 Dec 2026: "Build page, then switch"). The lists are the API's
// (api/src/auth/deletion.ts: WHAT, plus what its day-30 sweep also deletes), and the paths are the Orbit app's
// (app/src/app/account/index.tsx) and the host apps' (host/src/app/account.tsx): keep all three in step.
const DESCRIPTION = "How to delete your Orbit account, in the app or on this site, and what is deleted and kept.";
export const metadata: Metadata = {
  title: "Delete your Orbit account",
  description: DESCRIPTION,
  alternates: { canonical: "/delete-account" },
  openGraph: { ...OPEN_GRAPH, url: "/delete-account", title: "Delete your Orbit account", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Delete your Orbit account", description: DESCRIPTION },
};

const DELETED = [
  "Sign-in methods and passkeys",
  "Sessions",
  "Saved events, lists and events you’re interested in",
  "Notification settings",
  "What you asked Ask Orbit, and your activity on Orbit",
  "Roles on hosts and staff access",
  "Hosts you follow",
  "Photo",
  "Requests to host that weren’t approved",
  "Messages to Orbit support and our replies",
  "Room cards, connections and blocks",
  "Papers you were asked to sign and didn’t",
];
const WIPED = ["Name", "Phone", "Email", "Date of birth", "Gender", "City"];
const KEPT = [
  "Bookings, payments, refunds and payouts, with your details wiped, for 8 years as our books of account",
  "Reports you sent, without your notes",
  "Papers you signed, as you signed them, since they’re a legal record",
];

export default function DeleteAccount() {
  return (
    <article>
      <h1>Delete your Orbit account</h1>
      <p>
        One Orbit account works in the Orbit app, in Orbit’s apps for hosts (Event Partner, Play Partner and Crew) and on
        heyorbit.in. Deleting it deletes it everywhere.
      </p>

      <h2>How to delete it</h2>
      <ul>
        <li>
          In the Orbit app (Orbit: Events, Gigs, Meetups): tap your profile at the top of Home to open Account, then choose Delete
          account.
        </li>
        <li>
          In Orbit Event Partner, Orbit Play Partner or Orbit Crew: tap Account (on Event Partner’s Host tab, Play
          Partner’s Venue tab or Crew’s main screen), then choose Delete account.
        </li>
        <li>
          On this site: <Link href="/account">sign in at heyorbit.in/account</Link> and choose Delete account.
        </li>
      </ul>
      <p>
        We may first ask you to confirm it’s you, with a code to your WhatsApp number or email (in the Orbit app, Google,
        Apple or a passkey work too). If you signed in with your number on a new phone this week, confirm with a way in you
        had before then.
      </p>
      <p>
        <Link href="/account" className="button">
          Sign in to delete
        </Link>
      </p>
      <p>
        Lost your number and email? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and we’ll help you delete it.
      </p>

      <h2>What happens next</h2>
      <p>
        Every device signs out at once, and your account is deleted 30 days later. To keep it, sign in before then and
        choose Keep my account. If you
        started a host that’s still running, or you’re the only one who can manage Orbit’s staff, hand that over first.
      </p>

      <h2>What is deleted</h2>
      <List items={DELETED} />
      <h2>What is wiped from what stays</h2>
      <List items={WIPED} />
      <h2>What is kept</h2>
      <List items={KEPT} />
      <p>
        More in our <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </article>
  );
}

const List = ({ items }: { items: string[] }) => (
  <ul>
    {items.map((x) => (
      <li key={x}>{x}</li>
    ))}
  </ul>
);
