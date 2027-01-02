import { type AnyColumn, and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { type BigEvent, categoriesFor, isAsked, HOST_KINDS, type Loved, type LovedItem, detailsFor, EventCategory, type EventFees, Language, languagesLine, EventSlug, HostSlug, type EventCard, type HostCard, MAX_QUERY, type KindCounts, type PersonCard, PLACES_PRICED, type PlaceCard, type Discover, SEARCH_EVENTS, SEARCH_HOSTS, SEARCH_PEOPLE, dayWindow, span, type PublicEvent, type TierCard, WHEN } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { bookings, eventActs, eventInterests, eventLoves, eventPeople, events, eventSeries, eventSlugs, hosts, hostSlugs, persons, stationClaims, stations, teamRoles, ticketTypes, users, venues } from "../db/schema.ts";
import { seatsTaken } from "../bookings.ts";
import { couponWorks } from "../coupons.ts";
import { demoHost, seesDemo } from "../auth/review.ts";
import { type Env, fail, invalid, maybeSignedIn, type Tx } from "../http.ts";
import { isOver, publicAfter } from "./after.ts";
import { effectiveVisibility, salesNow } from "./rules.ts";
import { lineupOf } from "../people.ts";
import { askNames } from "../seats.ts";
import { isTeam, sizeOf } from "../teams.ts";
import { toClaim } from "../slots/hold.ts";
import { nextFree, type Station } from "../slots/rules.ts";

// What anyone may read of events (Orbit flows: Discover): one event by link, what's near, search, and a host's events.
// No sign-in, and nothing said to whoever sends one but Orbit's App Review account, whose lists are the demo hosts'
// (auth/review.ts seesDemo). Nothing here selects onlineLink, placeId, the team or who created or cancelled: those are never public.

type Deps = { db: Db; secret: string; now?: () => number; festNames?: boolean; photos?: boolean };
export type Point = { lat: number; lng: number } | null;

const NEAR_KM = 25; // Discover D6
const NEAR_CAP = 100;
const PLACES_CAP = 100;
const PAST_SHOWN = 12;
const DAY = 86_400_000;
const BIG_FLOOR = 50; // seats taken to be a big one
const BIG_SHOWN = 4;
const BIG_FROM = 7, BIG_TO = 90; // days after today's India midnight: starts on days 8 to 90 (today is day 1)
const LOVED_DAYS = 30; // rolling, not calendar months
export const LOVED_FLOOR = 10; // counted loves to show
const LOVED_SHOWN = 9;
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
// Postgres refuses a NUL in text, so one in a query is a refusal, never a 500.
const noNul = (s: string) => !s.includes("\u0000");
const iso = (d: Date | null) => d?.toISOString() ?? "";

// A host the public sees: public and live (as in hosts/routes.ts).
export const visible = and(eq(hosts.visibility, "public"), eq(hosts.status, "live"));
// An event the lists show: published, public on a visible host, and not ended. One clock: until its end time (Discover D).
// Of a series (EVENT16), only its next such date, by (startsAt, id); each date's own link still opens it. With the
// caller's own window on the dates (`starts`: starting in [from, to); else overlapping it), the next one in it: an
// earlier date outside the window doesn't hide it. A sold-out or closed next date is still the one shown.
// `whose`: the hosts listed, the public ones but for seesDemo.
export const listed = (now: Date, w?: { from: Date; to: Date; starts?: boolean }, whose = visible) =>
  and(
    eq(events.status, "published"), eq(events.visibility, "public"), whose, gt(events.endsAt, now),
    sql`(${events.seriesId} is null or not exists (select 1 from events s where s.series_id = ${events.seriesId} and s.status = 'published'
      and s.visibility = 'public' and s.ends_at > ${now.toISOString()}::timestamptz and (s.starts_at, s.id) < (${events.startsAt}, ${events.id})${
        w ? (w.starts
          ? sql` and s.starts_at >= ${w.from.toISOString()}::timestamptz and s.starts_at < ${w.to.toISOString()}::timestamptz`
          : sql` and s.starts_at < ${w.to.toISOString()}::timestamptz and s.ends_at > ${w.from.toISOString()}::timestamptz`)
        : sql``}))`,
  );

// An account that counts: not deleted, not suspended right now (a suspension with an end lapses by itself). `stamp`: ISO now.
export const counts = (stamp: string) => sql`(${users.deletedAt} is null and not (${users.suspendedAt} is not null and (${users.suspendedUntil} is null or ${users.suspendedUntil} > ${stamp}::timestamptz)))`;

// An account whose love of an event counts, over `users` and `events`: it counts and isn't a review one, still has a confirmed
// admitted booking for the event, and isn't on its host's team now. Also the host's own totals (events/stats.ts).
export const canLove = (stamp: string) => sql`(${counts(stamp)} and ${users.review} is null
        and exists (select 1 from ${bookings} where ${bookings.userId} = ${users.id} and ${bookings.eventId} = ${events.id} and ${bookings.status} = 'confirmed' and ${bookings.admitted} > 0)
        and not exists (select 1 from ${teamRoles} where ${teamRoles.hostId} = ${events.hostId} and ${teamRoles.userId} = ${users.id} and ${teamRoles.endedAt} is null))`;

// The loves that count, a row each (user_id, event_id, host_id): on a published public event of a visible host that's over,
// by an account whose love counts (canLove).
const countedLoves = (stamp: string) => sql`select ${eventLoves.userId} as user_id, ${eventLoves.eventId} as event_id, ${events.hostId} as host_id
      from ${eventLoves} join ${events} on ${events.id} = ${eventLoves.eventId} join ${hosts} on ${hosts.id} = ${events.hostId} join ${users} on ${users.id} = ${eventLoves.userId}
      where ${events.status} = 'published' and ${events.visibility} = 'public' and ${visible} and ${events.endsAt} <= ${stamp}::timestamptz
        and ${canLove(stamp)}`;
// A host's or a person's all-time total for their page (APP13), by /public/loved's rules: a host's own events and the
// ones it's an act on, each event once; a person's the events they're on. Null under 10.
// ponytail: counted on every read of the page; keep a counter if it shows in slow logs.
export async function lovesOf(db: Db, now: number, of: { host: string } | { person: string }): Promise<number | null> {
  const on =
    "host" in of
      ? sql`(${events.hostId} = ${of.host} or ${events.id} in (select ${eventActs.eventId} from ${eventActs} where ${eventActs.hostId} = ${of.host}))`
      : sql`${events.id} in (select ${eventPeople.eventId} from ${eventPeople} where ${eventPeople.personId} = ${of.person})`;
  const [r] = (await db.execute(sql`select count(*)::int as n from (${countedLoves(new Date(now).toISOString())} and ${on}) counted`)) as unknown as { n: number }[];
  return r!.n >= LOVED_FLOOR ? r!.n : null;
}

// Who can open an event (GET /public/events/:slug, and so who can save it): published or cancelled, on a live host.
// A link-only event and a private host's events open too. Saves use the same rule.
export const openable = and(ne(events.status, "draft"), eq(hosts.status, "live"));

const hostColumns = { hid: hosts.id, hslug: hosts.slug, hname: hosts.name, hkind: hosts.kind, hcity: hosts.city, hverified: hosts.verifiedAt, hlogo: hosts.logo, hvis: hosts.visibility };
const base = {
  id: events.id, slug: events.slug, title: events.title, category: events.category, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone,
  publishedAt: events.publishedAt, status: events.status, visibility: events.visibility, venue: events.venue, address: events.address, area: events.area,
  city: events.city, lat: events.lat, lng: events.lng, online: events.online, poster: events.poster, wide: events.wide, wideEdge: events.wideEdge,
  posterTone: events.posterTone, wideTone: events.wideTone, inRoom: events.inRoom, minAge: events.minAge, languages: events.languages,
  refundCutoffHours: events.refundCutoffHours,
  teamMin: sql<number | null>`(${events.details} ->> 'teamMin')::int`, teamMax: sql<number | null>`(${events.details} ->> 'teamMax')::int`,
};
const long = { about: events.about, agenda: events.agenda, faq: events.faq, terms: events.terms, vibes: events.vibes, details: events.details };

// Kilometres from the point to the event (or a venue), by the haversine formula (no PostGIS); null where it has no coordinates.
export const distance = (p: { lat: number | SQL; lng: number | SQL } | null, lat: AnyColumn = events.lat, lng: AnyColumn = events.lng) =>
  p
    ? sql<number | null>`case when ${lat} is null then null else 2 * 6371 * asin(least(1, sqrt(power(sin(radians(${lat} - ${p.lat}::float8) / 2), 2) + cos(radians(${p.lat}::float8)) * cos(radians(${lat})) * power(sin(radians(${lng} - ${p.lng}::float8) / 2), 2)))) end`
    : sql<null>`null`;
const km = (d: unknown) => (d === null || d === undefined ? null : Math.round(Number(d) * 10) / 10);

// The one builder behind all four reads: a card select with its host, then every event's tiers in one more query.
// `now`: the public reads pass it, for `waitlist` (NB26); a card built without it never carries that.
export async function cards(db: Db | Tx, q: { where: SQL | undefined; order: SQL[]; limit?: number; at?: Point; full?: boolean; now?: number }): Promise<EventCard[]> {
  const rows = await db
    .select({ ...base, ...(q.full ? long : {}), ...hostColumns, dist: distance(q.at ?? null), every: eventSeries.every, seriesId: eventSeries.id })
    .from(events)
    .innerJoin(hosts, eq(hosts.id, events.hostId))
    .leftJoin(eventSeries, eq(eventSeries.id, events.seriesId))
    .where(q.where)
    .orderBy(...q.order)
    .limit(q.limit ?? 2 ** 31 - 1);
  const tiers = rows.length
    ? await db.select().from(ticketTypes).where(inArray(ticketTypes.eventId, rows.map((r) => r.id))).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt))
    : [];
  const sold = await seatsTaken(db, tiers.map((t) => t.id));
  return rows.map((r) => {
    const mine: TierCard[] = tiers
      .filter((t) => t.eventId === r.id)
      // Seats left: the quantity less confirmed bookings (P10.1); null with no limit.
      .map((t) => {
        const left = t.quantity === null ? null : t.quantity - (sold.get(t.id) ?? 0);
        // A team ticket (APP23): a team's size, and nothing left once the smallest won't fit.
        const team = isTeam(r, t) ? sizeOf({ teamMin: r.teamMin ?? undefined, teamMax: r.teamMax ?? undefined }) : undefined;
        return {
          id: t.id, name: t.name, pricePaise: t.pricePaise, quantity: t.quantity, left: team && left !== null && left < team.min ? 0 : left,
          salesStartAt: t.salesStartAt?.toISOString() ?? null, salesEndAt: t.salesEndAt?.toISOString() ?? null, note: t.note,
          perPersonLimit: team ? team.max : r.minAge ? 1 : t.perPersonLimit, // 18+ and 21+ are one each, so an older app's stepper stops there too
          ...(team && { team }),
        };
      });
    // Apps from before `languages` read a comedy event's from here; newer ones only where `languages` is empty.
    const language = q.full && r.category === "comedy" ? languagesLine(r.languages) || r.details?.language : undefined;
    const host: HostCard = { id: r.hid, slug: r.hslug, name: r.hname, kind: r.hkind, city: r.hcity, verified: !!r.hverified, logo: r.hlogo };
    return {
      id: r.id, slug: r.slug, title: r.title, category: r.category, startsAt: iso(r.startsAt), endsAt: iso(r.endsAt), timezone: r.timezone,
      publishedAt: r.publishedAt?.toISOString() ?? null, status: r.status as "published" | "cancelled", visibility: effectiveVisibility(r.hvis, r.visibility),
      place: r.venue === null ? null : { venue: r.venue, address: r.address!, area: r.area!, city: r.city!, lat: r.lat, lng: r.lng },
      online: r.online, poster: r.poster, wide: r.wide, wideEdge: r.wideEdge, tone: r.wideTone ?? r.posterTone,
      pricePaise: mine.length ? Math.min(...mine.map((t) => t.pricePaise)) : null, tiers: mine, host,
      distanceKm: km(r.dist), inRoom: r.category === "meetups" && r.inRoom, // a stored switch shows on meetups only
      series: r.every ? { every: r.every, id: r.seriesId! } : null,
      minAge: r.minAge, languages: r.languages, refundCutoffHours: r.refundCutoffHours,
      ...(q.now !== undefined && r.status === "published" && r.startsAt && r.startsAt.getTime() > q.now && salesNow(mine, q.now) === "full" && { waitlist: true }),
      ...(q.full
        ? { about: r.about ?? null, agenda: r.agenda ?? [], faq: r.faq ?? [], terms: r.terms ?? [], vibes: r.vibes ?? [], details: { ...detailsFor(r.category, r.details ?? {}), ...(language && { language }) } }
        : {}),
    };
  });
}

