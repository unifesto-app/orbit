import { Section } from "../_shell/section";
import { Skin } from "../_shell/skin";
import s from "./banner.module.css";
import { citySays } from "./banners";
import { homeNext } from "./data";
import { daysUnder21 } from "./rules";
import { TicketBanner } from "./ticket-banner";
import { YourBanner } from "./your-banner";

// The top of Home: Orbit's line on Indigo, and over it, for whoever it fits, the first of today's ticket (TicketBanner), a
// host they follow, a kind they picked or their city (YourBanner). One box for them all, as tall as the ticket's (the
// owner's third answer), and each with its own look for the navbar over it.
export async function Banner() {
  const { week, now } = await homeNext();
  const cities = citySays(week ?? [], now);
  const under = citySays(daysUnder21(week ?? []), now);
  const young = Object.fromEntries(Object.entries(under).filter(([city, x]) => JSON.stringify(x) !== JSON.stringify(cities[city])));
  return (
    <Section tone={null} aria-label="Orbit" className={s.banner}>
      <h2 className={`res ${s.line}`}>
        there’s more to life <br />
        beyond the usual
      </h2>
      <YourBanner cities={cities} young={young} />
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
