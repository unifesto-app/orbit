import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, OPEN_GRAPH, PRIVACY_UPDATED, X_HANDLE } from "../../site";
import { Band } from "../band";
import { Contents } from "../contents";
import c from "../legal.module.css";
import r from "../reading.module.css";

// The website's privacy policy: exactly what the site and the API keep (the visit log, contract visit.ts; job
// applications; Orbit accounts) and why. A draft written to India's DPDP Act; a lawyer reviews it before launch
// (orbit-plan.md, open item 17). The waitlist was removed on 4 Dec 2026, merged into matching accounts; the policy says
// so. Accounts were added on 6 Dec 2026 with sign-in on the site (owner: "also update the privacy page for accounts"),
// from what the API keeps: users, sessions, identities, passkeys, legal_acceptances, activity (api/src/db/schema.ts),
// codes (auth/codes.ts) and deletion (auth/deletion.ts). The apps link here too, so the owner asked the same day to
// "also cover app data": bookings and payments, location, saves and follows, notifications, Ask Orbit, support,
// reports, rooms, signing, hosting, photos and the phones' permissions, from the API's tables and sweeps and the apps'
// app.json and host/app.config.ts.
const DESCRIPTION = "What Orbit keeps when you visit heyorbit.in, use the Orbit apps or apply for a job, why, and how to have it deleted.";
export const metadata: Metadata = {
  title: "Privacy Policy",
  description: DESCRIPTION,
  alternates: { canonical: "/privacy" },
  openGraph: { ...OPEN_GRAPH, url: "/privacy", title: "Privacy Policy · Orbit", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Privacy Policy · Orbit", description: DESCRIPTION },
};

const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

// The headings, in order, and what each says; the ids are the contents list's links.
const SECTIONS = [
  {
    id: "visiting-this-site",
    title: "Visiting this site",
    body: (
      <>
        <p>
          Like most websites, our servers keep an access log of every request to the site and the apps (IP address, time,
          the address asked for and the browser or app) for up to 180 days, to keep Orbit secure. This site doesn’t ask for
          payment details, and we don’t use advertising or analytics cookies.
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
        <p>
          Playing a clip on a performer’s page loads it from Spotify, YouTube or Instagram, which then get your IP address
          and may set cookies; nothing loads from them before you tap.
        </p>
      </>
    ),
  },
  {
    id: "your-orbit-account",
    title: "Your Orbit account",
    body: (
      <>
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
            was last used. From our phone apps, also a one-way code made from the ID your phone gives Orbit’s apps (never
            the ID itself), so our staff can’t act on their own bookings.
          </li>
          <li>Which version of the Terms you accepted, and when.</li>
          <li>The days you use Orbit while signed in, and whether in the app or on this site.</li>
        </ul>
        <p>
          Your date of birth is there to check you’re 18 or over, and 21 or over to book a 21+ event;
          until then we don’t show you those. Only Orbit support can change it. Your city is for
          showing you what’s on near you, and nobody else sees it. We send you messages about your account by WhatsApp or
          email: a welcome, a note when a way of signing in changes or your number moves to another account, and notices
          about deleting it.
        </p>
        <p>
          In the app, For you this week can put events near you in an order made for you, from what you book, save, follow
          and love, the kinds you pick, and what people who book like you go to (counted in groups of 20 or more, never
          who). Hosts never see it. It uses your phone’s location, which we don’t store: only a one-way code of the
          rough area, for an hour. You can turn it off or start again in Account › Interests. We keep the events and hosts you hide from it, and for 90 days a list of what it
          showed you and what you opened.
        </p>
      </>
    ),
  },
  {
    id: "signing-in",
    title: "Signing in",
    body: (
      <>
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
      </>
    ),
  },
  {
    id: "bookings-and-payments",
    title: "Bookings and payments",
    body: (
      <>
        <p>
          When you book a ticket or a slot, we keep the booking: what it’s for, how many, its ticket code and when you were
          checked in. The host’s team at the door sees your name, how many you booked and when you came in. They can find
          your ticket by your phone number, email or ticket code, but they never see your number or email. A venue’s team
          sees the name on a slot booking. Share a seat or pass a ticket on with a link, and whoever opens it sees your first
          name; you see the name of the friend who takes it.
        </p>
        <p>
          Booking a fest for a group, you may be asked for the names of the people coming with you. We keep only each name,
          and only the host’s team sees it, at the door too. It’s never exported, and it’s deleted 30 days after the event,
          or when the booking is cancelled. We don’t contact them or make them an account.
        </p>
        <p>
          A host can ask a few questions when you book. Your answers go to the host’s Admins and the person running that
          event, who can download them. We delete ours 30 days after the event, when the booking is cancelled, or when you
          delete your account. We can’t delete a copy a host has downloaded.
        </p>
        <p>
          Payments go through Razorpay. The app gives Razorpay your name, email and phone number to fill in its checkout, and
          you type your card, UPI or bank details into Razorpay, never into Orbit. We keep the amount, what it paid for and
          Razorpay’s references for each payment and refund. Payment methods you save in the app stay on your phone, and
          checking a UPI ID asks Razorpay, which shows the name on it.
        </p>
        <p>
          Hosts give us a bank account and IFSC, or a UPI ID, for their payouts. Their team sees only the bank and its last
          four digits. Orbit staff who handle money see it in full, and every time they look is recorded.
        </p>
      </>
    ),
  },
  {
    id: "location",
    title: "Location",
    body: (
      <>
        <p>
          If you let the Orbit app use your location (only while you’re using it), it sends your position, rounded to about
          100 metres, with each look at what’s near you. We use it to sort by distance and to order For
          you this week, and don’t keep it, apart from the access log above. Your phone’s own map service turns it into a
          place name, which stays on your phone.
        </p>
        <p>
          This site asks for your location too. If you allow it, your browser finds the nearest city on Orbit’s list, and
          only that city’s name is kept, in your browser. Your position isn’t kept or sent to us. When you open what’s on in
          that city, its name is in the page’s address, as with any city you pick.
        </p>
      </>
    ),
  },
  {
    id: "saves-follows-and-interests",
    title: "Saves, follows and interests",
    body: (
      <>
        <p>
          We keep the events you save and your lists, the hosts you follow, the interests you pick and the events you mark
          as interested. They’re yours alone: an event shows how many people are interested, never who, and a host shows how
          many followers it has once it has 10. Tap “Loved it” and we keep that, with
          what you say was good. Hosts and performers show how many loved their events once it’s 10, never who. If you join a sold-out event’s waitlist, we
          keep that until you leave it, book or the event starts, and tell you when a seat frees; its host sees how many are
          waiting, never who.
        </p>
      </>
    ),
  },
  {
    id: "notifications",
    title: "Notifications",
    body: (
      <>
        <p>
          If you allow notifications, we keep your device’s push address, and Apple or Google deliver them. We keep your
          inbox, and a record of what we sent and where, for 180 days, and delete a push address we haven’t seen for 270
          days. You choose which notifications you get in the app. We keep a list of email addresses that bounced or marked
          our emails as spam, even after an account is deleted, so we never write to them again.
        </p>
      </>
    ),
  },
  {
    id: "ask-orbit",
    title: "Ask Orbit",
    body: (
      <>
        <p>
          When you ask Orbit something, we send Anthropic your question, the conversation so far, your first name, your
          upcoming bookings and a list of upcoming public events, so it can write the answer. We keep your latest question
          and its answer for 180 days to see how Ask Orbit is doing. Orbit staff can read them, and every time they do is
          recorded. The rest of the conversation stays in the app and isn’t saved by us.
        </p>
      </>
    ),
  },
  {
    id: "support-reports-and-rooms",
    title: "Support, reports and rooms",
    body: (
      <>
        <p>
          We keep your messages to Orbit support and our replies, and the staff who answer see your name, phone number and
          email with them. When you report an event, host or person, staff see what you wrote with your name, phone number
          and email; the report stays with what it’s about.
        </p>
        <p>
          At a meetup with a room, checked-in guests can make a room card: a line about themselves and up to three ways to
          reach them, like an Instagram handle. Other checked-in guests see your name, photo and line. Your ways to reach
          you show only to people you both choose to connect with, and they keep them after the room closes, 7 days after
          the event. You can block people. Orbit staff who handle reports can see room cards.
        </p>
      </>
    ),
  },
  {
    id: "signing-papers",
    title: "Signing papers",
    body: (
      <>
        <p>
          If you sign a paper on Orbit, like a host agreement or a staff letter, a code to your WhatsApp confirms it, and we
          keep what you signed with your typed name, phone number, IP address and browser, and the signed PDF, as a legal
          record. You and the staff who look after that paper can open it, and every time staff do is recorded.
        </p>
      </>
    ),
  },
  {
    id: "hosting-on-orbit",
    title: "Hosting on Orbit",
    body: (
      <>
        <p>
          If you run a host, we keep your requests to host or to be verified, and the link you send with one, your host’s
          details and events, your team and the phone number or email each invite went to (the host’s Admins see invites
          that are waiting), announcements with your name on them, and your payout account, as above.
        </p>
        <p>
          We also keep requests to change a host’s owner: who offered or asked, and who it was for. An Admin who asks us to
          make them the owner picks a reason, such as that the owner can’t be reached. The owner and the host’s other Admins
          see who asked and why. To decide, our staff also look at when the owner last used Orbit, whether our message
          reached them, who has been on the team and when the host’s bank account last changed.
        </p>
      </>
    ),
  },
  {
    id: "photos",
    title: "Photos",
    body: (
      <>
        <p>
          Your profile photo shows in rooms you join, and hosts’ logos and posters show with their events. Anyone with a
          photo’s link can open it, and Cloudflare keeps a copy for up to a day. We remove the location and other hidden
          details from photos when we save them.
        </p>
      </>
    ),
  },
  {
    id: "what-the-apps-ask-your-phone-for",
    title: "What the apps ask your phone for",
    body: (
      <>
        <ul>
          <li>The Orbit app: your location while you use it, to show what’s near you; your photos, to pick a profile photo; and notifications.</li>
          <li>Orbit’s apps for hosts: the camera, to scan tickets; your photos, to add posters; and notifications.</li>
        </ul>
        <p>
          None of them asks for your contacts or microphone. You can turn any of these off in your phone’s settings. When
          the Orbit app runs into an error, it sends Sentry a report of what went wrong and on what device, with searches and
          locations removed.
        </p>
      </>
    ),
  },
  {
    id: "deleting-your-account",
    title: "Deleting your account",
    body: (
      <>
        <p>
          You can delete your account in the Orbit app, under Account, or at <Link href="/account">heyorbit.in/account</Link>.
          Every device signs out at once, and the account is deleted 30 days later; sign in before then to keep it. If you
          own a host that’s still running, or you’re the only one who can manage Orbit’s staff, that has to be handed
          over first.
        </p>
        <p>
          When it’s deleted, these go: your sign-in methods and passkeys, devices, roles on hosts and staff access, the hosts
          you follow, your photo, requests to host, to be verified, or to own a host, that weren’t approved, your messages to Orbit support and our replies,
          your room cards, connections and blocks, and papers you were asked to sign and didn’t. Your name, phone, email,
          date of birth, gender and city are wiped from what stays. We keep bookings, payments, refunds and payouts, with your details wiped, for 8 years as our books
          of account; reports you sent, without your notes; changes of a host’s owner that went through, with your details wiped; and papers you signed, as you signed them, since they’re a legal
          record.
        </p>
      </>
    ),
  },
  {
    id: "if-you-apply-for-a-job",
    title: "If you apply for a job",
    body: (
      <>
        <p>
          When you apply for a role at heyorbit.in/careers, we keep what you send: your name and email address, your
          résumé, and your phone number, LinkedIn, work link and note if you give them, with when you applied and your IP
          address. We use it only to consider you for that role and to write to you about it. Only the Orbit staff who
          handle hiring can see it, and every time they open it is recorded. We keep it while the role is open, and delete
          it, résumé included, within 12 months of the role closing, or sooner if you ask by writing to {mail}. When
          it’s in, we send you one email to say so.
        </p>
      </>
    ),
  },
  {
    id: "the-waitlist",
    title: "The waitlist",
    body: (
      <>
        <p>
          In December 2026 we closed the waitlist that heyorbit.in had. If you joined it with the WhatsApp number or email
          address of an Orbit account, the date you joined was added to that account, with your name and date of birth where
          the account had none. Every other entry, and everything else the waitlist kept, was deleted.
        </p>
      </>
    ),
  },
  {
    id: "why-we-keep-it",
    title: "Why we keep it",
    body: (
      <>
        <ul>
          <li>To keep the site and your account secure.</li>
          <li>To run your account: signing you in, and telling you about changes to it.</li>
          <li>To sell you tickets and slots, let hosts check you in, and pay hosts.</li>
          <li>To show you what’s on near you, and to answer what you ask Orbit.</li>
          <li>To see which pages and links bring visitors, how many people use Orbit, and to make the site faster.</li>
          <li>To consider you for a role you apply for.</li>
        </ul>
        <p>We never sell your data or use it for advertising.</p>
      </>
    ),
  },
  {
    id: "your-consent",
    title: "Your consent",
    body: (
      <>
        <p>
          We keep your account because you agree to it when you create it, and you can withdraw that by deleting it. The apps
          use your location, photos, camera and notifications, and this site your location, only once you allow them, and stop
          when you turn them off. We keep
          a job application because you agree to it when you send it. You can withdraw that at any time by writing to {mail};
          we then delete it.
        </p>
      </>
    ),
  },
  {
    id: "who-handles-it-for-us",
    title: "Who handles it for us",
    body: (
      <>
        <ul>
          <li>Amazon Web Services, which runs our servers and database, stores photos and files, and sends our emails.</li>
          <li>Cloudflare, which runs our network and the check that you’re not a bot.</li>
          <li>Razorpay, which takes payments, makes refunds and pays hosts.</li>
          <li>Meta, which delivers our WhatsApp messages.</li>
          <li>Apple and Google, which deliver notifications to your phone, and Google, which checks the Android apps are genuine.</li>
          <li>Sentry, which tells us when something on our servers or in the Orbit app breaks.</li>
          <li>Anthropic, which runs the model behind Ask Orbit and receives your first name, your bookings and what you ask it.</li>
        </ul>
        <p>They handle it only to provide these services to us.</p>
      </>
    ),
  },
  {
    id: "how-long-we-keep-it",
    title: "How long we keep it",
    body: (
      <>
        <p>
          Your account, and what’s only yours in it, until you delete it, as above. Bookings and payments, 8 years, as our
          books of account. The names of people you bring to a fest, 30 days after it, or until you cancel. Your answers to a host’s questions, 30 days after the event, or until you cancel. Your inbox, what we sent you, Ask Orbit’s latest question and answer, visit counts and the access
          log, up to 180 days. Push addresses, 270 days after we last see them. The days you use Orbit, 90 days. What For you
          this week showed you and what you opened, 90 days; an event you hide from it, 90 days after it. Sign-in codes, 10
          minutes. Job applications, as above.
        </p>
      </>
    ),
  },
  {
    id: "how-we-protect-it",
    title: "How we protect it",
    body: (
      <>
        <p>
          It travels encrypted and is stored on our own servers. Only the Orbit staff who need it can see it, and every
          time they look is recorded.
        </p>
      </>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <>
        <p>
          You can ask to see what we keep about you, to correct it, or to delete it, and you can name someone to act for you.
          Write to {mail} from the email address you used, or the one on your Orbit account. We reply within 30 days. If you’re unhappy with our answer, you
          can complain to the Data Protection Board of India.
        </p>
      </>
    ),
  },
  {
    id: "under-18",
    title: "Under 18",
    body: (
      <>
        <p>Orbit is for people 18 and over, and we don’t make accounts for anyone younger.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes",
    body: (
      <>
        <p>
          If this policy changes, we’ll update this page and its date. If a change affects what we keep or why, we’ll tell
          you by WhatsApp or email first.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <>
        <p>
          Questions, requests and complaints: {mail}. See also the <Link href="/terms">Terms</Link>.
        </p>
      </>
    ),
  },
];
const CONTENTS = SECTIONS.map(({ id, title }) => ({ id, title }));

export default function Privacy() {
  return (
    <>
      <Band title="Privacy Policy">
        <p className={c.updated}>Last updated {PRIVACY_UPDATED}</p>
      </Band>
      <div className={c.legal}>
        <Contents sections={CONTENTS} dense />
        <article className={r.read}>
          <p className={c.intro}>
            This policy covers the Orbit website at heyorbit.in (“Orbit”, “we”), the Orbit app, Orbit’s apps for hosts (Event
            Partner and Play Partner), your Orbit account, and job applications sent from the careers pages.
          </p>
          {SECTIONS.map(({ id, title, body }) => (
            <section key={id} id={id}>
              <h2>{title}</h2>
              {body}
            </section>
          ))}
        </article>
      </div>
    </>
  );
}
