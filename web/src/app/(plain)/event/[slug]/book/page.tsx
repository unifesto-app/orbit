import type { Me, MyTickets } from "@orbit/contract";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ask, isOut } from "../../../../../account";
import { isId } from "../../../../../session";
import { event, now } from "../../../../(home)/event/[slug]/event";
import { Book } from "../../../../(new)/_book/book";
import { readingOf } from "../../../../(new)/_book/rules";
import { Down, Frame, Loading } from "../../../../(new)/_book/states";
import { upcoming } from "../../../../(new)/_event/data";

// Booking an event, /event/<slug>/book (docs/design/website/book/), signed in: proxy.ts sends a signed-out visitor to sign in
// and back. Its parts are in (new)/_book, and the frame is _shell/plain.tsx, as sign-in's.

export const metadata: Metadata = { title: "Book", robots: { index: false, follow: false } };

export default function BookScreen({ params, searchParams }: PageProps<"/event/[slug]/book">) {
  return (
    <Suspense fallback={<Loading />}>
      <Read params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Read({ params, searchParams }: Pick<PageProps<"/event/[slug]/book">, "params" | "searchParams">) {
  const { slug } = await params;
  // The ticket type picked on the event's page; only an id goes on
  const { ticket } = await searchParams;
  const want = typeof ticket === "string" && isId(ticket) ? ticket : undefined;
  const at = encodeURIComponent(slug);
  const here = `/event/${at}/book${want ? `?ticket=${want}` : ""}`;
  const e = await event(slug);
  if (!e) return <Down slug={at} here={here} />;
  // Their tickets beside who they are: a type they have reads "Already yours". Unread, the page is as for anyone, and the
  // API's "booked" still says so on Pay.
  const [me, mine] = await Promise.all([ask<Me>("GET", "/me"), ask<MyTickets>("GET", "/me/tickets").catch(() => null)]);
  if (!me || isOut(me)) redirect(`/login?next=${encodeURIComponent(here)}`);
  if (!me.ok) return <Down slug={at} here={here} />;
  const tickets = mine && !isOut(mine) && mine.ok ? mine.data : null;
  const reading = await readingOf(e, me.data.dob, tickets, () => (e.visibility === "public" ? upcoming(e.host.slug) : Promise.resolve([])), now());
  if (!reading) return <Down slug={at} here={here} />;
  const { id, name, email, phone } = me.data;
  return (
    <Frame event={e} tall={!!reading.shut}>
      <Book key={id} reading={reading} me={{ id, name, email, phone }} want={want} />
    </Frame>
  );
}