// Query text: every word must appear (Discover D7), so a % or _ is matched as itself.
const like = (w: string) => `%${w.replace(/[\\%_]/g, "\\$&")}%`;
const num = (min: number, max: number) => z.string().regex(/^-?\d+(\.\d+)?$/).transform(Number).pipe(z.number().min(min).max(max));
// lat and lng come together, inside India like the contract's Place.
const Where = z
  .object({ lat: num(6, 37.5).optional(), lng: num(68, 97.5).optional(), city: z.string().trim().min(1).max(80).refine(noNul).optional() })
  .refine((b) => (b.lat === undefined) === (b.lng === undefined));
// `in`: a city to keep the list to (the web's city picker). Not `city`, which the released app already sends to
// /public/search as a location hint; filtering on it would change the app's results.
const In = z.object({ in: z.string().trim().min(1).max(80).refine(noNul).optional() });
export const sameCity = (col: AnyColumn, city: string) => sql`lower(${col}) = ${city.toLowerCase()}`;
const Search = z.object({
  q: z.string().max(MAX_QUERY).refine(noNul).optional(),
  when: z.enum(WHEN.map((w) => w.id) as [string, ...string[]]).optional(),
  free: z.enum(["1", "true", "0", "false"]).optional(),
  category: EventCategory.optional(),
  language: Language.optional(),
  // One India day (the web's day view). Released apps never send it.
  day: z.string().refine((d) => dayWindow(d, 0) !== null).optional(),
}).and(Where).and(In);

