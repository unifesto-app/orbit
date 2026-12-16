import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, OPEN_GRAPH, X_HANDLE } from "../../site";
import { Band } from "../band";
import r from "../reading.module.css";
import d from "./delete.module.css";
import { Figures } from "../figures";

// The stores' link for deleting an Orbit account (PM task P23): Google Play's Data safety "Delete account URL" for each
// Orbit app, and Apple's User Privacy Choices URL, so /delete-account never moves or redirects. Google wants that page to
// name the app on its listing, show the steps and say what is deleted or kept, and for how long, to someone not signed
// in, so it's a page of its own rather than the sign-in that /account goes through (owner, 7 Dec 2026: "Build page, then
// switch"). The lists are the API's (api/src/auth/deletion.ts: WHAT, plus what its day-30 sweep also deletes), and the
// paths are the Orbit app's (app/src/app/account/index.tsx), the host apps' (host/src/app/account.tsx) and Orbit HQ's
// (hq/src/app/(in)/account.tsx, and No access in hq/src/app/(in)/(staff)/_layout.tsx): keep them all in step.
// Drawn as the Delete and DeleteMobile boards (plan F48 W23, Take 1, 11 Dec 2026), in the boards' shorter words; the
// store names and HQ's No access screen, which the boards left out, stay.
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
    <>
      <Band
        className={d.band}
        title="Delete your Orbit account"
        lead="One Orbit account works in the Orbit app, in Orbit’s apps for hosts (Event Partner, Play Partner and Crew), in Orbit HQ for Orbit’s staff and on heyorbit.in. Deleting it deletes it everywhere."
      />

      <section aria-labelledby="how" className={`${d.section} ${d.how}`}>
        <h2 id="how">How to delete it</h2>
        {/* role="list": Safari drops list semantics from an unstyled list */}
        <ol role="list" className={d.ways}>
          <li>
            <h3>In the Orbit app</h3>
            <p>In Orbit: Events, Gigs, Meetups, tap your profile at the top of Home to open Account, then choose Delete account.</p>
          </li>
          <li>
            <h3>In the host apps and HQ</h3>
            <p>
              In Orbit Event Partner, Orbit Play Partner or Orbit Crew, tap Account (on Event Partner’s Host tab, Play Partner’s
              Venue tab or Crew’s main screen), then Delete account. In Orbit HQ, tap your initials on Home to open Account, then
              Delete account under Sign-in, or on the No access screen if you see that.
            </p>
          </li>
          <li>
            <h3>On this site</h3>
            <p>
              <Link href="/account">Sign in at heyorbit.in/account</Link> and choose Delete account.
            </p>
          </li>
        </ol>
        <div className={`${r.rule} ${d.confirm}`}>
          <p>
            We may first ask you to confirm it’s you, with a code to your WhatsApp number or email (in the Orbit app, Google,
            Apple or a passkey work too). If you signed in with your number on a new phone this week, confirm with a way in you
            had before then.
          </p>
          <Link href="/account" className={`button ${d.cta}`}>
            Sign in to delete
          </Link>
          <p className={d.small}>
            Lost your number and email? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and we’ll help you delete it.
          </p>
        </div>
      </section>

      <section aria-labelledby="next" className={d.section}>
        <h2 id="next">What happens next</h2>
        <div className={d.when}>
          {/* The paragraph beside it says it in words */}
          <div aria-hidden="true" className={`num ${d.days}`}>
            30 days
          </div>
          <p>
            Every device signs out at once, and your account is deleted <span className="num">30 days</span> later. To keep it, sign in before then and
            choose Keep my account. If you started a host that’s still running, or you’re the only one who can manage Orbit’s
            staff, hand that over first.
          </p>
        </div>
        <div className={d.lists}>
          <List title="What is deleted" items={DELETED} />
          <List title="What is wiped from what stays" items={WIPED} />
          <List title="What is kept" items={KEPT} />
        </div>
        <p className={`${d.small} ${d.more}`}>
          More in our <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </section>
    </>
  );
}

const List = ({ title, items }: { title: string; items: string[] }) => (
  <div>
    <h3>{title}</h3>
    <ul role="list">
      {items.map((x) => (
        <li key={x}>
          <Figures text={x} />
        </li>
      ))}
    </ul>
  </div>
);
