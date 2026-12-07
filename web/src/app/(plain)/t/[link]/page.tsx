import { formatPrice, type LinkedTicket, qr, qrPath } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Art } from "../../../cards";
import { calendarLink, directions, initials, oneDay, runtime, when } from "../../../format";
import ev from "../../../(site)/event/[slug]/event.module.css";
import { Share } from "../../../(site)/event/[slug]/share";
import s from "./ticket.module.css";
import { ticket } from "./ticket";

// A ticket's own page, heyorbit.in/t/<link> (heyorbit.in redesign, 7 Dec 2026: the Ticket artboard; P12.4), the link a
// booking on the web lands on: the event, the QR with how many it admits and the code to type at the gate, the host's
// newest word, the facts, and what can be done with it. Whoever has the link has the ticket, so the page stays out of
// search, sends no referrer, and its Share shares the event, never this link. Taken for the one-PR build (7 Dec): only
// what the API has, so no holder name, booking number, WhatsApp group or refund ask (none has an API yet).

export const metadata: Metadata = { title: "Your ticket", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function TicketScreen({ params }: PageProps<"/t/[link]">) {
  return (
    <div className={s.page}>
      <Suspense fallback={<div className={ev.space} />}>
        <TicketPage params={params} />
      </Suspense>
    </div>
  );
}

async function TicketPage({ params }: { params: PageProps<"/t/[link]">["params"] }) {
  const tk = await ticket((await params).link);
  if (!tk) return <p className={ev.note}>Your ticket can’t load right now. Try again in a minute.</p>;
  if (tk === "gone")
    return (
      <div className={s.gone}>
        <h1>This ticket link doesn’t work</h1>
        <p>
          It may have been cancelled, or the link was cut short. Your tickets are in the Orbit app when you sign in.{" "}
          <Link href="/app" prefetch={false}>
            Get the app
          </Link>
        </p>
      </div>
    );
  const e = tk.event;
  const online = tk.onlineLink && /^https:\/\//i.test(tk.onlineLink) ? tk.onlineLink : null;
  return (
    <div className={s.tk}>
      <Link href={`/event/${e.slug}`} className={s.ev}>
        <Art e={e} alt="" className={s.thumb} />
        <div className={ev.fact}>
          <h1>{e.title}</h1>
          <span className={ev.label}>{e.host.name}</span>
        </div>
      </Link>

      <section className={s.gate} aria-label="Your ticket">
        <Qr value={tk.qr} />
        <span className={s.admits}>Admits {tk.quantity}</span>
        <span className={s.code} aria-label={`Ticket code ${[...tk.code].join(" ")}`}>
          {tk.code.slice(0, 4)} {tk.code.slice(4)}
        </span>
        <span className={s.hint}>Type this at the gate if the QR won’t scan</span>
      </section>

      <div className={s.rest}>
        {tk.hostSays && <HostSays host={e.host} says={tk.hostSays} />}
        <div className={s.facts}>
          <Fact value={when(e.startsAt)} label={oneDay(e.startsAt, e.endsAt) ? `runs ${runtime(e.startsAt, e.endsAt)}` : `until ${when(e.endsAt)}`} />
          <Fact value={e.place?.venue ?? "Online"} label={e.place?.address} />
          <Fact value={`${tk.ticketType.name} × ${tk.quantity}`} label="Ticket" />
          {tk.paidPaise !== null && <Fact value={formatPrice(tk.paidPaise)} label="Paid" />}
        </div>
        <div className={s.pills}>
          <a className={`button ${s.sm}`} href={calendarLink(e)} target="_blank" rel="noopener noreferrer">
            Add to calendar
          </a>
          {e.place && (
            <a className={`button ${s.sm}`} href={directions(e.place)} target="_blank" rel="noopener noreferrer">
              Directions
            </a>
          )}
          {online && (
            <a className={`button ${s.sm}`} href={online} target="_blank" rel="noopener noreferrer">
              Join online
            </a>
          )}
          <Share title={e.title} path={`/event/${e.slug}`} className={`button ${s.sm}`} noteClassName={ev.line} label="Share" />
        </div>
        <div className={s.notes}>
          <p>This link is your ticket. Anyone who has it can get in, so keep it to yourself.</p>
          <p>
            It’s in the Orbit app too when you sign in to the account that booked it.{" "}
            <Link href="/app" prefetch={false}>
              Get the app
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

// The QR on a Stone plate, with the standard's four modules of quiet zone so any scanner reads it.
function Qr({ value }: { value: string }) {
  const m = qr(value);
  const box = `-4 -4 ${m.length + 8} ${m.length + 8}`;
  return (
    <div className={s.plate}>
      <svg role="img" aria-label="Ticket QR code" viewBox={box} shapeRendering="crispEdges">
        <path d={qrPath(m)} />
      </svg>
    </div>
  );
}

// The host's newest word to ticket holders, as their bubble.
function HostSays({ host, says }: { host: LinkedTicket["event"]["host"]; says: NonNullable<LinkedTicket["hostSays"]> }) {
  return (
    <div className={s.says}>
      {host.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={host.logo} alt="" width={40} height={40} className={s.mark} />
      ) : (
        <span aria-hidden="true" className={s.mark}>
          {initials(host.name)}
        </span>
      )}
      <span className={s.bubbleSide}>
        <p className={s.bubble}>{says.text}</p>
        <span className={s.said}>
          {host.name} · {when(says.at)}
        </span>
      </span>
    </div>
  );
}

function Fact({ value, label }: { value: string; label?: string }) {
  return (
    <span className={ev.fact}>
      <span className={ev.value}>{value}</span>
      {label && <span className={ev.label}>{label}</span>}
    </span>
  );
}
