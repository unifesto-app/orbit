import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { CategorySlug, EventDetails, EventLanguage, HOST_KINDS } from "@orbit/contract";
import { bookings, events, eventSlugs, hosts, stationClaims, stations, ticketTypes, users, venues } from "../db/schema.ts";
import { istDay } from "../activity.ts";
import type { Tx } from "../http.ts";
import { startHost } from "../roles/routes.ts";
import { slugFor } from "../slugs.ts";

// What Orbit's App Review account finds on Home and in Search (owner, 29 Dec 2026: "for App reviews … rely on demo
// data"; Apple saw an empty Home on 11 Dec): eight made-up events over the next nine days, by three made-up hosts, and
// a turf to book. The list routes show these to that account and no one else (review.ts seesDemo, demoHost); every host
// is private, so they are never listed, searched or in the sitemap for a real person. The review notes tell Apple so.
// The hosts belong to the demo room's guests 2 to 5, and each says what it is. Put back with the room (seedDemoRoom,
// under its lock): the same rows, dates moved on, so a review that takes a week still finds events ahead.
// All free but one event and one station: those open Razorpay's real checkout, so a reviewer can see it. Money that
// lands on them goes straight back (payments/routes.ts settle).

const DAY = 86_400_000;
const POSTERS = "https://heyorbit.in/demo"; // web/public/demo, drawn by web/scripts/demo-posters.cjs
const OFF = { tomorrow: false, startingSoon: false, thanks: false }; // no reminders to anyone as the dates move
const HOST_ABOUT = "A demo host for app review. Not a real host.";
const NOTE = "This is a demo event for app review. It isn’t a real event.";
// A place in Hyderabad, as every event has one; its address says it's made up.
const PLACE = { venue: "Demo Hall", address: "Demo venue, not a real place", area: "Banjara Hills", city: "Hyderabad", lat: 17.4156, lng: 78.4347 };

type Seed = {
  title: string; art: string; tone: string; category: CategorySlug; day: number; from: string; to: string; about: string;
  tickets: { name: string; pricePaise: number; team?: boolean }[]; details?: EventDetails; languages?: EventLanguage[]; inRoom?: boolean;
};
const free = [{ name: "Free entry", pricePaise: 0 }];
export const DEMO_HOSTS: { guest: 2 | 3 | 4 | 5; name: string; kind: keyof typeof HOST_KINDS; events: Seed[] }[] = [
  {
    guest: 2, name: "Demo Comedy Club", kind: "comedy-group",
    events: [
      { title: "Open Mic Night", art: "mic", tone: "#3b1f2b", category: "comedy", day: 1, from: "20:00", to: "22:00", tickets: free, languages: ["hindi", "english"], details: { seating: "First come, first seated" }, about: "Ten comics, five minutes each, trying new jokes." },
      { title: "Saturday Stand-up", art: "haha", tone: "#2a2342", category: "comedy", day: 4, from: "19:30", to: "21:00", tickets: [{ name: "General", pricePaise: 19900 }], languages: ["telugu", "english"], about: "Three headline sets in one evening." },
    ],
  },
  {
    guest: 3, name: "Demo College Club", kind: "college-club",
    events: [
      { title: "Build in a Day", art: "build", tone: "#0a0f1f", category: "hackathons", day: 6, from: "09:00", to: "21:00", tickets: [{ name: "Team", pricePaise: 0, team: true }], details: { teamMin: 2, teamMax: 4, tracks: [{ name: "Open track", brief: "Build anything that helps your city." }], prizes: [{ place: "First", prize: "A trophy" }], criteria: [{ name: "Idea", weight: 50 }, { name: "Build", weight: 50 }] }, about: "Form a team, build something in twelve hours and show it to the room." },
      { title: "Winter Fest", art: "fest", tone: "#3b1f2b", category: "fests", day: 9, from: "10:00", to: "20:00", tickets: free, details: { festType: "College cultural fest", highlights: ["Music", "Dance", "Food"] }, about: "A day of music, dance and food on campus." },
      { title: "Learn to Screen Print", art: "draw", tone: "#2a2342", category: "workshops", day: 3, from: "11:00", to: "13:00", tickets: free, about: "Print your own tote bag. Everything you need is there." },
    ],
  },
  {
    guest: 4, name: "Demo Music Circle", kind: "jam-circle",
    events: [
      { title: "Sunday Acoustic Jam", art: "jam", tone: "#0f5257", category: "jams", day: 2, from: "18:00", to: "20:00", tickets: free, details: { style: "Acoustic, any language", bring: "Your instrument or your voice" }, about: "Sit in a circle, take a turn, sing along." },
      { title: "Book Club Meetup", art: "meet", tone: "#0f5257", category: "meetups", day: 5, from: "17:00", to: "19:00", tickets: free, inRoom: true, about: "Bring a book you loved and swap it for another." },
      { title: "Sunrise 5K", art: "run", tone: "#f1e6d2", category: "run-clubs", day: 7, from: "06:00", to: "07:30", tickets: free, about: "An easy run at a pace you can talk at." },
    ],
  },
  { guest: 5, name: "Demo Turf", kind: "venue", events: [] },
];
const STATIONS = [
  { name: "Football turf", unit: "pitch", tile: "sports", count: 1, whole: true, step: 60, pricePaise: 0 },
  { name: "Badminton court", unit: "court", tile: "sports", count: 2, whole: true, step: 60, pricePaise: 30000 },
] as const;

