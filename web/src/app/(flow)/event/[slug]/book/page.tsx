import { type Me, type MyTickets, oldEnough, refundLine, tooYoungSays } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ask, isOut } from "../../../../../account";
import { isId } from "../../../../../session";
import { day, timeUp } from "../../../../format";
import { Band } from "../../../../(home)/band";
import { Figures } from "../../../../(home)/figures";
import { event, now } from "../../../../(home)/event/[slug]/event";
import { Book } from "./book";
import s from "./book.module.css";
import { feesOf } from "./fee";
import { bookOf, heldOf } from "./tiers";

// Booking an event on the web, /event/<slug>/book (plan F51 W27; Book boards, Take 1 and states 1, 8 and 9, 16 Dec
// 2026), signed in (proxy.ts sends a signed-out visitor to sign in and back). The band says what and when; the steps are
// book.tsx. When it can't be booked the band stays and says why, and when it can't load the band says that. Kept from
// the 7 Dec build: one ticket type a booking (as the API books). A paid
// pick's Review says who decides a refund and until when (EVENT21, the contract's refundLine). Every amount, time and step number is .num (numbers.test.ts).

export const metadata: Metadata = { title: "Book", robots: { index: false, follow: false } };

export default function BookScreen({ params, searchParams }: PageProps<"/event/[slug]/book">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <BookPage params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function BookPage({ params, searchParams }: Pick<PageProps<"/event/[slug]/book">, "params" | "searchParams">) {
  const { slug } = await params;
  // The ticket type picked on the event's page; only an id goes on
  const { ticket } = await searchParams;
  const want = typeof ticket === "string" && isId(ticket) ? ticket : undefined;
  const here = (slug: string) => `/event/${encodeURIComponent(slug)}/book${want ? `?ticket=${want}` : ""}`;
  const e = await event(slug);
  if (!e) return <Down href={here(slug)} />;
  // Their tickets beside who they are (W31, call 12): a type they hold reads "Already yours". Unread, Book loads as before
  // and the API's "booked" at Continue still says so.
  const [me, mine] = await Promise.all([ask<Me>("GET", "/me"), ask<MyTickets>("GET", "/me/tickets").catch(() => null)]);
  if (!me || isOut(me)) redirect(`/login?next=${encodeURIComponent(here(e.slug))}`);
  if (!me.ok) return <Down href={here(e.slug)} />;
  const { status, open, tiers } = bookOf(e, now(), mine && !isOut(mine) && mine.ok ? heldOf(mine.data, e.id) : {});
  const band = (
    <Band title={e.title}>
      <p className={s.when}>
        {day(e.startsAt)} · <span className="num">{timeUp(e.startsAt)}</span> · {e.place ? [e.place.venue, e.place.area].filter(Boolean).join(", ") : "Online"}
      </p>
    </Band>
  );
  // Booking is a seat; a waitlist is joined on the event page (WEB6). Nothing to book: say which, and the way back (state 8).
  // Too young for an 18+ or 21+ event (APP17): the same, as the API would refuse it.
  const young = e.minAge && !oldEnough(me.data.dob, e.minAge, now()) ? tooYoungSays(e.minAge) : null;
  if (!open || young) {
    // "Booking opens Fri 11 Dec · 10:00 AM" (call 5): the contract's words, its time in .num.
    const [opens, at_] = !young && status.kind === "opensSoon" ? status.label.split(" · ") : [];
    return (
      <>
        {band}
        <section aria-labelledby="shut" className={s.shut}>
          <h2 id="shut">{young ? <Figures text={young} /> : status.kind === "soldOut" ? "This event is sold out" : status.kind === "opensSoon" ? "Booking isn’t open yet" : "Booking is closed"}</h2>
          {opens && (
            <p>
              {opens}
              {at_ && (
                <>
                  {" · "}
                  <span className="num">{at_}</span>
                </>
              )}
            </p>
          )}
          <Link href={`/event/${e.slug}`} className={`button ${s.back}`}>
            Back to {e.title}
          </Link>
        </section>
      </>
    );
  }
  return (
    <>
      {band}
      <Book eventId={e.id} want={want} slug={e.slug} title={e.title} tiers={tiers} me={{ id: me.data.id, name: me.data.name, email: me.data.email, phone: me.data.phone }} fees={feesOf(e)} aged={!!e.minAge} askNames={!!e.askNames} questions={e.questions ?? []} coupons={!!e.coupons} host={e.host.name} refunds={refundLine(e, e.host.name, now())} />
    </>
  );
}

// No event to show (state 9): the message is the band's h1, a line, and Try again, which loads the page afresh.
function Down({ href }: { href: string }) {
  return (
    <>
      <Band title="Booking can’t load right now" className={s.gone}>
        <p className={s.say}>Try again in a minute.</p>
        <div className={s.then}>
          <a href={href} className={`button ${s.back}`}>
            Try again
          </a>
        </div>
      </Band>
      <div aria-hidden="true" className={s.after} />
    </>
  );
}