// Near (Discover D6): within 25 km of the point, plus events with no coordinates in the city, plus online-only events
// anywhere. Null with no place to be near.
export function nearTo(p: Point, city?: string): SQL | null {
  if (!p && !city) return null;
  const terms: SQL[] = [];
  if (p) terms.push(sql`(${events.lat} is not null and ${distance(p)} <= ${NEAR_KM})`);
  // With no point there's no distance to take, so the city matches whatever the event has.
  if (city) terms.push(p ? and(sql`${events.lat} is null`, sameCity(events.city, city))! : sameCity(events.city, city));
  terms.push(and(eq(events.online, true), sql`${events.venue} is null`)!);
  return sql`coalesce(${or(...terms)}, false)`;
}
// Listed, and [startsAt, endsAt) overlaps a When chip's window.
function listedIn(when: (typeof WHEN)[number]["id"], now: number, whose = visible) {
  const [from, to] = span(when, now).map((ms) => new Date(ms)) as [Date, Date];
  return and(listed(new Date(now), { from, to }, whose), lt(events.startsAt, to), gt(events.endsAt, from));
}
// Listed, and on one India day by the web Home's rule (web byday.ts): it starts that day, or, for today, began earlier
// and still runs. A day gone by has nothing, not even an event that began then and hasn't ended.
function listedOn(day: string, now: number, whose = visible) {
  const [from, to] = dayWindow(day, now)!.map((ms) => new Date(ms)) as [Date, Date];
  if (from >= to) return sql`false`;
  const ahead = from.getTime() > now;
  return and(listed(new Date(now), { from, to, starts: ahead }, whose), lt(events.startsAt, to), ahead ? gte(events.startsAt, from) : undefined);
}

