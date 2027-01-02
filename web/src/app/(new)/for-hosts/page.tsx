import { qr, qrPath } from "@orbit/contract";
import type { Metadata } from "next";
import { Stores } from "../../(home)/stores";
import { HOST_STORES, OPEN_GRAPH, SITE, X_HANDLE } from "../../site";
import c from "../_company/page.module.css";
import eventPartner from "../_for-hosts/event-partner.webp";
import s from "../_for-hosts/for-hosts.module.css";
import playPartner from "../_for-hosts/play-partner.webp";
import { Sum } from "../_for-hosts/sum";
import jams from "../_home/hosting-jams.webp";
import jamsM from "../_home/hosting-jams-m.avif";
import { Day, Night } from "../_phone/phone";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";

// heyorbit.in/for-hosts (docs/design/website/company/, for-hosts-*): what a host would make opens the page, then the two
// host apps and how to start. Home's doors and the two QR codes open it at #ep and #pp.
const DESCRIPTION = "List it once, and people looking for something to do find it, book it and turn up with a QR.";
export const metadata: Metadata = {
  title: "For hosts",
  description: DESCRIPTION,
  alternates: { canonical: "/for-hosts" },
  openGraph: { ...OPEN_GRAPH, url: "/for-hosts", title: "For hosts · Orbit", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "For hosts · Orbit", description: DESCRIPTION },
};

type Name = keyof typeof HOST_STORES;

const WAYS: { title: string; app: Name; steps: [string, string][] }[] = [
  {
    title: "With an event",
    app: "Event Partner",
    steps: [
      ["Send an Event Request", "Your details and your first event, from Event Partner"],
      ["Orbit checks it", "That it’s real, and in the right category"],
      ["Go live", "Your event shows on Orbit and tickets go on sale"],
    ],
  },
  {
    title: "With a place",
    app: "Play Partner",
    steps: [
      ["Tell us about it", "Its name, kind and city, from Play Partner. No event needed"],
      ["Orbit checks it", "That it’s real, and in the right category"],
      ["Open your hours", "Add your pitches, courts or stations, and people can book"],
    ],
  },
];

export default function ForHosts() {
  return (
    <Section tone="ww" className={c.page}>
      <div className={s.top}>
        <div className={s.head}>
          <h1>Put it on Orbit</h1>
          <p className={s.jumps}>
            <a href="#ep" className={`${glass.btn} ${glass.bright}`}>
              I run events
            </a>
            <a href="#pp" className={`${glass.btn} ${glass.clear}`}>
              I run a place
            </a>
          </p>
        </div>
        <div className={s.sum}>
          <Sum />
        </div>
        <picture className={`${c.photo} ${s.photo}`}>
          <source srcSet={jamsM.src} type="image/avif" />
          <img src={jams.src} alt="" width={1200} height={900} fetchPriority="high" />
        </picture>
        <p className={s.what}>
          Shows, gigs, meetups, runs, fests, hackathons, turfs and gaming zones. List it once, and people looking for something to do find it, book it and
          turn up with a QR.
        </p>
      </div>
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
          "Your door team scans people in, on their own phones",
        ]}
        example="An example night"
      >
        <Night />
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
        example="An example day"
      >
        <Day />
      </App>
      <section aria-labelledby="how" className={s.how}>
        <h2 id="how">How you start</h2>
        {WAYS.map(({ title, app, steps }) => (
          <div key={title} className={s.way}>
            <h3>{title}</h3>
            <ol role="list">
              {steps.map(([name, line]) => (
                <li key={name}>
                  <span>{name}</span>
                  <p>{line}</p>
                </li>
              ))}
            </ol>
            <Stores links={HOST_STORES[app]} className={s.stores} />
          </div>
        ))}
      </section>
    </Section>
  );
}

// One host app: its icon, name and what it's for, then the phone, what it does and where to get it. On a phone they come
// in that order; else the phone stands beside the rest.
function App(p: { id: "ep" | "pp"; icon: string; name: Name; line: string; points: string[]; example: string; children: React.ReactNode }) {
  return (
    <section id={p.id} aria-labelledby={`${p.id}-name`} className={s.app}>
      <div className={s.name}>
        <p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.icon} alt="" width={72} height={72} />
        </p>
        <h2 id={`${p.id}-name`}>{p.name}</h2>
        <p className={s.line}>{p.line}</p>
      </div>
      <figure className={s.phone}>
        {p.children}
        <figcaption>{p.example}</figcaption>
      </figure>
      <div className={s.does}>
        <ul role="list">
          {p.points.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <div className={s.get}>
          <Code to={p.id} name={p.name} />
          <Stores links={HOST_STORES[p.name]} className={s.stores} />
        </div>
      </div>
    </section>
  );
}

// This page on your phone, at the app's own part, where its badges are. Dark on light with a quiet border of four modules,
// for scanners that won't read a light code on dark.
function Code({ to, name }: { to: string; name: Name }) {
  const code = qr(`${SITE}/for-hosts#${to}`);
  return (
    <svg role="img" aria-label={`QR code that opens this page at ${name} on your phone`} viewBox={`-4 -4 ${code.length + 8} ${code.length + 8}`} shapeRendering="crispEdges" className={s.code}>
      <path d={qrPath(code)} />
    </svg>
  );
}
