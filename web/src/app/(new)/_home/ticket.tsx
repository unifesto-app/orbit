import { Stores } from "../../(home)/stores";
import { Tickets } from "../_phone/phone";
import { Section } from "../_shell/section";
import s from "./ticket.module.css";

// Your ticket lives in your pocket: the app's ticket, open on a phone that folds, with the one real thing on it, the QR
// for heyorbit.in/app. A phone gets the stores and no "Scan", as it is the phone. #app is where every "Get the app" goes.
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
      <div className={s.pocket}>
        <Tickets label="Your tickets in the Orbit app, with a QR code that opens it" />
      </div>
    </Section>
  );
}