/** Every demo host, event, ticket and station as above, for `guests` (1 to 5, in order). The caller holds the review
 * seeds' lock. Direct writes, so nobody is notified. The reviewer's own bookings and slots on them go (`me`), so the next one can
 * book the same events and finds them all on Home. */
export async function seedDemoEvents(tx: Tx, me: typeof users.$inferSelect, guests: (typeof users.$inferSelect)[], now: number) {
  const at = new Date(now);
  for (const h of DEMO_HOSTS) {
    const owner = guests[h.guest - 1]!;
    let [host] = await tx.select().from(hosts).where(and(eq(hosts.ownerId, owner.id), ne(hosts.status, "archived"))).orderBy(hosts.createdAt).limit(1);
    // Its events before the host, as a booking locks them (bookings.ts seatCheck), so one made at this moment waits.
    const mine = host ? await tx.select({ id: events.id }).from(events).where(eq(events.hostId, host.id)).orderBy(events.id).for("update") : [];
    if (mine.length) {
      const theirs = and(eq(bookings.userId, me.id), inArray(bookings.eventId, mine.map((e) => e.id)));
      await tx.update(bookings).set({ status: "cancelled", cancelledAt: at, link: null, claimLink: null }).where(and(theirs, eq(bookings.status, "confirmed")));
      // Gone, not left as cancelled tickets, where nothing else points at them.
      await tx.delete(bookings).where(and(theirs, sql`not exists (select 1 from payments p where p.booking_id = ${bookings.id}) and not exists (select 1 from refund_requests r where r.booking_id = ${bookings.id}) and not exists (select 1 from bookings b where b.parent_id = ${bookings.id} or b.passed_to = ${bookings.id})`));
    }
    host ??= await startHost(tx, { name: h.name, kind: h.kind, city: "Hyderabad", about: HOST_ABOUT }, owner, at);
    await tx
      .update(hosts)
      .set({ name: h.name, kind: h.kind, about: HOST_ABOUT, status: "live", visibility: "private", suspendedWith: null, suspendReason: null, liftTo: null, updatedAt: at })
      .where(eq(hosts.id, host.id));

    if (h.kind === "venue") {
      // The reviewer's slots go too, but for one with an order against it.
      const here = tx.select({ id: stations.id }).from(stations).where(eq(stations.hostId, host.id));
      await tx.delete(stationClaims).where(and(eq(stationClaims.userId, me.id), inArray(stationClaims.stationId, here), sql`not exists (select 1 from payments p where p.claim_id = ${stationClaims.id})`));
      const venue = { address: PLACE.address, area: PLACE.area, lat: PLACE.lat, lng: PLACE.lng, deskPhone: owner.phone!, week: Array(7).fill([6, 23]) as [number, number][], updatedAt: at };
      await tx.insert(venues).values({ hostId: host.id, ...venue, createdAt: at }).onConflictDoUpdate({ target: venues.hostId, set: venue });
      for (const [i, s] of STATIONS.entries()) {
        const [had] = await tx.select({ id: stations.id }).from(stations).where(and(eq(stations.hostId, host.id), eq(stations.name, s.name), isNull(stations.archivedAt))).limit(1);
        if (had) await tx.update(stations).set({ ...s, updatedAt: at }).where(eq(stations.id, had.id));
        else await tx.insert(stations).values({ ...s, hostId: host.id, createdAt: new Date(now + i), updatedAt: at }); // in this order
      }
    }

    for (const e of h.events) {
      const day = istDay(now + e.day * DAY);
      const set = {
        status: "published", visibility: "public", category: e.category, ...PLACE, about: `${e.about}\n\n${NOTE}`,
        startsAt: new Date(`${day}T${e.from}:00+05:30`), endsAt: new Date(`${day}T${e.to}:00+05:30`), movedAt: null,
        poster: `${POSTERS}/${e.art}.webp`, posterTone: e.tone, wide: `${POSTERS}/${e.art}-wide.webp`, wideEdge: e.tone, wideTone: e.tone,
        details: e.details ?? {}, languages: e.languages ?? [], inRoom: !!e.inRoom, autoMessages: OFF,
        cancelledAt: null, cancelledBy: null, cancelledAs: null, cancelChargePaise: 0, cancelReason: null, updatedAt: at,
      } as const;
      const [had] = await tx.select({ id: events.id }).from(events).where(and(eq(events.hostId, host.id), eq(events.title, e.title))).orderBy(events.createdAt).limit(1);
      let id = had?.id;
      if (id) await tx.update(events).set(set).where(eq(events.id, id));
      else {
        const [made] = await tx
          .insert(events)
          .values({ ...set, hostId: host.id, slug: slugFor(e.title, "event"), title: e.title, createdBy: owner.id, publishedAt: new Date(now - 30 * DAY), createdAt: at }) // a month back: never "published this week" on the Dashboard
          .returning({ id: events.id, slug: events.slug });
        id = made!.id;
        await tx.insert(eventSlugs).values({ slug: made!.slug, eventId: id, createdAt: at });
      }
      for (const [sortOrder, k] of e.tickets.entries()) {
        const [tier] = await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(and(eq(ticketTypes.eventId, id), eq(ticketTypes.name, k.name))).limit(1);
        if (!tier) await tx.insert(ticketTypes).values({ eventId: id, name: k.name, pricePaise: k.pricePaise, team: !!k.team, sortOrder, createdAt: at, updatedAt: at });
      }
    }
  }
}
