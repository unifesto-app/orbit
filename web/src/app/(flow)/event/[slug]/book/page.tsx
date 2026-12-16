import { bookAction, eventStatus, MAX_PER_BOOKING, type Me, type PublicEvent, statusEvent } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ask, isOut } from "../../../../../account";
import { day, timeUp } from "../../../../format";
import { Band } from "../../../../(home)/band";
import { event, now } from "../../../../(home)/event/[slug]/event";
import { Book, type Tier } from "./book";
import s from "./book.module.css";

// Booking an event on the web, /event/<slug>/book (plan F51 W27; Book boards, Take 1 and states 1, 8 and 9, 16 Dec
// 2026), signed in (proxy.ts sends a signed-out visitor to sign in and back). The band says what and when; the steps are
// book.tsx. When it can't be booked the band stays and says why, and when it can't load the band says that. Kept from
// the 7 Dec build: no Details step (no host questions in the API), one ticket type a booking (as the API books), no
// refund line (no refund policy in the API). Every amount, time and step number is .num (numbers.test.ts).

export const metadata: Metadata = { title: "Book", robots: { index: false, follow: false } };

export default function BookScreen({ params }: PageProps<"/event/[slug]/book">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <BookPage params={params} />
    </Suspense>
  );
}

async function BookPage({ params }: { params: PageProps<"/event/[slug]/book">["params"] }) {
  const { slug } = await params;
  const e = await event(slug);
  if (!e) return <Down slug={slug} />;
  const me = await ask<Me>("GET", "/me");
  if (!me || isOut(me)) redirect(`/login?next=${encodeURIComponent(`/event/${e.slug}/book`)}`);
  if (!me.ok) return <Down slug={e.slug} />;
  const at = now();
  const status = eventStatus(statusEvent(e), at);
  const free = e.tiers.every((t) => t.pricePaise === 0);
  const band = (
    <Band title={e.title}>
      <p className={s.when}>
        {day(e.startsAt)} · <span className="num">{timeUp(e.startsAt)}</span> · {e.place ? [e.place.venue, e.place.area].filter(Boolean).join(", ") : "Online"}
      </p>
    </Band>
  );
  // Booking on the web is booking a seat: no waitlist here yet. Nothing to book: say which, and the way back (state 8).
  // Book draws it, so a refund that reads the event again and finds it shut keeps its line (W30).
  const shut = !bookAction(status, free).can || status.kind === "waitlist" || !e.tiers.length;
  // "Booking opens Fri 11 Dec · 10:00 AM" (call 5): the contract's words, its time in .num.
  const [opens, at_] = status.kind === "opensSoon" ? status.label.split(" · ") : [];
  return (
    <>
      {band}
      <Book
        eventId={e.id}
        title={e.title}
        tiers={e.tiers.map((t) => ({ ...tierOf(t, at), ...(shut && { off: true }) }))}
        me={{ name: me.data.name, email: me.data.email, phone: me.data.phone }}
        shut={
          shut && (
            <section aria-labelledby="shut" className={s.shut}>
              <h2 id="shut">{status.kind === "soldOut" ? "This event is sold out" : status.kind === "opensSoon" ? "Booking isn’t open yet" : "Booking is closed"}</h2>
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
          )
        }
      />
    </>
  );
}

// No event to show (state 9): the message is the band's h1, a line, and Try again, which loads the page afresh.
function Down({ slug }: { slug: string }) {
  return (
    <>
      <Band title="Booking can’t load right now" className={s.gone}>
        <p className={s.say}>Try again in a minute.</p>
        <div className={s.then}>
          <a href={`/event/${encodeURIComponent(slug)}/book`} className={`button ${s.back}`}>
            Try again
          </a>
        </div>
      </Band>
      <div aria-hidden="true" className={s.after} />
    </>
  );
}

// A ticket type as Book draws it: its note, and few left or why it can't be picked; at most what the API allows.
function tierOf(t: PublicEvent["tiers"][number], at: number): Tier {
  const opens = t.salesStartAt && Date.parse(t.salesStartAt) > at ? t.salesStartAt : null;
  const why =
    t.left !== null && t.left <= 0
      ? "Sold out"
      : opens
        ? `Opens ${day(opens)}`
        : t.salesEndAt && Date.parse(t.salesEndAt) <= at
          ? "Closed"
          : null;
  const few = !why && t.left !== null && t.left <= 10 ? `${t.left} left` : null;
  return {
    id: t.id,
    name: t.name,
    line: [t.note, why ?? few].filter(Boolean).join(" · "),
    at: opens && why?.startsWith("Opens") ? timeUp(opens) : undefined,
    pricePaise: t.pricePaise,
    max: Math.max(1, Math.min(MAX_PER_BOOKING, t.perPersonLimit, t.left ?? MAX_PER_BOOKING)),
    off: why !== null,
  };
}
