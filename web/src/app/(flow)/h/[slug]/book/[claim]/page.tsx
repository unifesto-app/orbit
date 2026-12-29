import type { Me, SlotTicket } from "@orbit/contract";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ask, isOut } from "../../../../../../account";
import { isId } from "../../../../../../session";
import { readHost, readSlots } from "../../../../../(home)/h/[slug]/host";
import s from "../../../../event/[slug]/book/book.module.css";
import { mySlot } from "./actions";
import { Down } from "./down";
import { Hold } from "./hold";

// A slot held or booked at a venue, /h/<slug>/book/<claim> (WEB52; the Venue boards' states 6, 7 and 9, 17 Dec 2026), for
// whoever holds it, signed in (proxy.ts sends a signed-out visitor to sign in and back). Loading it only reads: a hold is
// made by a tap (../../../../../(home)/h/[slug]/actions.ts), and a priced one's order asked for once hold.tsx, which draws
// it, is on screen (WEB53): neither here.

export const metadata: Metadata = { title: "Book a slot", robots: { index: false, follow: false } };

export default function HoldScreen({ params }: PageProps<"/h/[slug]/book/[claim]">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <HoldPage params={params} />
    </Suspense>
  );
}

async function HoldPage({ params }: { params: PageProps<"/h/[slug]/book/[claim]">["params"] }) {
  const { slug, claim } = await params;
  if (!isId(claim)) notFound();
  const at = (slug: string) => `/h/${encodeURIComponent(slug)}/book/${claim}`;
  const h = await readHost(slug);
  if (!h) return <Down href={at(slug)} />;
  if (h !== "missing" && h.slug !== slug) redirect(at(h.slug)); // an old link of the venue's
  const me = await ask<Me>("GET", "/me");
  if (!me || isOut(me)) redirect(`/login?next=${encodeURIComponent(at(slug))}`);
  if (!me.ok) return <Down href={at(slug)} />;

  // A paused or private venue's public pages are gone, but what someone booked there is still theirs: their own ticket
  // knows the venue and where it is. A hold never booked has none.
  const read = h === "missing" ? "missing" : await readSlots(h.id);
  const venue = read && read !== "missing" ? read.venue : undefined;
  const t = venue ? null : await ask<SlotTicket>("GET", `/me/slots/${claim}`);
  const ticket = t?.ok ? t.data : null;
  if (h === "missing" && !ticket) {
    if (t && !t.ok && t.status !== 404) return <Down href={at(slug)} />;
    notFound();
  }
  const host = h === "missing" ? ticket!.venue : h;
  const r = await mySlot(host.id, claim);
  if (!r) return <Down href={at(slug)} />;
  if ("out" in r) redirect(`/login?next=${encodeURIComponent(at(slug))}`);
  if ("gone" in r) notFound();
  const w = venue ?? ticket;
  return (
    <Hold
      host={{ id: host.id, slug: host.slug, name: host.name }}
      where={w ? { area: w.area, address: w.address, lat: w.lat, lng: w.lng } : null}
      me={{ name: me.data.name, email: me.data.email, phone: me.data.phone }}
      station={read && read !== "missing" ? read.stations.find((x) => x.id === r.slot.stationId) : undefined}
      drawn={r.slot}
    />
  );
}