export function publicEventsRoutes({ db, secret, now = Date.now, festNames, photos }: Deps) {
  const app = new Hono<Env>();
  const maybe = maybeSignedIn(db, secret, now);
  // Whose events and hosts this caller's lists have. The demo ones are never cached anywhere.
  const whoseFor = (c: Context<Env>) => {
    if (!seesDemo(c.var.user)) return visible;
    c.header("cache-control", "private, no-store");
    return demoHost;
  };
  const at = () => new Date(now());
  const pointOf = (w: z.infer<typeof Where>): Point => (w.lat === undefined ? null : { lat: w.lat, lng: w.lng! });

  // GET /public/events/:slug: any slug the event has had; the body carries the current one, so the client redirects.
  // Drafts are 404. Published and cancelled events open for a live host, a private one's included (link-only events open
  // by their link); a paused, suspended or archived host's are 404. It carries the host's fee plan (W32), so the web's
  // Book can show the fee before Review: the plan and feeIncluded only, as the checkout's order runs them.
  app.get("/public/events/:slug", async (c) => {
    if (!EventSlug.safeParse(c.req.param("slug")).success) return nothing(c);
    const [found] = await db
      .select({ id: eventSlugs.eventId, feePlan: hosts.feePlan, feeIncluded: hosts.feeIncluded, questions: events.questions, hostVisibility: hosts.visibility,
        over: { id: events.id, hostId: events.hostId, status: events.status, visibility: events.visibility, category: events.category, endsAt: events.endsAt, seriesId: events.seriesId, after: events.after, nextEventId: events.nextEventId },
      })
      .from(eventSlugs)
      .innerJoin(events, eq(events.id, eventSlugs.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(and(eq(eventSlugs.slug, c.req.param("slug")), openable));
    if (!found) return nothing(c);
    const [event] = await cards(db, { where: eq(events.id, found.id), order: [], limit: 1, full: true, now: now() });
    // How many are interested, from the first (orbit-pm X13), counted live; deleted and suspended accounts don't count.
    const stamp = at().toISOString();
    const [n] = await db
      .select({ n: count() })
      .from(eventInterests)
      .innerJoin(users, eq(users.id, eventInterests.userId))
      .where(and(eq(eventInterests.eventId, found.id), counts(stamp)));
    // Teams on a hackathon: a count and never names (Running hackathons 4). Its team tickets' bookings, or with none of
    // those each confirmed booking; seats teammates claimed off one are on that team.
    const teamed = event!.tiers.some((x) => x.team);
    const [teams] = event!.category === "hackathons" ? await db.select({ n: count() }).from(bookings).where(and(eq(bookings.eventId, found.id), eq(bookings.status, "confirmed"), isNull(bookings.parentId), teamed ? isNotNull(bookings.teamName) : undefined)) : [];
    const fees: EventFees = { feePlan: found.feePlan, feeIncluded: found.feeIncluded };
    const coupons = event!.status === "published" && Date.parse(event!.endsAt) > now() && (await couponWorks(db, found.id, event!.tiers, now()));
    const after = isOver(found.over, now()) ? await publicAfter(db, found.over, found.hostVisibility, now(), photos) : {}; // EVENT26
    // A series' other dates to come, until this one ends, a cancelled date's too: the next three, as the lists have them.
    // Public ones only, whichever page asks: a link-only date's link goes to whoever the host sends it to.
    const { seriesId, endsAt } = found.over;
    const dates = seriesId && found.hostVisibility === "public" && endsAt && endsAt > at()
      ? await cards(db, { where: and(eq(events.seriesId, seriesId), ne(events.id, found.id), eq(events.status, "published"), eq(events.visibility, "public"), gt(events.startsAt, at())), order: [asc(events.startsAt), asc(events.id)], limit: 3, now: now() })
      : [];
    return c.json({ ...event, ...after, ...(dates.length > 0 && { dates }), ...(coupons && { coupons }), interested: n!.n, teams: teams?.n ?? null, askNames: askNames(festNames, event!, event!.tiers.length), questions: found.questions.filter(isAsked), ...fees, ...(await lineupOf(db, found.id, event!.category)) } as PublicEvent);
  });

  // GET /public/events/:slug/calendar.ics: Add to calendar in the app. Published events whose page opens only; any slug
  // the event has had.
  app.get("/public/events/:slug/calendar.ics", async (c) => {
    const slug = c.req.param("slug");
    if (!EventSlug.safeParse(slug).success) return nothing(c);
    const [e] = await db
      .select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, venue: events.venue, address: events.address, area: events.area, city: events.city, online: events.online, host: hosts.name })
      .from(eventSlugs)
      .innerJoin(events, eq(events.id, eventSlugs.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(and(eq(eventSlugs.slug, slug), openable, eq(events.status, "published")));
    if (!e?.startsAt) return nothing(c);
    c.header("content-type", "text/calendar; charset=utf-8");
    c.header("content-disposition", `inline; filename="${e.slug}.ics"`);
    c.header("cache-control", "public, max-age=300");
    return c.body(icsOf({ ...e, startsAt: e.startsAt }, now()));
  });

  // The events each city has and the areas that have something, for the app's places to pick (S10): of everything listed, so
  // past discover's caps too. A name written two ways ("hyderabad") is one, as most of them write it.
  const around = async (whose: SQL | undefined): Promise<Pick<Discover, "cities" | "areas">> => {
    const [on, play] = await Promise.all([
      db.select({ city: events.city, area: events.area, n: count() }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId))
        .where(and(listed(at(), undefined, whose), isNotNull(events.city))).groupBy(events.city, events.area).orderBy(desc(count()), asc(events.city), asc(events.area)),
      db.selectDistinct({ city: hosts.city, area: venues.area }).from(venues).innerJoin(hosts, eq(hosts.id, venues.hostId))
        .innerJoin(stations, and(eq(stations.hostId, venues.hostId), isNull(stations.archivedAt))).where(and(whose, eq(hosts.kind, "venue"))).orderBy(asc(hosts.city), asc(venues.area)),
    ]);
    const names = new Map<string, string>();
    const one = (name: string) => names.get(name.toLowerCase()) ?? (names.set(name.toLowerCase(), name), name);
    const cities = new Map<string, number>();
    const areas = new Map<string, string[]>();
    for (const r of [...on, ...play.map((p) => ({ ...p, n: 0 }))]) {
      if (!r.city) continue;
      const city = one(r.city);
      if (r.n) cities.set(city, (cities.get(city) ?? 0) + r.n);
      if (!r.area) continue;
      const area = one(r.area);
      const its = areas.get(area) ?? [];
      if (!its.includes(city)) areas.set(area, [...its, city]);
    }
    return { cities: Object.fromEntries(cities), areas: Object.fromEntries(areas) };
  };

  // GET /public/discover?lat&lng&city: what's listed and upcoming, soonest first, split into near (Discover D6) and the rest.
  app.get("/public/discover", maybe, async (c) => {
    const whose = whoseFor(c);
    const w = Where.safeParse(c.req.query());
    if (!w.success) return invalid(c);
    const p = whose === demoHost ? null : pointOf(w.data);
    const near = whose === demoHost ? sql`true` : nearTo(p, w.data.city); // the reviewer may be anywhere: it's all near them
    // ponytail: capped at 100 each; page when the lists grow.
    const get = (where: SQL | undefined) => cards(db, { where: and(listed(at(), undefined, whose), where), order: [asc(events.startsAt), asc(events.id)], limit: NEAR_CAP, at: p, now: now() });
    const body: Discover = { near: near ? await get(near) : [], elsewhere: await get(near ? sql`not ${near}` : undefined), ...(await around(whose)) };
    return c.json(body);
  });

  // GET /public/kinds?lat&lng&city: how many events of each kind Search's Next 7 days lists, near the place as
  // /public/discover's near is, or everywhere with none. A series counts once, as the lists show it. A minute old at most.
  app.get("/public/kinds", maybe, async (c) => {
    const whose = whoseFor(c);
    const w = Where.safeParse(c.req.query());
    if (!w.success) return invalid(c);
    const rows = await db
      .select({ category: events.category, n: count() })
      .from(events)
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(and(listedIn("week", now(), whose), whose === demoHost ? undefined : (nearTo(pointOf(w.data), w.data.city) ?? undefined)))
      .groupBy(events.category);
    const body: KindCounts = { counts: Object.fromEntries(rows.filter((r) => r.category).map((r) => [r.category, r.n])) };
    c.header("vary", "Authorization");
    if (whose === visible) c.header("cache-control", "public, max-age=60");
    return c.json(body);
  });

  // GET /public/search?q&when&day&free&category&language&lat&lng&city&in: events soonest first, hosts and people, by the app's word rule
  // (app/src/search.ts): every word somewhere in title, host name, area, or category label or search words (Discover D7, D8; F37).
  // With `in`, events in that city plus online-only ones (as /public/discover treats a city), and hosts in it.
  // People (APP14) by name and headline, only those on an event anyone can see, coming up or past (in that city or online,
  // with `in`), so a name on a draft or a private host's event isn't given away.
  // `day` wins over `when`.
  app.get("/public/search", maybe, async (c) => {
    const whose = whoseFor(c);
    const r = Search.safeParse(c.req.query());
    if (!r.success) return invalid(c);
    const { q = "", when, day, free, category, language, in: city } = r.data;
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const needs = words.map((w) => {
      const labelled = categoriesFor(w);
      return or(sql`concat_ws(' ', ${events.title}, ${hosts.name}, ${events.area}) ilike ${like(w)}`, labelled.length ? inArray(events.category, labelled) : undefined)!;
    });
    const t = ticketTypes;
    const inCity = city ? or(sameCity(events.city, city), and(eq(events.online, true), sql`${events.venue} is null`)) : undefined;
    const where = and(
      day ? listedOn(day, now(), whose) : when ? listedIn(when as (typeof WHEN)[number]["id"], now(), whose) : listed(at(), undefined, whose),
      ...needs,
      // Free: it has tiers and every one is price 0.
      free === "1" || free === "true"
        ? and(sql`exists (select 1 from ${t} where ${t.eventId} = ${events.id})`, sql`not exists (select 1 from ${t} where ${t.eventId} = ${events.id} and ${t.pricePaise} > 0)`)
        : undefined,
      category ? eq(events.category, category) : undefined,
      language ? sql`${language} = any(${events.languages})` : undefined,
      inCity,
    );
    const found = await cards(db, { where, order: [asc(events.startsAt), asc(events.id)], limit: SEARCH_EVENTS, at: whose === demoHost ? null : pointOf(r.data), now: now() });
    // How many match, past the cap; counted only at the cap.
    const total = found.length < SEARCH_EVENTS ? found.length : (await db.select({ n: count() }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(where))[0]!.n;
    const foundHosts = words.length
      ? await db
          .select({ id: hosts.id, slug: hosts.slug, name: hosts.name, kind: hosts.kind, city: hosts.city, verifiedAt: hosts.verifiedAt, logo: hosts.logo })
          .from(hosts)
          .where(and(whose, city ? sameCity(hosts.city, city) : undefined, ...words.map((w) => sql`concat_ws(' ', ${hosts.name}, ${hosts.city}, ${hosts.about}) ilike ${like(w)}`)))
          .orderBy(asc(hosts.name))
          .limit(SEARCH_HOSTS)
      : [];
    const onShown = db
      .select({ id: eventPeople.personId })
      .from(eventPeople)
      .innerJoin(events, eq(events.id, eventPeople.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(and(eq(events.status, "published"), eq(events.visibility, "public"), whose, inCity));
    const people: PersonCard[] = words.length
      ? await db
          .select({ id: persons.id, name: persons.name, headline: persons.headline })
          .from(persons)
          .where(and(...words.map((w) => sql`concat_ws(' ', ${persons.name}, ${persons.headline}) ilike ${like(w)}`), inArray(persons.id, onShown)))
          .orderBy(asc(persons.name), asc(persons.id))
          .limit(SEARCH_PEOPLE)
      : [];
    return c.json({ events: found, total, hosts: foundHosts.map((h): HostCard => ({ id: h.id, slug: h.slug, name: h.name, kind: h.kind, city: h.city, verified: !!h.verifiedAt, logo: h.logo })), people });
  });

  // GET /public/places?lat&lng&in: places to play (Play). A public, live Venue host (as /public/venues/:hostId/slots reads it)
  // with a venue row and at least one live station; nearest first with a point, else by name. With `in`, hosts in that city.
  app.get("/public/places", maybe, async (c) => {
    const whose = whoseFor(c);
    const w = Where.and(In).safeParse(c.req.query());
    if (!w.success) return invalid(c);
    const p = whose === demoHost ? null : pointOf(w.data);
    const dist = distance(p, venues.lat, venues.lng);
    const rows = await db
      .select({
        id: hosts.id, slug: hosts.slug, name: hosts.name, kind: hosts.kind, city: hosts.city, verifiedAt: hosts.verifiedAt, logo: hosts.logo,
        area: venues.area, week: venues.week, banner: hosts.banner, gaming: sql<boolean>`bool_and(${stations.tile} = 'gaming')`, names: sql<string>`string_agg(distinct ${stations.name}, ', ' order by ${stations.name})`, dist,
      })
      .from(venues)
      .innerJoin(hosts, eq(hosts.id, venues.hostId))
      .innerJoin(stations, and(eq(stations.hostId, venues.hostId), sql`${stations.archivedAt} is null`))
      .where(and(whose, eq(hosts.kind, "venue"), w.data.in ? sameCity(hosts.city, w.data.in) : undefined))
      .groupBy(hosts.id, venues.hostId)
      .orderBy(...(p ? [asc(dist)] : []), asc(hosts.name), asc(hosts.id))
      .limit(PLACES_CAP); // ponytail: capped at 100; page when there are more
    // The cheapest hour and the next free start, for the first of them: every live station, and who has it from now on.
    const first = rows.slice(0, PLACES_PRICED);
    const t = now();
    const units = first.length ? await db.select().from(stations).where(and(inArray(stations.hostId, first.map((r) => r.id)), isNull(stations.archivedAt))) : [];
    // Today's opening ends by 6 AM tomorrow at the latest, so nothing after a day and a bit can be in its way.
    const had = units.length
      ? await db.select().from(stationClaims).where(and(inArray(stationClaims.stationId, units.map((s) => s.id)), gt(stationClaims.endsAt, at()), lt(stationClaims.startsAt, new Date(t + 2 * DAY)), or(ne(stationClaims.status, "held"), gt(stationClaims.holdEndsAt, at()))))
      : [];
    const claims = new Map<string, ReturnType<typeof toClaim>[]>(); // by station, so a place looks through its own alone
    for (const c of had.map(toClaim)) claims.set(c.stationId, [...(claims.get(c.stationId) ?? []), c]);
    const open = (r: (typeof rows)[number]): Pick<PlaceCard, "fromPaise" | "pricesVary" | "freeFrom"> => {
      const its = units.filter((s) => s.hostId === r.id);
      if (!its.length) return {};
      const free = nextFree(its.flatMap((s) => claims.get(s.id) ?? []), r.week, its.map((s): Station => ({ id: s.id, step: s.step as Station["step"], count: s.count })), t);
      const prices = its.flatMap((s) => [s.pricePaise, s.offPeakPaise ?? s.pricePaise]);
      const fromPaise = Math.min(...prices);
      return { fromPaise, pricesVary: prices.some((p) => p > fromPaise), ...(free !== undefined && { freeFrom: free === null ? null : new Date(free).toISOString() }) };
    };
    const places = rows.map((r, i): PlaceCard => ({
      ...(i < PLACES_PRICED && open(r)),
      id: r.id, slug: r.slug, name: r.name, kind: r.kind, city: r.city, verified: !!r.verifiedAt, logo: r.logo,
      tile: r.gaming ? "gaming" : "sports", area: r.area, stations: r.names, banner: r.banner, distanceKm: km(r.dist),
    }));
    return c.json({ places });
  });

  // GET /public/big: the web Home's Big ones coming up. Listed events starting on India days 8 to 90 (today is day 1, so
  // nothing What's on shows) with 50+ confirmed seats across every tier; most taken first, then soonest, top 4.
  // Capacity never ranks. The seats bar (only when every tier is capped and 25%+ taken) is the web's, from `tiers` and `taken`.
  // A minute old at most.
  // ponytail: sums every confirmed booking in the window per call; memo it or keep a counter if it shows in slow logs.
  app.get("/public/big", async (c) => {
    const today = span("today", now())[1] - DAY;
    const big = { from: new Date(today + BIG_FROM * DAY), to: new Date(today + BIG_TO * DAY), starts: true };
    const taken = sql<number>`sum(${bookings.quantity})::int`;
    const top = await db
      .select({ id: events.id, taken })
      .from(events)
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .innerJoin(bookings, and(eq(bookings.eventId, events.id), eq(bookings.status, "confirmed")))
      .where(and(listed(at(), big), gte(events.startsAt, big.from), lt(events.startsAt, big.to)))
      .groupBy(events.id)
      .having(sql`sum(${bookings.quantity}) >= ${BIG_FLOOR}`)
      .orderBy(desc(taken), asc(events.startsAt), asc(events.id))
      .limit(BIG_SHOWN);
    // Listed again: one cancelled or hidden between the two reads drops out.
    const found = top.length ? await cards(db, { where: and(listed(at(), big), inArray(events.id, top.map((r) => r.id))), order: [], now: now() }) : [];
    c.header("cache-control", "public, max-age=60");
    return c.json({ events: top.flatMap((r): BigEvent[] => found.filter((e) => e.id === r.id).map((e) => ({ ...e, taken: r.taken }))) });
  });

  // GET /public/loved: the web Home's Most loved this month. A counted love (countedLoves) on an event that ended in the
  // last 30 days, made in those 30 days (the end keeps a re-love from holding an old event up).
  // A host gets those on its own events and the ones it's an act on (each event once); a person those on events they're on.
  // 10 or more, hosts and people together, most first, then name, top 9. A minute old at most.
  // `next`: each one's soonest event on or coming up (a host's own or one it's an act on; a person's one they're on), else
  // null. Published, public, on a visible host, not ended; a series' dates each count, as line-ups are per date.
  // ponytail: counts every love in the window per call; memo it or keep a counter if it shows in slow logs.
  app.get("/public/loved", async (c) => {
    const stamp = at().toISOString();
    const since = new Date(now() - LOVED_DAYS * DAY).toISOString();
    const counted = sql`${countedLoves(stamp)} and ${events.endsAt} > ${since}::timestamptz and ${eventLoves.createdAt} > ${since}::timestamptz`;
    const rows = (await db.execute(sql`with counted as (${counted}),
      credit as (select event_id, host_id from counted union select ${eventActs.eventId}, ${eventActs.hostId} from ${eventActs} where ${eventActs.eventId} in (select event_id from counted))
      select * from (
        select 'host' as kind, ${hosts.id} as id, ${hosts.slug} as slug, ${hosts.name} as name, ${hosts.kind} as line, ${hosts.logo} as logo, count(*)::int as loves
        from credit join counted using (event_id) join ${hosts} on ${hosts.id} = credit.host_id
        where ${visible} group by ${hosts.id} having count(*) >= ${LOVED_FLOOR}
        union all
        select 'person', ${persons.id}, null, ${persons.name}, ${persons.headline}, null, count(*)::int
        from ${eventPeople} join counted on counted.event_id = ${eventPeople.eventId} join ${persons} on ${persons.id} = ${eventPeople.personId}
        group by ${persons.id} having count(*) >= ${LOVED_FLOOR}
      ) ranked order by loves desc, name asc, id asc limit ${LOVED_SHOWN}`)) as unknown as { kind: "host" | "person"; id: string; slug: string; name: string; line: string; logo: string | null; loves: number }[];
    const onNow = and(eq(events.status, "published"), eq(events.visibility, "public"), visible, gt(events.endsAt, at()));
    const soonest = rows.length
      ? ((await db.execute(sql`select distinct on (o.owner) o.owner, ${events.id} as id from ${events} join ${hosts} on ${hosts.id} = ${events.hostId}
          cross join lateral (select ${events.hostId} as owner union select ${eventActs.hostId} from ${eventActs} where ${eventActs.eventId} = ${events.id}
            union select ${eventPeople.personId} from ${eventPeople} where ${eventPeople.eventId} = ${events.id}) o
          where ${onNow} and o.owner in (${sql.join(rows.map((r) => sql`${r.id}::uuid`), sql`, `)})
          order by o.owner, ${events.startsAt}, ${events.id}`)) as unknown as { owner: string; id: string }[])
      : [];
    const nexts = soonest.length ? await cards(db, { where: and(onNow, inArray(events.id, soonest.map((r) => r.id))), order: [], now: now() }) : [];
    const next = (id: string) => nexts.find((e) => e.id === soonest.find((s) => s.owner === id)?.id) ?? null;
    const kinds: Record<string, string> = HOST_KINDS;
    const items = rows.map((r): LovedItem =>
      r.kind === "host"
        ? { kind: "host", id: r.id, slug: r.slug, name: r.name, line: kinds[r.line] ?? r.line, logo: r.logo, loves: r.loves, next: next(r.id) }
        : { kind: "person", id: r.id, name: r.name, line: r.line, loves: r.loves, next: next(r.id) });
    c.header("cache-control", "public, max-age=60");
    return c.json({ items } satisfies Loved);
  });

  // GET /public/hosts/:slug/events: every upcoming listed event soonest first, then the latest 12 that have ended (not
  // cancelled, public), newest first. Any slug the host has had; a host that isn't public and live is 404.
  app.get("/public/hosts/:slug/events", maybe, async (c) => {
    const whose = whoseFor(c);
    if (!HostSlug.safeParse(c.req.param("slug")).success) return nothing(c);
    const [h] = await db
      .select({ id: hosts.id })
      .from(hostSlugs)
      .innerJoin(hosts, eq(hosts.id, hostSlugs.hostId))
      .where(and(eq(hostSlugs.slug, c.req.param("slug")), whose));
    if (!h) return nothing(c);
    const mine = eq(events.hostId, h.id);
    const upcoming = await cards(db, { where: and(listed(at(), undefined, whose), mine), order: [asc(events.startsAt), asc(events.id)], limit: 1000, now: now() }); // ponytail: no cap asked; 1000 only keeps a runaway host from loading everything
    const past = await cards(db, {
      where: and(mine, eq(events.status, "published"), eq(events.visibility, "public"), lte(events.endsAt, at())),
      order: [desc(events.startsAt), asc(events.id)],
      limit: PAST_SHOWN,
    });
    return c.json({ upcoming, past });
  });

  return app;
}

// One event as an iCalendar file (RFC 5545): UTC times, text escaped, CRLF line ends. A missing end is start + 2 hours.
// ponytail: long lines aren't folded at 75 octets; Apple, Google and Outlook all read them unfolded.
export function icsOf(
  e: { id: string; slug: string; title: string; startsAt: Date; endsAt: Date | null; venue: string | null; address: string | null; area: string | null; city: string | null; online: boolean; host: string },
  now: number,
) {
  const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  // Any line break (CRLF, CR or LF) is a literal \n; other control characters and the Unicode line and paragraph
  // separators are dropped, so no text can end a line or start a property of its own.
  const esc = (s: string) =>
    s
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "");
  const url = `https://heyorbit.in/event/${e.slug}`;
  const place = e.venue ? [e.venue, e.address, e.area, e.city].filter(Boolean).join(", ") : e.online ? "Online" : null;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Orbit//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@heyorbit.in`,
    `DTSTAMP:${utc(new Date(now))}`,
    `DTSTART:${utc(e.startsAt)}`,
    `DTEND:${utc(e.endsAt ?? new Date(e.startsAt.getTime() + 2 * 3600_000))}`,
    `SUMMARY:${esc(e.title)}`,
    ...(place ? [`LOCATION:${esc(place)}`] : []),
    `URL:${url}`,
    `DESCRIPTION:${esc(`By ${e.host} on Orbit. ${url}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
