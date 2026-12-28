import { formatPrice, type LinkedTicket, qr, qrPath } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { calendarLink, day, directions, oneDay, runtime, timeUp } from "../../../format";
import { Icon, Verified } from "../../../icons";
import { Band } from "../../../(home)/band";
import { Disc, Fact } from "../../../(home)/detail";
import { Figures } from "../../../(home)/figures";
import { Share } from "../../../(home)/event/[slug]/share";
import s from "./ticket.module.css";
import { ticket } from "./ticket";

// A ticket's own page, heyorbit.in/t/<link> (plan F51 W26; Ticket boards, Take 1 and states 10 to 12, 16 Dec 2026), the
// link a booking on the web lands on: the band with the event, its host and the ticket's status, then the Pearl ticket
// (the QR, how many it admits, the code to type at the gate, what was bought, a hackathon team's name) beside the host's newest word, when and
// where, and what can be done with it. Whoever has the link has the ticket, so the page stays out of search, sends no
// referrer, and its Share shares the event, never this link. Every amount and time is .num (numbers.test.ts).

export const metadata: Metadata = { title: "Your ticket", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function TicketScreen({ params }: PageProps<"/t/[link]">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <TicketPage params={params} />
    </Suspense>
  );
}

async function TicketPage({ params }: { params: PageProps<"/t/[link]">["params"] }) {
  const { link } = await params;
  const tk = await ticket(link);
  if (!tk)
    return (
      <Gone title="Your ticket can’t load right now" line="Try again in a minute.">
        {/* The same address again, loaded whole, so the server reads the ticket afresh */}
        <a href={`/t/${link}`} className={`button ${s.act}`}>
          Try again
        </a>
      </Gone>
    );
  if (tk === "gone")
    return (
      <Gone title="This ticket link doesn’t work" line="It may have been cancelled, or the link was cut short. Your tickets are in the Orbit app when you sign in.">
        <a href="/app" className={`button ${s.act}`}>
          Get the app
        </a>
      </Gone>
    );
  const e = tk.event;
  // Everyone on it is in: the QR fades and says it's used. Partly in keeps it sharp and the status Booked (call 9).
  const allIn = tk.admitted >= tk.quantity;
  const online = tk.onlineLink && /^https:\/\//i.test(tk.onlineLink) ? tk.onlineLink : null;
  const share = <Share title={e.title} path={`/event/${e.slug}`} className={`button ${s.round}`} noteClassName={s.line} />;
  return (
    <>
      <Band title={<Link href={`/event/${e.slug}`}>{e.title}</Link>} className={s.band}>
        <p className={s.by}>
          by{" "}
          {e.visibility === "public" ? (
            <Link href={`/h/${e.host.slug}`} className={s.link}>
              {e.host.name}
            </Link>
          ) : (
            e.host.name
          )}
          {e.host.verified && <Verified size={20} />}
        </p>
        <div className={s.state}>
          <p className={s.status}>{allIn ? "Checked in" : "Booked"}</p>
          <div className={`${s.rounds} ${s.phone}`}>{share}</div>
        </div>
      </Band>

      <div className={s.tk}>
        <section aria-label="Your ticket" className={s.pearl}>
          <Qr value={tk.qr} used={allIn} />
          <div className={s.row}>
            <span className={`num ${s.admits}`}>{tk.admitted > 0 ? `${tk.admitted} of ${tk.quantity} in` : `Admits ${tk.quantity}`}</span>
            <span className={`num ${s.code}`} aria-label={`Ticket code ${[...tk.code].join(" ")}`}>
              {tk.code.slice(0, 4)} {tk.code.slice(4)}
            </span>
          </div>
          <p className={s.hint}>{allIn ? "Everyone on this ticket is in" : "Type the code at the gate if the QR won’t scan"}</p>
          <div aria-hidden="true" className={s.tear} />
          <div className={s.row}>
            <span className={s.type}>
              {tk.ticketType.name} {tk.teamName ? `· ${tk.teamName}` : `× ${tk.quantity}`}
            </span>
            {tk.paidPaise !== null && <span className={`num ${s.paid}`}>{formatPrice(tk.paidPaise)} · paid</span>}
          </div>
        </section>

        <div className={s.rest}>
          {!!tk.teamOpen && (
            <Fact
              value={<Figures text={tk.teamOpen === 1 ? "1 seat open on your team" : `${tk.teamOpen} seats open on your team`} />}
              label="Invite teammates from your ticket in the Orbit app"
            />
          )}
          {tk.hostSays && <HostSays host={e.host} says={tk.hostSays} />}
          <div className={s.facts}>
            <Fact
              big
              value={timeUp(e.startsAt)}
              label={`${day(e.startsAt)} · ${oneDay(e.startsAt, e.endsAt) ? `runs ${runtime(e.startsAt, e.endsAt)}` : `until ${day(e.endsAt)}, ${timeUp(e.endsAt)}`}`}
            />
            <Fact value={e.place?.venue ?? "Online"} label={e.place?.address} />
          </div>
          <div className={s.rounds}>
            <a className={`button ${s.pill}`} href={calendarLink(e)} target="_blank" rel="noopener noreferrer">
              Add to calendar
              <Icon name="external" size={16} />
            </a>
            {e.place && (
              <a className={`button ${s.pill}`} href={directions(e.place)} target="_blank" rel="noopener noreferrer">
                Directions
                <Icon name="external" size={16} />
              </a>
            )}
            {online && (
              <a className={`button ${s.pill}`} href={online} target="_blank" rel="noopener noreferrer">
                Join online
                <Icon name="external" size={16} />
              </a>
            )}
            <span className={s.desk}>{share}</span>
          </div>
          <div className={s.notes}>
            <p>This link is your ticket. Anyone who has it can get in, so keep it to yourself.</p>
            <p>
              It’s in the Orbit app too when you sign in to the account that booked it. <a href="/app">Get the app</a>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

// No ticket to show: the message is the band's h1, a line under it and one glass button (states 11 and 12).
function Gone({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <>
      <Band title={title} className={s.gone}>
        <p className={s.say}>{line}</p>
        <div className={s.then}>{children}</div>
      </Band>
      <div aria-hidden="true" className={s.after} />
    </>
  );
}

// The QR, Charcoal on Pearl, with the standard's four modules of quiet zone so any scanner reads it (call 10: the board
// drew 3). Once everyone is in it fades to 16%.
function Qr({ value, used }: { value: string; used: boolean }) {
  const m = qr(value);
  return (
    <svg
      role="img"
      aria-label={used ? "Ticket QR code, used" : "Ticket QR code"}
      viewBox={`-4 -4 ${m.length + 8} ${m.length + 8}`}
      shapeRendering="crispEdges"
      className={used ? `${s.qr} ${s.used}` : s.qr}
    >
      <path d={qrPath(m)} />
    </svg>
  );
}

// The host's newest word to ticket holders, as their Ink bubble.
function HostSays({ host, says }: { host: LinkedTicket["event"]["host"]; says: NonNullable<LinkedTicket["hostSays"]> }) {
  return (
    <div className={s.says}>
      {host.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={host.logo} alt="" width={44} height={44} className={s.mark} />
      ) : (
        <Disc name={host.name} size={44} />
      )}
      <div className={s.words}>
        <p className={s.bubble}>{says.text}</p>
        <span className={s.said}>
          {host.name} · {day(says.at)}, {timeUp(says.at)}
        </span>
      </div>
    </div>
  );
}
