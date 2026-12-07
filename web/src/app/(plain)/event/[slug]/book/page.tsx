import { bookAction, eventStatus, MAX_PER_BOOKING, type Me, type PublicEvent, statusEvent } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ask, isOut } from "../../../../../account";
import { Art } from "../../../../cards";
import { when } from "../../../../format";
import { event, now } from "../../../../(site)/event/[slug]/event";
import ev from "../../../../(site)/event/[slug]/event.module.css";
import { Book, type Tier } from "./book";
import s from "./book.module.css";

// Booking an event on the web, /event/<slug>/book (heyorbit.in redesign, 7 Dec 2026: the Book artboard; P10.7), signed
// in (proxy.ts sends a signed-out visitor to sign in and back). The steps are book.tsx; this reads the event and who's
// booking, and says so when it can't be booked. Taken for the one-PR build (7 Dec): no Details step (no host questions
// in the API), one ticket type a booking (as the API books), no refund line (no refund policy in the API).

export const metadata: Metadata = { title: "Book", robots: { index: false, follow: false } };

export default function BookScreen({ params }: PageProps<"/event/[slug]/book">) {
  return (
    <div className={s.page}>
      <Suspense fallback={<div className={ev.space} />}>
        <BookPage params={params} />
      </Suspense>
    </div>
  );
}

async function BookPage({ params }: { params: PageProps<"/event/[slug]/book">["params"] }) {
  const e = await event((await params).slug);
  if (!e) return <p className={ev.note}>Booking can’t load right now. Try again in a minute.</p>;
  const me = await ask<Me>("GET", "/me");
  if (!me || isOut(me)) redirect(`/login?next=${encodeURIComponent(`/event/${e.slug}/book`)}`);
  if (!me.ok) return <p className={ev.note}>Booking can’t load right now. Try again in a minute.</p>;
  const at = now();
  const status = eventStatus(statusEvent(e), at);
  const free = e.tiers.every((t) => t.pricePaise === 0);
  // Booking on the web is booking a seat: no waitlist here yet.
  if (!bookAction(status, free).can || status.kind === "waitlist" || !e.tiers.length)
    return (
      <div className={s.shut}>
        <h1>{status.kind === "soldOut" ? "This event is sold out" : status.kind === "opensSoon" ? "Booking isn’t open yet" : "Booking is closed"}</h1>
        <p>
          <Link href={`/event/${e.slug}`}>Back to {e.title}</Link>
        </p>
      </div>
    );
  const where = e.place ? `${e.place.venue}, ${e.place.address}` : "Online";
  return (
    <Book
      eventId={e.id}
      title={e.title}
      when={when(e.startsAt)}
      where={where}
      tiers={e.tiers.map((t) => tierOf(t, at))}
      me={{ name: me.data.name, email: me.data.email, phone: me.data.phone }}
      head={
        <div className={s.head}>
          <Art e={e} alt="" className={s.thumb} />
          <div className={ev.fact}>
            <h1>{e.title}</h1>
            <span className={ev.label}>
              {when(e.startsAt)} · {e.place?.venue ?? "Online"}
            </span>
          </div>
        </div>
      }
    />
  );
}

// A ticket type as Book draws it: its note, and few left or why it can't be picked; at most what the API allows.
function tierOf(t: PublicEvent["tiers"][number], at: number): Tier {
  const why =
    t.left !== null && t.left <= 0
      ? "Sold out"
      : t.salesStartAt && Date.parse(t.salesStartAt) > at
        ? `Opens ${when(t.salesStartAt)}`
        : t.salesEndAt && Date.parse(t.salesEndAt) <= at
          ? "Closed"
          : null;
  const few = !why && t.left !== null && t.left <= 10 ? `${t.left} left` : null;
  return {
    id: t.id,
    name: t.name,
    line: [t.note, why ?? few].filter(Boolean).join(" · "),
    pricePaise: t.pricePaise,
    max: Math.max(1, Math.min(MAX_PER_BOOKING, t.perPersonLimit, t.left ?? MAX_PER_BOOKING)),
    off: why !== null,
  };
}

