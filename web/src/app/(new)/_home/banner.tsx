import { Section } from "../_shell/section";
import { Skin } from "../_shell/skin";
import s from "./banner.module.css";
import { TicketBanner } from "./ticket-banner";

// The top of Home: Orbit's line on Indigo, or today's ticket for whoever holds one (TicketBanner). One box for both, as
// tall as the ticket's (the owner's third answer), and each with its own look for the navbar over it.
export function Banner() {
  return (
    <Section tone={null} aria-label="Orbit" className={s.banner}>
      <h2 className={`res ${s.line}`}>
        there’s more to life <br />
        beyond the usual
      </h2>
      <TicketBanner />
      <div className={s.overLine}>
        <Skin tone="ww" />
      </div>
      <div className={s.overTicket}>
        <Skin tone="kk" />
      </div>
    </Section>
  );
}
