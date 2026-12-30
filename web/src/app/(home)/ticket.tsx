import { qr, qrPath } from "@orbit/contract";
import { role } from "@orbit/tokens";
import { SITE } from "../site";
import { lit } from "./defs";
import { Stores } from "./stores";
import s from "./ticket.module.css";

// Your ticket lives in the app (Take 3 and Mobile boards, approved 10 Dec 2026): the ticket art beside the line, the QR
// and both stores, as the official App Store and Google Play badges (W14, 11 Dec 2026). The words come first, so they
// lead when the row wraps. A phone gets the line, the art, then the badges side by side, and no QR (it is the phone).
// The stores show before they're live (owner, 7 Dec 2026). The ticket names no date or neighbourhood (owner, Q11,
// 10 Dec 2026).

const SHADOW = role.shadow; // the ticket's shadow
const shades = { "--shadow": SHADOW } as React.CSSProperties;

// The QR for heyorbit.in/app as one path, Charcoal on a Stone card that is its four-module quiet zone (as on today's
// Home), for scanners that won't read a light code on dark.
const QUIET = 4;
const MODULES = qr(`${SITE}/app`);
const QR_BOX = `${-QUIET} ${-QUIET} ${MODULES.length + 2 * QUIET} ${MODULES.length + 2 * QUIET}`;
const QR_PATH = qrPath(MODULES);

// On the ticket the same code, dark on Pearl, with the board's one-module margin.
const TICKET_BOX = `-1 -1 ${MODULES.length + 2} ${MODULES.length + 2}`;

// `page`: the whole of heyorbit.in/app on a computer, so the line is the page's h1. `moved`: Home's copy, which steps out
// of the page for the Duo's section when the scroll scene runs (hero.tsx; ticket.module.css).
export function Ticket({ page = false, moved = false }: { page?: boolean; moved?: boolean }) {
  return (
    <section id="app" aria-labelledby="app-title" className={moved ? `${s.section} ${s.moved}` : s.section}>
      <Words H={page ? "h1" : "h2"} id="app-title" />
      <Art />
    </section>
  );
}

// The words, the QR and the stores.
export function Words({ H = "h2", id }: { H?: "h1" | "h2"; id?: string }) {
  return (
    <div className={s.words}>
      <H id={id}>Your ticket lives in the app</H>
      <p>Book here or in the app, and show the QR at the door.</p>
      <div className={s.get}>
        <figure className={s.qr}>
          <svg role="img" aria-label="QR code that opens the Orbit app" viewBox={QR_BOX} width={112} height={112} shapeRendering="crispEdges">
            <path d={QR_PATH} />
          </svg>
          <figcaption>Scan to get the app</figcaption>
        </figure>
        <Stores className={s.stores} />
      </div>
    </div>
  );
}

// The ticket and what orbits it; on Home's desktop, the shut Duo's cover.
export function Art() {
  return (
    <div className={s.art} style={shades}>
      <svg aria-hidden="true" viewBox="0 0 544 720" className={s.layer}>
        <ellipse cx="272" cy="360" rx="250" ry="80" transform="rotate(-20 272 360)" />
        <ellipse cx="272" cy="350" rx="210" ry="64" transform="rotate(30 272 350)" />
        <use href={`#${lit.pearl}`} x="12" y="382" width="60" height="66" />
      </svg>
      <div role="img" aria-label="A ticket in the Orbit app: Late Laughs open mic, Saturday, 8 PM, admit 1" className={s.ticket} data-tone="light">
        <div aria-hidden="true">
          <div className={s.poster}>
            <svg viewBox="0 0 100 110" className={s.posterHeart}>
              <use href={`#${lit.heart}`} />
            </svg>
            <span className={s.res}>laughs</span>
          </div>
          <div className={s.name}>Late Laughs: open mic</div>
          <div className={s.when}>
            <span className={`num ${s.day}`}>Sat</span>
            <div>
              <div className={`num ${s.time}`}>8 PM</div>
              <div className={s.small}>The Attic</div>
            </div>
          </div>
          <div className={s.tear}>
            <span />
            <span />
          </div>
          <div className={s.admit}>
            <svg viewBox={TICKET_BOX} width={112} height={112} shapeRendering="crispEdges">
              <path d={QR_PATH} />
            </svg>
            <div>
              <b>
                Admit <span className="num">1</span>
              </b>
              <div className={s.small}>
                Doors <span className="num">7:30 PM</span>
              </div>
              <div className={s.small}>
                <span className="num">₹299</span> · paid
              </div>
            </div>
          </div>
        </div>
      </div>
      <svg aria-hidden="true" viewBox="0 0 544 720" className={`${s.layer} ${s.heartDesk}`}>
        <use href={`#${lit.heart}`} x="415" y="282" width="110" height="121" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 100 110" className={s.heartPhone}>
        <use href={`#${lit.heart}`} />
      </svg>
      <span aria-hidden="true" className={s.soon}>
        see you soon
      </span>
    </div>
  );
}
