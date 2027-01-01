import { bookAction } from "@orbit/contract";
import { from21 } from "../../(home)/age";
import { now } from "../../(home)/event/[slug]/event";
import { JsonLd } from "../../(home)/event/[slug]/meta";
import { statusOf } from "../../(home)/event/[slug]/status";
import glass from "../_shell/glass.module.css";
import { Bar } from "./bar";
import { Body } from "./body";
import { Clock } from "./clock";
import { eventPage } from "./data";
import { Down } from "./down";
import { Hero } from "./hero";
import { Mine } from "./mine";
import { dayOf, factsOf, moreDates, nextDate, tick, ticketOf, waitFor, whenLine } from "./rules";
import { Book, BUY, Ticket } from "./ticket";

/** An event's page (docs/design/website/event/): when it is, the ticket, then whatever the host has said of it. Every word
 * and number is of this request, and Clock asks again when one of them changes. `found`: whether search may find it here. */
export async function EventPage({ slug, found }: { slug: string; found: boolean }) {
  const read = await eventPage(slug);
  const at = now();
  // Couldn't read it: the message is the page's h1, and Try again opens the same address. It tries again itself each
  // minute, as an open page may have met this on a refresh of its own.
  if (!read)
    return (
      <Down title="This event can’t load right now" line="Try again in a minute.">
        <a href="" className={`${glass.btn} ${glass.bright}`}>
          Try again
        </a>
        <Clock at={at + 60_000} now={at} />
      </Down>
    );
  const { e, hostEvents } = read;
  const day = dayOf(e, at);
  const ticket = ticketOf(e, at);
  const facts = factsOf(e, at);
  const next = nextDate(e, hostEvents, at);
  const { status } = statusOf(e, at);
  const waiting = ticket?.act.kind === "waitlist";
  return (
    <Mine key={e.id} eventId={e.id} first={ticket?.picked ?? null} open={ticket?.picks.filter((p) => !p.off).map((p) => p.id) ?? []} waiting={waiting} {...waitFor(e, at)}>
      {found && e.visibility === "public" && <JsonLd e={e} open={bookAction(status, false).can} />}
      <Clock at={tick(e, at, next?.at)} now={at} />
      <Hero e={e} day={day} over={!ticket} />
      <Ticket e={e} ticket={ticket} facts={facts.ticket} spare={facts.about.find((f) => f.moves) ?? null} next={next} />
      <Body e={e} now={at} ended={day.moment === "ended"} cancelled={day.moment === "cancelled"} facts={facts} dates={moreDates(e, hostEvents, at)} full={waiting ? moreDates(e, hostEvents, at, true) : null} />
      {ticket && (waiting || ticket.act.kind === "book") && (
        <Bar key={`${ticket.act.kind} ${ticket.picks.length > 0}`} id={BUY} picks={ticket.picks} big={ticket.big} when={whenLine(day)} waiting={waiting} {...from21(e)}>
          <Book e={e} ticket={ticket} tint="bright" />
        </Bar>
      )}
    </Mine>
  );
}
