import type { Metadata } from "next";
import { now } from "../../../(home)/event/[slug]/event";
import { Frame } from "../../../(new)/_ticket/frame";
import { GetTheApp, TryAgain, Words } from "../../../(new)/_ticket/nothing";
import { keepsTickets, readJust, readTicket, signedIn } from "../../../(new)/_ticket/read";
import { Forget, Ticket } from "../../../(new)/_ticket/ticket";
import { Waiting } from "../../../(new)/_ticket/waiting";
import { DOWN, GONE } from "../../../(new)/_ticket/words";

// A ticket's own page, heyorbit.in/t/<link> (docs/design/website/ticket/), the link a booking on the web lands on. Whoever has
// the link has the ticket, so the page stays out of search, sends no referrer (next.config.ts says both first), and shares the
// event, never this link. Its parts are in (new)/_ticket, and the frame is _shell/plain.tsx.

export const metadata: Metadata = { title: "Your ticket", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function TicketScreen({ params }: PageProps<"/t/[link]">) {
  return (
    <Frame waiting={<Waiting />}>
      <Read params={params} />
    </Frame>
  );
}

async function Read({ params }: Pick<PageProps<"/t/[link]">, "params">) {
  const { link } = await params;
  const [ticket, just, mine] = await Promise.all([readTicket(link), readJust(), signedIn()]);
  if (!ticket)
    return (
      <Words {...DOWN}>
        <TryAgain href={`/t/${encodeURIComponent(link)}`} />
      </Words>
    );
  if (ticket === "gone")
    return (
      <Words {...GONE}>
        <GetTheApp />
        <Forget link={link} />
      </Words>
    );
  return <Ticket link={link} ticket={ticket} now={now()} just={just} signedIn={mine} keeps={keepsTickets()} />;
}
