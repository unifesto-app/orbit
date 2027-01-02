import { qr, qrPath } from "@orbit/contract";
import type { Metadata } from "next";
import { Stores } from "../../(home)/stores";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../site";
import s from "../_app/app.module.css";
import { Push } from "../_app/push";
import c from "../_company/page.module.css";
import { Chat, Lock, Tickets } from "../_phone/phone";
import { Section } from "../_shell/section";

// heyorbit.in/app on a computer or a tablet (docs/design/website/company/, app-*): the QR, both stores, and three things
// only the app does. A phone never gets here: proxy.ts sends it to the app or its store first.
// Each of the three is true of the app in both stores, or this page isn't live (README, "Rules for the company pages").
const TITLE = "Get the app";
const DESCRIPTION = "Orbit on the App Store and Google Play: scan the QR with your phone.";
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/app" },
  openGraph: { ...OPEN_GRAPH, url: "/app", title: `${TITLE} · Orbit`, description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: `${TITLE} · Orbit`, description: DESCRIPTION },
};

const CODE = qr(`${SITE}/app`);

const THINGS = [
  ["Opens with no signal", "Your QR stays on the phone, so a basement club is no trouble.", <Tickets key="t" label="Your tickets in the Orbit app: tonight’s is open, with its QR" />],
  [
    "Buzzes when it matters",
    "A seat frees up, or a host you follow has a new event.",
    <Push key="p">
      <Lock />
    </Push>,
  ],
  ["Passes a seat on", "Send a friend a link, and they get a QR of their own.", <Chat key="c" />],
] as const;

export default function App() {
  return (
    <Section tone="ww" className={c.page}>
      <h1 data-small="">Three things only the app does</h1>
      <div className={s.get}>
        {/* Dark on light with a quiet border of four modules, for scanners that won't read a light code on dark */}
        <svg role="img" aria-label="QR code that opens the Orbit app on your phone" viewBox={`-4 -4 ${CODE.length + 8} ${CODE.length + 8}`} shapeRendering="crispEdges" className={s.code}>
          <path d={qrPath(CODE)} />
        </svg>
        <div>
          <p className={s.point}>Point your phone’s camera here</p>
          <Stores className={s.stores} />
        </div>
      </div>
      {/* On a tablet it goes sideways, so the keyboard can move it too */}
      <ul role="list" tabIndex={0} aria-label="Three things only the app does" className={s.things}>
        {THINGS.map(([title, line, phone]) => (
          <li key={title}>
            {phone}
            <h2>{title}</h2>
            <p>{line}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
