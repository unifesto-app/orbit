import { type Me, type MyTickets, oldEnough, refundLine } from "@orbit/contract";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ask, isOut } from "../../../../../account";
import { isId } from "../../../../../session";
import { event, now } from "../../../../(home)/event/[slug]/event";
import { Book } from "../../../../(new)/_book/book";
import { feesOf } from "../../../../(new)/_book/fee";
import { placeOf, shutOf, whenOf } from "../../../../(new)/_book/rules";
import { Down, Frame, Loading } from "../../../../(new)/_book/states";
import { bookOf, heldOf } from "../../../../(new)/_book/tiers";
import { eventPage } from "../../../../(new)/_event/data";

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
  const fees = feesOf(e);
  // Without its fees a paid ticket has no total to show, and one is never guessed
  if (!me.ok || (!fees && e.tiers.some((t) => t.pricePaise > 0))) return <Down slug={at} here={here} />;
  const { open, tiers } = bookOf(e, now(), mine && !isOut(mine) && mine.ok ? heldOf(mine.data, e.id) : {});
  // Too young for an 18+ or 21+ event, as the API would refuse it
  const young = !!e.minAge && !oldEnough(me.data.dob, e.minAge, now());
  const none = tiers.every((t) => t.off && !t.held);
  const shut = open && !young && !none ? null : shutOf(e, (await eventPage(slug))?.hostEvents ?? [], { young, none }, now());
  const { id, name, email, phone } = me.data;
  return (
    <Frame event={e} tall={!!shut}>
      <Book
        key={id}
        e={{ id: e.id, slug: e.slug, title: e.title, when: whenOf(e, now()), where: placeOf(e), photo: e.wide, poster: e.poster, tone: e.tone }}
        tiers={tiers}
        me={{ id, name, email, phone }}
        fees={fees}
        aged={e.minAge}
        askNames={!!e.askNames}
        questions={e.questions ?? []}
        coupons={!!e.coupons}
        host={e.host.name}
        refunds={refundLine(e, e.host.name, now())}
        shut={shut}
        want={want}
      />
    </Frame>
  );
}
