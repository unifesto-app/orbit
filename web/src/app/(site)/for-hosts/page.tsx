import { FEE_PLANS, type FeePlan, feeTerms, formatPrice } from "@orbit/contract";
import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import { OPEN_GRAPH, X_HANDLE } from "../../site";
import crew from "./crew.png";
import eventPartner from "./event-partner.png";
import s from "./for-hosts.module.css";
import playPartner from "./play-partner.png";

// heyorbit.in/for-hosts (heyorbit.in redesign, 7 Dec 2026: the ForHosts artboard): the host apps and the fee. The apps'
// store links join each column once they're released (as STORES_LIVE in site.ts); the artboard's tab bar comes with
// Explore. Icons are the host apps' own (host/assets/icons), at 2x.
const DESCRIPTION = "List it once, and people looking for something to do find it, book it and turn up with a QR.";
export const metadata: Metadata = {
  title: "For hosts",
  description: DESCRIPTION,
  alternates: { canonical: "/for-hosts" },
  openGraph: { ...OPEN_GRAPH, url: "/for-hosts", title: "For hosts · Orbit", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "For hosts · Orbit", description: DESCRIPTION },
};

// The fee on an example ticket, from the same maths the API charges with.
const EXAMPLE_PAISE = 120000;
function fee(plan: FeePlan) {
  const t = feeTerms(EXAMPLE_PAISE, 1, plan, false);
  const buyer = `${t.buyerFeeBps / 100}%`;
  const host = `${t.commissionBps / 100}%`;
  return {
    plan,
    headline: `${buyer} + ${host}`,
    split: `${buyer} from the buyer, ${t.commissionBps ? `${host} from you` : "nothing from you"}`,
    example: `On a ${formatPrice(t.pricePaise)} ticket they pay ${formatPrice(t.amountPaise)}, and you get ${formatPrice(t.pricePaise - t.commissionPaise)}`,
  };
}

const STEPS = [
  ["Send an Event Request", "Your details and your first event, from the app"],
  ["Orbit checks it", "That it’s real, and in the right category"],
  ["Go live", "Your event shows on Orbit and tickets go on sale"],
] as const;

export default function ForHosts() {
  return (
    <article>
      <div className={s.hero}>
        <h1>Put it on Orbit</h1>
        <p className={s.lead}>
          Shows, gigs, meetups, runs, fests, hackathons, turfs and gaming zones. List it once, and people looking for something to do find it, book
          it and turn up with a QR.
        </p>
        <div className={s.jumps}>
          <a href="#ep" className={`button ${s.cta}`}>
            Event Partner
          </a>
          <a href="#pp" className={`button ${s.cta}`}>
            Play Partner
          </a>
        </div>
      </div>

      <section className={`${s.section} ${s.duo}`}>
        <App
          id="ep"
          icon={eventPartner}
          name="Event Partner"
          line="For anything with a date: shows, gigs, meetups, runs, fests and hackathons"
          points={[
            "Make an event from your phone, with tickets, questions and a poster",
            "Sell tickets, with one QR for each booking",
            "Post an update to everyone who’s booked",
            "See every sale and every payout",
          ]}
        >
          <div className={s.crew}>
            <Image src={crew} alt="" width={48} height={48} />
            <span>
              <span className={s.crewName}>Crew</span>
              <span className={s.soft}>Your door team scans people in, on their own phones</span>
            </span>
          </div>
        </App>
        <App
          id="pp"
          icon={playPartner}
          name="Play Partner"
          line="For places booked by the hour: turfs, courts and gaming zones"
          points={[
            "List your pitches, courts and stations with a price per hour",
            "Set cheaper off-peak hours",
            "People pick a slot and pay before they come",
            "See the day’s bookings at a glance",
          ]}
        />
      </section>

      <section className={`${s.section} ${s.fees}`}>
        <div className={s.head}>
          <h2>You pick the fee</h2>
          <p>One of two, chosen when you start. Free events have no fee.</p>
        </div>
        <div className={s.duo}>
          {(Object.keys(FEE_PLANS) as FeePlan[]).map(fee).map((f) => (
            <div key={f.plan} className={s.plan}>
              <span className={s.fee}>{f.headline}</span>
              <span className={s.split}>{f.split}</span>
              <span className={s.soft}>{f.example}</span>
            </div>
          ))}
        </div>
        <p className={s.soft}>Payments go through Razorpay</p>
      </section>

      <section className={`${s.section} ${s.start}`}>
        <h2>How you start</h2>
        <div className={s.three}>
          {STEPS.map(([title, line]) => (
            <div key={title}>
              <span className={s.stepTitle}>{title}</span>
              <span className={s.soft}>{line}</span>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}

// One host app's column: its icon, name and what it's for, then what it does.
function App(p: { id: string; icon: StaticImageData; name: string; line: string; points: string[]; children?: React.ReactNode }) {
  return (
    <div id={p.id} className={s.app}>
      <Image src={p.icon} alt="" width={88} height={88} className={s.icon} />
      <div className={s.head}>
        <h2>{p.name}</h2>
        <p>{p.line}</p>
      </div>
      <ul role="list" className={s.points}>
        {p.points.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      {p.children}
    </div>
  );
}
