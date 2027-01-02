import { DELETION } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { curly } from "../../words";
import { CONTACT, OPEN_GRAPH, X_HANDLE } from "../../site";
import c from "../_company/page.module.css";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import d from "./delete.module.css";

// The stores' link for deleting an Orbit account (PM task P23): Google Play's Data safety "Delete account URL" for each
// Orbit app, and Apple's User Privacy Choices URL, so /delete-account never moves or redirects. Google wants that page to
// name the app on its listing, show the steps and say what is deleted or kept, and for how long, to someone not signed
// in, so it's a page of its own rather than the sign-in that /account goes through (owner, 7 Dec 2026: "Build page, then
// switch"). The lists are the ones the API sends (DELETION, contract/src/deletion.ts). The paths are the Orbit app's
// (app/src/app/account/index.tsx), the host apps' (host/src/app/account.tsx) and Orbit HQ's (hq/src/app/(in)/account.tsx,
// and No access in hq/src/app/(in)/(staff)/_layout.tsx): keep them in step.
// Drawn as delete-account-* (docs/design/website/company/).
const DESCRIPTION = "How to delete your Orbit account, in the app or on this site, and what is deleted and kept.";
export const metadata: Metadata = {
  title: "Delete your Orbit account",
  description: DESCRIPTION,
  alternates: { canonical: "/delete-account" },
  openGraph: { ...OPEN_GRAPH, url: "/delete-account", title: "Delete your Orbit account", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Delete your Orbit account", description: DESCRIPTION },
};

const DAYS = [
  ["Today", "Every device signs out at once."],
  ["For 30 days", "To keep it, sign in before then and choose Keep my account."],
  ["On day 30", "Your account is deleted.", "Tickets for anything not over are cancelled, and paid ones come back in full unless it has started."],
] as const;

const WAYS: [string, React.ReactNode][] = [
  ["In the Orbit app", "In Orbit: Events, Gigs, Meetups, tap your profile at the top of Home to open Account, then choose Delete account."],
  ["In Event Partner", "In Orbit Event Partner, tap Account on the Host tab, then Delete account. Event leads and Crew tap their initials at the top."],
  ["In Play Partner", "In Orbit Play Partner, tap Account on the Venue tab, then Delete account."],
  ["In Orbit HQ", "In Orbit HQ, tap your initials on Home to open Account, then Delete account under Sign-in, or on the No access screen if you see that."],
  [
    "On this site",
    <>
      <Link href="/account" className={c.link}>
        Sign in at heyorbit.in/account
      </Link>{" "}
      and choose Delete account.
    </>,
  ],
];

export default function DeleteAccount() {
  return (
    <Section tone="ww" className={c.page}>
      <h1 data-small="">Delete your Orbit account</h1>
      <p className={d.lead}>
        One Orbit account works in the Orbit app, in Orbit’s apps for hosts (Event Partner and Play Partner), in Orbit HQ for Orbit’s staff and on
        heyorbit.in. Deleting it deletes it everywhere.
      </p>
      <p className={c.ways}>
        <Link href="/account" className={`${glass.btn} ${glass.bright}`}>
          Sign in to delete
        </Link>
      </p>

      <section aria-labelledby="next" className={d.part}>
        <h2 id="next">What happens next</h2>
        {/* role="list": Safari drops list semantics from an unstyled list */}
        <ol role="list" className={d.days}>
          {DAYS.map(([when, ...lines]) => (
            <li key={when}>
              <h3>{when}</h3>
              {lines.map((l) => (
                <p key={l}>{l}</p>
              ))}
            </li>
          ))}
        </ol>
        <p className={d.first}>If you own a host that’s still running, or you’re the only one who can manage Orbit’s staff, hand that over first.</p>
      </section>

      <section aria-labelledby="how" className={d.part}>
        <h2 id="how">How to delete it</h2>
        <ul role="list" className={d.ways}>
          {WAYS.map(([where, how]) => (
            <li key={where}>
              <h3>{where}</h3>
              <p>{how}</p>
            </li>
          ))}
        </ul>
        <div className={d.confirm}>
          <p>
            We may first ask you to confirm it’s you, with a code to your WhatsApp number or email (in the Orbit app, Google, Apple or a passkey work too).
            If you signed in with your number on a new phone this week, confirm with a way in you had before then.
          </p>
          <p>
            Lost your number and email? Write to{" "}
            <a href={`mailto:${CONTACT}`} className={c.link}>
              {CONTACT}
            </a>{" "}
            and we’ll help you delete it.
          </p>
        </div>
      </section>

      <div className={d.lists}>
        <List title="What is deleted" items={DELETION.deleted} />
        <section>
          <h2>What is wiped from what stays</h2>
          <p className={d.wiped}>{sentence(DELETION.scrubbed)}</p>
        </section>
        <List title="What is kept" items={DELETION.kept} />
        <p className={d.more}>
          More in our{" "}
          <Link href="/privacy" className={c.link}>
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </Section>
  );
}

const List = ({ title, items }: { title: string; items: string[] }) => (
  <section>
    <h2>{title}</h2>
    <ul role="list" data-few={items.length < 7 ? "" : undefined}>
      {items.map((x) => (
        <li key={x}>{curly(x)}</li>
      ))}
    </ul>
  </section>
);

// "Name, phone, email and city."
const sentence = (items: string[]) => {
  const all = items.map((x, i) => (i ? x.toLowerCase() : x));
  return `${[all.slice(0, -1).join(", "), all.at(-1)].filter(Boolean).join(" and ")}.`;
};
