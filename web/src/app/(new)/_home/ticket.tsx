import { qr, qrPath } from "@orbit/contract";
import { Stores } from "../../(home)/stores";
import { SITE } from "../../site";
import { Section } from "../_shell/section";
import duo from "./duo.webp";
import s from "./ticket.module.css";

// Your ticket lives in your pocket: the app's ticket, open on a phone that folds, with the one real thing on it, the QR
// for heyorbit.in/app. A phone gets the stores and no "Scan", as it is the phone. #app is where every "Get the app" goes.
const MODULES = qr(`${SITE}/app`);

export function Ticket() {
  return (
    <Section tone="ww" id="app" aria-labelledby="app-title" className={s.section}>
      <div className={s.words}>
        <h2 id="app-title">
          Your ticket lives <br />
          in your pocket
        </h2>
        <p>Book here or in the app, and show the QR at the door.</p>
        <p className={s.scan}>Scan the ticket to get the app</p>
        <Stores className={s.stores} />
      </div>
      <div className={s.duo}>
        {/* A picture of the app: its sizes are the app's, shrunk whole (--u), so they're not the page's eight */}
        <div role="img" aria-label="Your tickets in the Orbit app, with a QR code that opens it" className={s.screen}>
          <span className={s.title}>Your tickets</span>
          <span className={`${s.row} ${s.sat}`}>
            <b>Sat</b>
            <span className={s.name}>Pottery Wheel for Beginners</span>
            <small>1 seat</small>
          </span>
          <span className={`${s.row} ${s.sun}`}>
            <b>Sun</b>
            <span className={s.name}>Sunday Fives Cup</span>
            <small>5 seats</small>
          </span>
          <span className={s.open}>
            <span className={s.event}>Late Laughs: open mic</span>
            <span className={s.facts}>
              <span>
                <b>Tonight 9 PM</b>
                <small>The Courtyard</small>
              </span>
              <span>
                <b>2 seats</b>
                <small>Early bird</small>
              </span>
            </span>
            <svg viewBox={`0 0 ${MODULES.length} ${MODULES.length}`} shapeRendering="crispEdges">
              <path d={qrPath(MODULES)} />
            </svg>
          </span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={duo.src} alt="" width={787} height={1097} loading="lazy" />
      </div>
    </Section>
  );
}
