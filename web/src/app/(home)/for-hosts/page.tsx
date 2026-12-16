import { FEE_PLANS, type FeePlan, feeTerms, formatPrice } from "@orbit/contract";
import type { Metadata } from "next";
import { HOST_STORES, OPEN_GRAPH, X_HANDLE } from "../../site";
import { Band } from "../band";
import { lit } from "../defs";
import eventPartner from "../event-partner.webp";
import playPartner from "../play-partner.webp";
import { Stores } from "../stores";
import s from "./for-hosts.module.css";
import { Figures } from "../figures";

// heyorbit.in/for-hosts (plan F48 W20; Hosts and HostsMobile boards, Take 1, approved 11 Dec 2026): the host apps, the
// fee and how to start, in Home's shell. The icons are Home's indigo ones (hosting.tsx), the badges W14's.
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
  const price = formatPrice(t.pricePaise);
  return {
    plan,
    headline: `${buyer} + ${host}`,
    split: `${buyer} from the buyer, ${t.commissionBps ? `${host} from you` : "nothing from you"}`,
    rows: [
      ["Ticket", "", price],
      ["They pay", `${price} + ${buyer}`, formatPrice(t.amountPaise)],
      ["You get", `${price} − ${host}`, formatPrice(t.pricePaise - t.commissionPaise)],
    ],
  };
}

const STEPS = [
  ["Send an Event Request", "Your details and your first event, from the app", lit.pearl],
  ["Orbit checks it", "That it’s real, and in the right category", lit.pearl],
  ["Go live", "Your event shows on Orbit and tickets go on sale", lit.spark],
] as const;

export default function ForHosts() {
  return (
    <>
      <Band
        title="Put it on Orbit"
        lead="Shows, gigs, meetups, runs, fests, hackathons, turfs and gaming zones. List it once, and people looking for something to do find it, book it and turn up with a QR."
        className={s.top}
      >
        <div className={s.jumps}>
          <a href="#ep" className="button">
            Event Partner
          </a>
          <a href="#pp" className="button">
            Play Partner
          </a>
        </div>
      </Band>

      <section className={`${s.section} ${s.apps}`}>
        <App
          id="ep"
          icon={eventPartner.src}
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
            <p className={s.crewName}>Crew</p>
            <p>Your door team scans people in, on their own phones</p>
          </div>
        </App>
        <App
          id="pp"
          icon={playPartner.src}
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

      <section aria-labelledby="fee" className={s.section}>
        <h2 id="fee">You pick the fee</h2>
        <p className={s.lead}>One of two, chosen when you start. Free events have no fee.</p>
        <div className={s.plans}>
          {(Object.keys(FEE_PLANS) as FeePlan[]).map(fee).map((f) => (
            <div key={f.plan}>
              <p className={`num ${s.fee}`}>{f.headline}</p>
              <p className={s.split}>
                <Figures text={f.split} />
              </p>
              <dl className={s.sum}>
                {f.rows.map(([label, how, amount]) => (
                  <div key={label}>
                    <dt>
                      {label} {how && <span className="num">{how}</span>}
                    </dt>
                    <dd className="num">{amount}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <p className={s.razorpay}>Payments go through Razorpay</p>
      </section>

      <section aria-labelledby="how" className={s.section}>
        <h2 id="how">How you start</h2>
        <ol role="list" className={s.steps}>
          {STEPS.map(([title, line, mark]) => (
            <li key={title}>
              <svg aria-hidden="true" viewBox="0 0 100 110" className={s.mark}>
                <use href={`#${mark}`} />
              </svg>
              <h3>{title}</h3>
              <p>{line}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

// One host app's column: its icon and name, what it's for, what it does, then its store badges.
function App(p: { id: "ep" | "pp"; icon: string; name: keyof typeof HOST_STORES; line: string; points: string[]; children?: React.ReactNode }) {
  return (
    <div id={p.id} className={s.app}>
      <div className={s.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.icon} alt="" width={88} height={88} className={s.icon} />
        <h2 id={`${p.id}-h`}>{p.name}</h2>
      </div>
      <p className={s.lead}>{p.line}</p>
      <ul role="list" className={s.points}>
        {p.points.map((x) => (
          <li key={x}>
            <svg aria-hidden="true" viewBox="0 0 100 110" width="16" height="18">
              <use href={`#${lit.pearl}`} />
            </svg>
            {x}
          </li>
        ))}
      </ul>
      {p.children}
      <Stores links={HOST_STORES[p.name]} className={s.stores} />
    </div>
  );
}
