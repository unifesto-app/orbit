import { and, asc, count, countDistinct, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, max, ne, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  type BannerSaved, EditHost, type GalaxyHostFile, type GalaxyHostRow, type GalaxyHosts, type GalaxySeats, hasClip, type HostClosing, HostSlug, type HostPage, type HostVerification, type LogoSaved, type NoticeKind, PHOTO_MAX_BYTES, type PublicHost, SetParent, type StaffPage, StaffReason,
  VerifyHost, type VerifyNeed,
} from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { auditLog, bookings, eventRequests, events, follows, hosts, hostSlugs, payments, payouts, refundRequests, refunds, stationClaims, stations, teamRoles, users, venueAsks, venues } from "../db/schema.ts";
import { askedPage, type Env, fail, invalid, isUuid, maybeSignedIn, type Notify, listPage, parse, signedIn, taken } from "../http.ts";
import { contentImage, drop, linkOf, type Media, newKey, squareImage } from "../media.ts";
import { adminsOf, changeable, holdersOf, holdIfUnanswered, masked, onHost, ownHost, requirePage, seatLive, type StaffEnv, teamOf, tell } from "../roles/access.ts";
import { closeArchived, ownershipOf, tellClosed } from "./owner.ts";
import { type Action, isBusy, parentRule, statusRule } from "./rules.ts";
import { demoHost, isReview, realHost, seesDemo } from "../auth/review.ts";
import { lovesOf } from "../events/public.ts";
import { UNPUBLISHED } from "../events/rules.ts";
import { agreementOf } from "../sign/routes.ts";
import { asksOf, keepsHold } from "../slots/asks.ts";
import { OPEN_ASK } from "../payments/refund-requests.ts";

// Hosts without events: profile, owner status, follows and the public read, and Galaxy's host tools
// (Orbit flows: Hosts, Galaxy, Discover and Roles).

type Deps = { db: Db; notify: Notify; secret: string; now?: () => number; media?: Media };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Host = typeof hosts.$inferSelect;

const SHOWN_FROM = 10; // Discover decision 16: a host's follower count shows from 10
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const TOO_BIG = "That image is over 5 MB.";
const visible = and(eq(hosts.visibility, "public"), eq(hosts.status, "live")); // what the public sees

// A staff action on a host: its Admins hear it, and every holder of the page it was done on (Hosts, or Events for an
// event), who see what staff do (as in Roles).
export async function sayStaff(
  db: Db, notify: Notify, at: Date, h: { id: string; name: string }, kind: NoticeKind, extra: Record<string, unknown>, action: string, reason: string, by: string,
  page: StaffPage = "hosts",
) {
  await tell(notify, await adminsOf(db, h.id), kind, { hostId: h.id, hostName: h.name, ...extra });
  await tell(notify, await holdersOf(db, [page], at), "staffRiskyAction", { action, hostId: h.id, reason, by });
}

// What stands between the owner and pausing or archiving (pause and archive's `busy`, and GET /hosts/:id/closing):
// published events with a confirmed booking that haven't ended, a venue's paid slot bookings still ahead (checked in
// and not ended is someone playing now; a hold paid after the pause is refused and refunded, slots/hold.ts), the
// published events it holds hours for (API25; its own booked ones are counted already, an archived host's never), refunds not yet processed
// and refund asks not yet answered (B9), and payouts asked for. Each kind of booking gives its three soonest; the merge keeps three.
export async function closingOf(q: Db | Tx, hostId: string, now: Date): Promise<HostClosing> {
  const ev = and(eq(events.hostId, hostId), eq(events.status, "published"), gt(events.endsAt, now));
  const evFirst = await q
    .select({ id: events.id, name: events.title, startsAt: events.startsAt, endsAt: events.endsAt, booked: sql<number>`sum(${bookings.quantity})::int` })
    .from(events)
    .innerJoin(bookings, and(eq(bookings.eventId, events.id), eq(bookings.status, "confirmed")))
    .where(ev)
    .groupBy(events.id)
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(3);
  const [evAll] = await q
    .select({ n: countDistinct(events.id), last: max(events.endsAt) })
    .from(events)
    .innerJoin(bookings, and(eq(bookings.eventId, events.id), eq(bookings.status, "confirmed")))
    .where(ev);
  const sl = and(eq(stations.hostId, hostId), eq(stationClaims.kind, "booking"), inArray(stationClaims.status, ["paid", "checked_in"]), gt(stationClaims.endsAt, now));
  const slFirst = await q
    .select({ id: stationClaims.id, name: stations.name, startsAt: stationClaims.startsAt, endsAt: stationClaims.endsAt, booked: stationClaims.count })
    .from(stationClaims)
    .innerJoin(stations, eq(stations.id, stationClaims.stationId))
    .where(sl)
    .orderBy(asc(stationClaims.startsAt), asc(stationClaims.id))
    .limit(3);
  const [slAll] = await q.select({ n: count(), last: max(stationClaims.endsAt) }).from(stationClaims).innerJoin(stations, eq(stations.id, stationClaims.stationId)).where(sl);
  const held = and(
    eq(venueAsks.venueHostId, hostId), eq(venueAsks.status, "held"), keepsHold, gt(events.endsAt, now),
    or(ne(events.hostId, hostId), sql`not exists (select 1 from ${bookings} where ${bookings.eventId} = ${events.id} and ${bookings.status} = 'confirmed')`),
  );
  const heldFirst = await q
    .select({ id: venueAsks.id, name: events.title, startsAt: venueAsks.startsAt, endsAt: venueAsks.endsAt, booked: sql<number>`jsonb_array_length(${venueAsks.units})` })
    .from(venueAsks)
    .innerJoin(events, eq(events.id, venueAsks.eventId))
    .where(held)
    .orderBy(asc(venueAsks.startsAt), asc(venueAsks.id))
    .limit(3);
  const [heldAll] = await q.select({ n: count(), last: max(venueAsks.endsAt) }).from(venueAsks).innerJoin(events, eq(events.id, venueAsks.eventId)).where(held);
  const [rf] = await q
    .select({ n: count() })
    .from(refunds)
    .innerJoin(payments, eq(payments.id, refunds.paymentId))
    .where(and(eq(payments.hostId, hostId), ne(refunds.status, "processed")));
  const [ra] = await q
    .select({ n: count() })
    .from(refundRequests)
    .innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
    .innerJoin(events, eq(events.id, refundRequests.eventId))
    .where(and(eq(events.hostId, hostId), OPEN_ASK));
  const [po] = await q
    .select({ n: count(), sum: sql<number>`coalesce(sum(${payouts.amountPaise}), 0)`.mapWith(Number) })
    .from(payouts)
    .where(and(eq(payouts.hostId, hostId), eq(payouts.status, "requested")));
  const all = [...evFirst.map((b) => ({ kind: "event" as const, ...b, startsAt: b.startsAt! })), ...[...slFirst, ...heldFirst].map((b) => ({ kind: "slot" as const, ...b }))]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .slice(0, 3);
  // The statements don't share a snapshot: a cancel between a first-three read and its count could leave the count short.
  // Never fewer than were listed, so `more` stays at 0 or above and what's listed stays busy.
  const n = Math.max(evAll!.n + slAll!.n + heldAll!.n, all.length);
  const last = [evAll!.last, slAll!.last, heldAll!.last].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
  const blockers = { bookings: n, refunds: rf!.n + ra!.n, payouts: po!.n };
  return {
    busy: isBusy(blockers),
    bookings: all.map((b) => ({ ...b, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt!.toISOString() })),
    more: n - all.length,
    lastEndsAt: last?.toISOString() ?? null,
    refunds: rf!.n + ra!.n,
    payout: po!.n ? { amountPaise: po!.sum, count: po!.n } : null,
  };
}

// API25: while a host was archived its venue could let its live event's hold go, or close. Restored, such an event is a
// draft again, not on sale at a venue that isn't holding it. Nobody has a ticket: archive refuses while one is confirmed,
// and an archived host's events take no booking (seatCheck's `openable`); money still landing on an older order goes back.
// Locks: the host (the caller's), its events, then their venues' hosts (shared, as publish does), so a release or a
// venue's pause at the same moment is either seen here or sees the live event.
async function dropUnheld(tx: Tx, hostId: string, at: Date) {
  const live = await tx
    .select({ id: events.id, venueHostId: events.venueHostId })
    .from(events)
    .where(and(eq(events.hostId, hostId), eq(events.status, "published"), gt(events.endsAt, at), isNotNull(events.venueHostId), isNull(events.seriesId)))
    .orderBy(asc(events.id))
    .for("update");
  if (!live.length) return;
  const asked = await asksOf(tx, live.map((e) => e.id));
  const venueHosts = await tx.select({ id: hosts.id, status: hosts.status }).from(hosts).where(inArray(hosts.id, live.map((e) => e.venueHostId!))).orderBy(asc(hosts.id)).for("share");
  const open = new Set(venueHosts.filter((v) => v.status === "live").map((v) => v.id));
  const drop = live.filter((e) => !open.has(e.venueHostId!) || asked.get(e.id)?.ask?.status !== "held").map((e) => e.id);
  if (drop.length) await tx.update(events).set({ ...UNPUBLISHED, updatedAt: at }).where(inArray(events.id, drop));
}

// What a host still needs before it can ask Orbit to verify it (EVENT23), in VERIFY_NEEDS' order.
export const verifyNeeds = (h: Host): VerifyNeed[] => [
  ...(h.logo ? [] : ["logo" as const]),
  ...(h.about?.trim() ? [] : ["about" as const]),
  ...(h.visibility === "public" ? [] : ["public" as const]),
  ...(h.status === "live" ? [] : ["live" as const]),
];

// Where a host stands on being verified, for its Admins: the tick, however it got there, else its last ask. A decline is
// over once staff verified the host after it: the tick went for another reason (a new name, or staff took it off).
export async function verificationOf(q: Db | Tx, h: Host): Promise<HostVerification> {
  const none = { at: null, link: null, reason: null, missing: verifyNeeds(h) };
  if (h.verifiedAt) return { ...none, state: "verified", at: h.verifiedAt.toISOString() };
  const [r] = await q.select().from(eventRequests).where(and(eq(eventRequests.hostId, h.id), eq(eventRequests.kind, "verify"))).orderBy(desc(eventRequests.createdAt)).limit(1);
  if (r?.status === "open") return { ...none, state: "asked", at: r.createdAt.toISOString(), link: r.link };
  if (r?.status === "declined") {
    const later = and(eq(auditLog.targetHost, h.id), eq(auditLog.action, "hosts.verify"), gte(auditLog.at, r.decidedAt!));
    const [verified] = await q.select({ id: auditLog.id }).from(auditLog).where(later).limit(1);
    if (!verified) return { ...none, state: "declined", at: r.decidedAt!.toISOString(), link: r.link, reason: r.note };
  }
  return { ...none, state: "none" };
}

export function hostsRoutes({ db, notify, secret, now = Date.now, media }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  // Signed in when a token comes, so `following` can be filled; otherwise anyone may read.
  const maybe = maybeSignedIn(db, secret, now);
  const seen = (u: Env["Variables"]["user"] | undefined) => (seesDemo(u) ? or(visible, demoHost) : visible); // the hosts this caller can open and follow
  const at = () => new Date(now());
  const audit = (tx: Tx, row: Omit<typeof auditLog.$inferInsert, "at">) => tx.insert(auditLog).values({ ...row, at: at() });
  const say = (ids: string[], kind: NoticeKind, data: Record<string, unknown>) => tell(notify, ids, kind, data);
  const staffSays = (h: Host, kind: NoticeKind, extra: Record<string, unknown>, action: string, reason: string, by: string) =>
    sayStaff(db, notify, at(), h, kind, extra, action, reason, by);

  const followersOf = async (hostId: string) => (await db.select({ n: count() }).from(follows).where(eq(follows.hostId, hostId)))[0]!.n;
  // What the public and the team both read of a host. A parent or club that isn't public and live isn't shown.
  const profile = async (h: Host) => {
    const [parent] = h.parentId ? await db.select({ slug: hosts.slug, name: hosts.name }).from(hosts).where(and(eq(hosts.id, h.parentId), visible)) : [];
    const clubs = await db.select({ slug: hosts.slug, name: hosts.name }).from(hosts).where(and(eq(hosts.parentId, h.id), visible)).orderBy(hosts.name);
    return {
      id: h.id, slug: h.slug, name: h.name, kind: h.kind as HostPage["kind"], city: h.city, verified: !!h.verifiedAt,
      about: h.about, website: h.website, clip: h.clip, logo: h.logo, banner: h.banner, parent: parent ?? null, clubs,
    };
  };
  const pageOf = async (h: Host, u: Env["Variables"]["user"], seat: typeof teamRoles.$inferSelect): Promise<HostPage> => ({
    ...(await profile(h)), status: h.status, visibility: h.visibility, suspendReason: h.suspendReason, followers: await followersOf(h.id), owner: h.ownerId === u.id,
    feePlan: h.feePlan, ...(seat.role === "admin" ? { verification: await verificationOf(db, h), ownership: await ownershipOf(db, h, u, seat.startedAt!, now()) } : {}),
  });

  // ---------- The host's own team ----------

  // GET /hosts/:id: anyone with a started seat. Followers are exact here.
  app.get("/hosts/:id", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    return t ? c.json(await pageOf(t.host, c.var.user, t.mine)) : nothing(c);
  });

  // PATCH /hosts/:id: Admins edit the profile. Renaming removes verification (Hosts flow); a new link keeps the old.
  app.patch("/hosts/:id", auth, async (c) => {
    const b = await parse(c, EditHost);
    if (!b) return invalid(c);
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    if (t?.mine.role !== "admin") return nothing(c);
    const { host } = t;
    if (!changeable(host)) return fail(c, 409, "hostClosed", "This host can't be edited right now.");
    try {
      // The host and the person's seat are read again under a lock: a suspension or removal that landed since the
      // first read stands.
      const done = await db.transaction(async (tx) => {
        const [cur] = await tx.select().from(hosts).where(eq(hosts.id, host.id)).for("update");
        const [seat] = await tx
          .select({ id: teamRoles.id })
          .from(teamRoles)
          .where(and(eq(teamRoles.hostId, host.id), eq(teamRoles.userId, c.var.user.id), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
        if (!seat) return "gone" as const;
        if (!changeable(cur!)) return "closed" as const;
        // A review account's host, or one a reviewer runs, stays private (auth/review.ts): their test events never
        // reach Orbit, whoever else is on its team.
        if (b.visibility === "public") {
          const [owner] = await tx.select({ review: users.review }).from(users).where(eq(users.id, cur!.ownerId));
          if (isReview(owner!) || isReview(c.var.user)) return "review" as const;
        }
        // A Venue with its counter set up, or a Desk seat that has started, stays a Venue: as anything else its bookings
        // couldn't be checked in or released (slots routes answer only Venue hosts). A waiting Desk invite doesn't count:
        // accept refuses on a host that's no longer a Venue.
        if (b.kind !== undefined && b.kind !== "venue" && cur!.kind === "venue") {
          const [v] = await tx.select({ id: venues.hostId }).from(venues).where(eq(venues.hostId, host.id));
          const [desk] = await tx
            .select({ id: teamRoles.id })
            .from(teamRoles)
            .where(and(eq(teamRoles.hostId, host.id), eq(teamRoles.role, "crew"), isNull(teamRoles.eventId), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
          if (v || desk) return "venue" as const;
        }
        if (b.slug && b.slug !== cur!.slug) {
          // Every slug stays held by its host: its own old one is free to come back to, anyone else's is not.
          const [got] = await tx
            .insert(hostSlugs)
            .values({ slug: b.slug, hostId: host.id, createdAt: at() })
            .onConflictDoUpdate({ target: hostSlugs.slug, set: { hostId: host.id }, setWhere: eq(hostSlugs.hostId, host.id) })
            .returning();
          if (!got) return "taken" as const;
        }
        // The fee plan is money: who changed it and from what is kept, as staff's changes are.
        if (b.feePlan !== undefined && b.feePlan !== cur!.feePlan)
          await audit(tx, { actorId: c.var.user.id, action: "hosts.feePlan", targetHost: host.id, data: { from: cur!.feePlan, to: b.feePlan } });
        const renamed = b.name !== undefined && b.name !== cur!.name;
        await tx
          .update(hosts)
          .set({ ...b, ...(renamed ? { verifiedAt: null, verifiedBy: null } : {}), updatedAt: at() })
          .where(eq(hosts.id, host.id));
        return "done" as const;
      });
      if (done === "gone") return nothing(c);
      if (done === "closed") return fail(c, 409, "hostClosed", "This host can't be edited right now.");
      if (done === "taken") return fail(c, 409, "linkTaken", "That link is taken. Try another.");
      if (done === "review") return fail(c, 409, "reviewPrivate", "A demo host stays private.");
      if (done === "venue") return fail(c, 409, "stillVenue", "This Venue takes bookings by the hour, so it stays a Venue.");
    } catch (e) {
      if (taken(e)) return fail(c, 409, "linkTaken", "That link is taken. Try another.");
      throw e;
    }
    const [h] = await db.select().from(hosts).where(eq(hosts.id, host.id));
    return c.json(await pageOf(h!, c.var.user, t.mine));
  });

  // POST /hosts/:id/pause | resume | archive | restore: the owner only. A suspended host is staff's to lift. The host row
  // is locked FOR UPDATE while pause and archive count what's in the way and move: a ticket booking holds it shared
  // (bookings.ts seatCheck) and a slot hold too (slots/hold.ts), so one mid-flight is waited for and counted, and one
  // after waits and finds the host no longer live. FOR UPDATE, not NO KEY UPDATE, so a payout ask already inserting (its
  // row points at the host) is waited for and counted. An ask that starts after finds the host closed: askPayout reads it
  // again under the host's lock (payments/galaxy.ts). Restore counts nothing, so it takes NO KEY UPDATE, which staff
  // writing an audit row under an event's lock don't wait for.
  for (const action of ["pause", "resume", "archive", "restore"] as Action[])
    app.post(`/hosts/:id/${action}`, auth, async (c) => {
      const t = await teamOf(db, c.req.param("id"), c.var.user.id);
      if (!t || t.host.ownerId !== c.var.user.id) return nothing(c);
      const { host } = t;
      const done = await db.transaction(async (tx) => {
        const [cur] = await tx.select().from(hosts).where(eq(hosts.id, host.id)).for(action === "restore" ? "no key update" : "update");
        if (cur!.ownerId !== c.var.user.id) return "gone" as const;
        const closing = action === "pause" || action === "archive" ? await closingOf(tx, host.id, at()) : null;
        const blockers = closing ? { bookings: closing.bookings.length + closing.more, refunds: closing.refunds, payouts: closing.payout?.count ?? 0 } : { bookings: 0, refunds: 0, payouts: 0 };
        const ok = statusRule(cur!.status, action, blockers);
        if (!ok.ok) return { error: ok.error, status: cur!.status, closing };
        await tx.update(hosts).set({ status: ok.to, updatedAt: at() }).where(eq(hosts.id, host.id));
        if (action === "restore") await dropUnheld(tx, host.id, at());
        return { to: ok.to, name: cur!.name, shut: action === "archive" ? await closeArchived(tx, host.id, c.var.user.id, at()) : null }; // EVENT27
      });
      if (done === "gone") return nothing(c);
      if ("error" in done)
        return done.error === "busy"
          ? fail(c, 409, "busy", "Not yet. Wait until every booking has ended and no refund or payout is open.", done.closing!)
          : fail(c, 409, "notNow", `You can't ${action} a host that is ${done.status}.`);
      await say((await adminsOf(db, host.id)).filter((id) => id !== c.var.user.id), "hostStatus", { hostId: host.id, hostName: done.name, status: done.to });
      if (done.shut) await tellClosed(db, notify, done.shut, c.var.user.id, at(), "archived");
      return c.json({ id: host.id, status: done.to });
    });

  // GET /hosts/:id/closing: the owner only (anyone else, Admins too, gets the same 404 as the actions).
  app.get("/hosts/:id/closing", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    if (!t || t.host.ownerId !== c.var.user.id) return nothing(c);
    return c.json(await closingOf(db, t.host.id, at()));
  });

  // ---------- Logo and banner (HQ-look B1) ----------

  // Swaps the host's logo or banner under the host's lock, with the Admin seat read again (as PATCH does), and hands back
  // the old link to delete after the commit. "gone" and "closed" are refusals; nothing changed.
  const setImage = (hostId: string, userId: string, field: "logo" | "banner", link: string | null) =>
    db.transaction(async (tx) => {
      const [cur] = await tx.select().from(hosts).where(eq(hosts.id, hostId)).for("update");
      const [seat] = await tx
        .select({ id: teamRoles.id })
        .from(teamRoles)
        .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.userId, userId), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
      if (!cur || !seat) return "gone" as const;
      if (!changeable(cur)) return "closed" as const;
      await tx.update(hosts).set({ [field]: link, updatedAt: at() }).where(eq(hosts.id, hostId));
      return { was: cur[field] };
    });
  const saved = (field: "logo" | "banner", link: string | null): LogoSaved | BannerSaved => (field === "logo" ? { logo: link } : { banner: link });
  const hostClosed = (c: Context) => fail(c, 409, "hostClosed", "This host can't be edited right now.");
  const adminOf = async (c: Context<StaffEnv>) => {
    const t = await teamOf(db, c.req.param("id") ?? "", c.var.user.id);
    return t?.mine.role === "admin" ? t.host : null;
  };

  // The image from the form's `image`, resaved as a WebP in its shape, never cropped. The new file goes in first; a
  // refusal or a throw removes it again, and the old one is deleted only after the commit.
  const upload = async (c: Context<StaffEnv>, field: "logo" | "banner") => {
    const host = await adminOf(c);
    if (!host) return nothing(c);
    if (!media) return fail(c, 503, "notSetUp", "Uploads aren't working right now. Try again later.");
    if (!changeable(host)) return hostClosed(c);
    const file = (await c.req.parseBody().catch(() => null))?.image;
    if (!(file instanceof File)) return invalid(c);
    if (file.size > PHOTO_MAX_BYTES) return fail(c, 413, "tooBig", TOO_BIG);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const image = field === "logo" ? await squareImage(bytes) : await contentImage(bytes, "wide");
    if ("error" in image) {
      if (image.error === "notSquare") return fail(c, 400, "wrongShape", "The logo needs to be square. Crop it square and try again.");
      if (image.error === "wrongShape") return fail(c, 400, "wrongShape", "That image isn't 4:3. Make it 1200 × 900.");
      if (image.error === "tooSmall") return fail(c, 400, "tooSmall", "That image is too small to look sharp on a phone. Make it 1200 × 900.");
      return fail(c, 400, "notImage", "That file isn't an image we can use. Choose a JPG, PNG or WebP.");
    }
    const key = newKey("hosts", host.id);
    await media.files.put(key, image.bytes, "image/webp");
    const link = linkOf(media, key);
    const unused = () => media.files.remove(key).catch((e) => console.error(`[media] couldn't delete ${key}`, e));
    const done = await setImage(host.id, c.var.user.id, field, link).catch(async (e) => {
      await unused();
      throw e;
    });
    if (done === "gone" || done === "closed") {
      await unused();
      return done === "gone" ? nothing(c) : hostClosed(c);
    }
    await drop(media, done.was, "hosts", host.id); // committed: only the old file goes
    return c.json(saved(field, link));
  };
  // Clearing: already none is fine.
  const clear = async (c: Context<StaffEnv>, field: "logo" | "banner") => {
    const host = await adminOf(c);
    if (!host) return nothing(c);
    if (!changeable(host)) return hostClosed(c);
    const done = await setImage(host.id, c.var.user.id, field, null);
    if (done === "gone") return nothing(c);
    if (done === "closed") return hostClosed(c);
    if (media) await drop(media, done.was, "hosts", host.id);
    return c.json(saved(field, null));
  };
  const tooBig = bodyLimit({ maxSize: PHOTO_MAX_BYTES + 16 * 1024, onError: (c) => fail(c, 413, "tooBig", TOO_BIG) });

  // PUT /hosts/:id/logo: square. PUT /hosts/:id/banner: 4:3, at least 800 wide. DELETE either clears it.
  app.put("/hosts/:id/logo", tooBig, auth, (c) => upload(c, "logo"));
  app.put("/hosts/:id/banner", tooBig, auth, (c) => upload(c, "banner"));
  app.delete("/hosts/:id/logo", auth, (c) => clear(c, "logo"));
  app.delete("/hosts/:id/banner", auth, (c) => clear(c, "banner"));

  // ---------- Follows (Discover flow: Follow keeps a host, gives no role) ----------

  // POST /hosts/:id/follow: only a public, live host can be followed.
  app.post("/hosts/:id/follow", auth, async (c) => {
    const id = c.req.param("id");
    const [h] = isUuid(id) ? await db.select({ id: hosts.id }).from(hosts).where(and(eq(hosts.id, id), seen(c.var.user))) : [];
    if (!h) return nothing(c);
    await db.insert(follows).values({ userId: c.var.user.id, hostId: h.id, createdAt: at() }).onConflictDoNothing();
    return c.json({ following: true });
  });

  // DELETE /hosts/:id/follow: whatever the host's state.
  app.delete("/hosts/:id/follow", auth, async (c) => {
    const id = c.req.param("id");
    if (isUuid(id)) await db.delete(follows).where(and(eq(follows.userId, c.var.user.id), eq(follows.hostId, id)));
    return c.body(null, 204);
  });

  // GET /me/follows: newest first. Hosts gone private, paused, suspended or archived are hidden, never deleted.
  // `notify`: whether the host's new events push and email (all) or only reach the inbox (off).
  app.get("/me/follows", auth, async (c) =>
    c.json(
      (
        await db
          .select({ id: hosts.id, slug: hosts.slug, name: hosts.name, city: hosts.city, verifiedAt: hosts.verifiedAt, logo: hosts.logo, notify: follows.notify })
          .from(follows)
          .innerJoin(hosts, eq(hosts.id, follows.hostId))
          .where(and(eq(follows.userId, c.var.user.id), seen(c.var.user)))
          .orderBy(desc(follows.createdAt))
      ).map(({ verifiedAt, ...h }) => ({ ...h, verified: !!verifiedAt })),
    ),
  );

  // ---------- The public read ----------

  // GET /public/hosts/:slug: any slug the host has had finds it; the body carries the current one, so the client
  // redirects when it differs. Public reads live under /public so no host's link can collide with /hosts/:id/<word>.
  // Events come with the events slice.
  app.get("/public/hosts/:slug", maybe, async (c) => {
    if (!HostSlug.safeParse(c.req.param("slug")).success) return nothing(c); // a NUL or other odd text never reaches the query
    const [row] = await db
      .select({ host: hosts })
      .from(hostSlugs)
      .innerJoin(hosts, eq(hosts.id, hostSlugs.hostId))
      .where(and(eq(hostSlugs.slug, c.req.param("slug")), seen(c.var.user)));
    if (!row) return nothing(c);
    const userId = c.var.user?.id;
    const n = await followersOf(row.host.id);
    const following = userId ? (await db.select().from(follows).where(and(eq(follows.userId, userId), eq(follows.hostId, row.host.id)))).length > 0 : null;
    return c.json({ ...(await profile(row.host)), followers: n >= SHOWN_FROM ? n : null, following, clip: hasClip(row.host.kind) ? row.host.clip : null, loves: await lovesOf(db, now(), { host: row.host.id }) } satisfies PublicHost);
  });

  // ---------- Galaxy: Hosts and events ----------
  const hostsOnly = requirePage(db, now, "hosts");
  const teamsOnly = requirePage(db, now, "teams");
  const hostById = async (id: string) => (isUuid(id) ? ((await db.select().from(hosts).where(eq(hosts.id, id)))[0] ?? null) : null);

  // GET /galaxy/hosts?q=&page=: by exact slug (any it has had) or by name, A to Z; with no q, every host, newest first.
  // 50 a page, with the total; with no page (the HQ app), the first 20 found or the newest 50, as an array.
  app.get("/galaxy/hosts", auth, hostsOnly, async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    if (q.length === 1) return fail(c, 400, "invalid", "Type at least 2 characters.");
    const bySlug = inArray(hosts.id, db.select({ id: hostSlugs.hostId }).from(hostSlugs).where(eq(hostSlugs.slug, q.toLowerCase())));
    const where = q ? or(bySlug, ilike(hosts.name, `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`)) : realHost(hosts.id);
    const paged = askedPage(c);
    const rows = await db
      .select()
      .from(hosts)
      .where(where)
      .orderBy(...(q ? [hosts.name, hosts.id] : [desc(hosts.createdAt), desc(hosts.id)]))
      .limit(paged?.limit ?? (q ? 20 : 50))
      .offset(paged?.offset ?? 0);
    const out: GalaxyHostRow[] = rows.map((h) => ({ id: h.id, slug: h.slug, name: h.name, city: h.city, status: h.status, verified: !!h.verifiedAt }));
    if (!paged) return c.json(out);
    const [total] = await db.select({ n: count() }).from(hosts).where(where);
    return c.json({ hosts: out, total: total!.n, page: paged.page, pageSize: paged.limit } satisfies GalaxyHosts);
  });

  // GET /galaxy/hosts/:id: the staff page. Opening it is logged; the owner's contacts stay masked.
  app.get("/galaxy/hosts/:id", auth, hostsOnly, async (c) => {
    const h = await hostById(c.req.param("id"));
    if (!h) return nothing(c);
    const seats = await db
      .select({ userId: users.id, name: users.name, role: teamRoles.role })
      .from(teamRoles)
      .innerJoin(users, eq(users.id, teamRoles.userId))
      .where(and(eq(teamRoles.hostId, h.id), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNull(teamRoles.eventId)));
    const [owner] = await db.select().from(users).where(eq(users.id, h.ownerId));
    const [parent] = h.parentId ? await db.select({ id: hosts.id, slug: hosts.slug, name: hosts.name }).from(hosts).where(eq(hosts.id, h.parentId)) : [];
    const clubs = await db.select({ id: hosts.id, slug: hosts.slug, name: hosts.name, status: hosts.status }).from(hosts).where(eq(hosts.parentId, h.id)).orderBy(hosts.name);
    await db.transaction((tx) => audit(tx, { actorId: c.var.actor.id, action: "hosts.view", targetHost: h.id }));
    // Orbit's host agreement: null with none published; `signed` is the owner's latest, its PDF at /galaxy/signatures/:id/pdf.
    const a = await agreementOf(db, h);
    return c.json({
      id: h.id, slug: h.slug, name: h.name, kind: h.kind, city: h.city, about: h.about, website: h.website, logo: h.logo, banner: h.banner,
      status: h.status, visibility: h.visibility, suspendReason: h.suspendReason,
      verified: h.verifiedAt ? { at: h.verifiedAt.toISOString(), by: h.verifiedBy } : null,
      parent: parent ?? null, clubs, followers: await followersOf(h.id),
      team: seats.map((s) => ({ userId: s.userId, name: s.name, role: s.role, owner: s.userId === h.ownerId })),
      owner: masked(owner!),
      agreement: a.latest && { current: a.current, signed: a.signed && { id: a.signed.id, version: a.signed.version, at: a.signed.signedAt!.toISOString() } },
    } satisfies GalaxyHostFile);
  });

  // GET /galaxy/teams?page=: every started seat on every host's team, newest first: who runs which host, and who leads or
  // crews which event (`event`, until its check-in closes). Names only, as on a host's page, so like the host search it
  // isn't logged.
  app.get("/galaxy/teams", auth, teamsOnly, async (c) => {
    const { page, limit, offset } = listPage(c);
    const live = and(isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), seatLive(now()), realHost(teamRoles.hostId));
    const rows = await db
      .select({
        id: teamRoles.id, userId: users.id, name: users.name, role: teamRoles.role, since: teamRoles.startedAt, hostId: hosts.id, host: hosts.name, status: hosts.status,
        ownerId: hosts.ownerId, eventId: events.id, eventTitle: events.title,
      })
      .from(teamRoles)
      .innerJoin(users, eq(users.id, teamRoles.userId))
      .innerJoin(hosts, eq(hosts.id, teamRoles.hostId))
      .leftJoin(events, eq(events.id, teamRoles.eventId))
      .where(live)
      .orderBy(desc(teamRoles.startedAt), desc(teamRoles.id))
      .limit(limit)
      .offset(offset);
    const [total] = await db.select({ n: count() }).from(teamRoles).leftJoin(events, eq(events.id, teamRoles.eventId)).where(live);
    return c.json({
      seats: rows.map(({ ownerId, since, eventId, eventTitle, ...s }) => ({
        ...s, owner: ownerId === s.userId, since: since!.toISOString(), event: eventId ? { id: eventId, title: eventTitle! } : null,
      })),
      total: total!.n,
      page,
      pageSize: limit,
    } satisfies GalaxySeats);
  });

  // The host, once staff may act on it: they're not on its team, invited, or recently gone from it (Roles flow).
  const actable = async (c: Context<StaffEnv>, ...ids: string[]) => {
    for (const id of ids) if (await onHost(db, id, c.var.user, now())) return false;
    return true;
  };

  // POST /galaxy/hosts/:id/verify: carries the name staff saw. A rename since then refuses it (Hosts flow: renaming
  // removes verification), so the badge never lands on a name nobody checked.
  app.post("/galaxy/hosts/:id/verify", auth, hostsOnly, async (c) => {
    const b = await parse(c, VerifyHost);
    if (!b) return invalid(c);
    const h = await hostById(c.req.param("id"));
    if (!h) return nothing(c);
    if (!(await actable(c, h.id))) return ownHost(c);
    const done = await db.transaction(async (tx) => {
      const [cur] = await tx.select().from(hosts).where(eq(hosts.id, h.id)).for("update");
      // Its open ask to be verified (EVENT23) is answered with it, and nobody answers their own but the platform owner. The
      // host's row, then the ask's, as everywhere.
      const [ask] = await tx
        .select({ id: eventRequests.id, userId: eventRequests.userId })
        .from(eventRequests)
        .where(and(eq(eventRequests.hostId, h.id), eq(eventRequests.kind, "verify"), eq(eventRequests.status, "open")));
      if (ask?.userId === c.var.actor.id && !c.var.actor.owner) return "self" as const;
      // From an ask's page: only while that ask is this host's open one. Before the name and the tick, as it says more.
      if (b.askId && ask?.id !== b.askId) return "notOpen" as const;
      if (cur!.name !== b.name) return "changed" as const;
      if (cur!.verifiedAt) return "already" as const;
      await tx.update(hosts).set({ verifiedAt: at(), verifiedBy: c.var.actor.id, updatedAt: at() }).where(eq(hosts.id, h.id));
      if (ask) await tx.update(eventRequests).set({ status: "approved", decidedBy: c.var.actor.id, decidedAt: at(), updatedAt: at() }).where(eq(eventRequests.id, ask.id));
      await audit(tx, { actorId: c.var.actor.id, action: "hosts.verify", targetHost: h.id, reason: b.reason, data: { name: cur!.name } });
      return "done" as const;
    });
    if (done === "self") return fail(c, 403, "self", "Staff never answer their own request. Ask another staff member with this access.");
    if (done === "notOpen") return fail(c, 409, "notOpen", "That request isn't waiting for this answer any more.");
    if (done === "changed") return fail(c, 409, "changed", "The host changed its name since you opened it. Open it again and check.");
    if (done === "already") return fail(c, 409, "already", "That host is already verified.");
    await staffSays(h, "hostVerified", {}, "hosts.verify", b.reason, c.var.actor.id);
    return c.json({ id: h.id, verified: true });
  });

  // DELETE /galaxy/hosts/:id/verify
  app.delete("/galaxy/hosts/:id/verify", auth, hostsOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const h = await hostById(c.req.param("id"));
    if (!h) return nothing(c);
    if (!(await actable(c, h.id))) return ownHost(c);
    const done = await db.transaction(async (tx) => {
      const [row] = await tx.update(hosts).set({ verifiedAt: null, verifiedBy: null, updatedAt: at() }).where(and(eq(hosts.id, h.id), isNotNull(hosts.verifiedAt))).returning();
      if (row) await audit(tx, { actorId: c.var.actor.id, action: "hosts.unverify", targetHost: h.id, reason: b.reason });
      return row;
    });
    if (!done) return fail(c, 409, "notVerified", "That host isn't verified.");
    await staffSays(h, "hostUnverified", { reason: b.reason }, "hosts.unverify", b.reason, c.var.actor.id);
    return c.json({ id: h.id, verified: false });
  });

  // POST /galaxy/hosts/:id/suspend: from live, paused, archived, or held for want of an Admin. Tied to no account, so an account
  // coming back never lifts it (liftHostsOf only lifts holds tied to one).
  // ponytail: open payouts holding and refunds going to Orbit come with the Money slice.
  app.post("/galaxy/hosts/:id/suspend", auth, hostsOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const h = await hostById(c.req.param("id"));
    if (!h) return nothing(c);
    if (!(await actable(c, h.id))) return ownHost(c);
    const done = await db.transaction(async (tx) => {
      const [cur] = await tx.select().from(hosts).where(eq(hosts.id, h.id)).for("update");
      if (cur!.status === "suspended" && !cur!.suspendedWith) return "already" as const;
      // An archived host is suspended too, and a lift puts it back archived: the owner can't restore it meanwhile.
      const liftTo = cur!.status === "paused" || cur!.status === "archived" ? cur!.status : "live";
      await tx.update(hosts).set({ status: "suspended", suspendReason: b.reason, suspendedWith: null, liftTo, updatedAt: at() }).where(eq(hosts.id, h.id));
      await audit(tx, { actorId: c.var.actor.id, action: "hosts.suspend", targetHost: h.id, reason: b.reason, data: { from: cur!.status, liftTo } });
      return "done" as const;
    });
    if (done === "already") return fail(c, 409, "already", "That host is already suspended by staff.");
    await staffSays(h, "hostSuspended", { reason: b.reason }, "hosts.suspend", b.reason, c.var.actor.id);
    return c.json({ id: h.id, status: "suspended" });
  });

  // POST /galaxy/hosts/:id/lift: only a staff suspension. If every Admin is still suspended, it's held again at once.
  app.post("/galaxy/hosts/:id/lift", auth, hostsOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const h = await hostById(c.req.param("id"));
    if (!h) return nothing(c);
    if (!(await actable(c, h.id))) return ownHost(c);
    const status = await db.transaction(async (tx) => {
      const [cur] = await tx.select().from(hosts).where(eq(hosts.id, h.id)).for("update");
      if (cur!.status !== "suspended" || cur!.suspendedWith) return null;
      const to = cur!.liftTo ?? "live";
      await tx.update(hosts).set({ status: to, suspendReason: null, liftTo: null, updatedAt: at() }).where(eq(hosts.id, h.id));
      await holdIfUnanswered(tx, h.id, at());
      await audit(tx, { actorId: c.var.actor.id, action: "hosts.lift", targetHost: h.id, reason: b.reason, data: { to } });
      return (await tx.select({ status: hosts.status }).from(hosts).where(eq(hosts.id, h.id)))[0]!.status;
    });
    if (!status) return fail(c, 409, "notSuspended", "That host wasn't suspended by staff.");
    await staffSays(h, "hostLifted", {}, "hosts.lift", b.reason, c.var.actor.id);
    return c.json({ id: h.id, status });
  });

  // PUT /galaxy/hosts/:id/parent: make it a club of another host, one level deep (Hosts decision 3), or null to clear.
  app.put("/galaxy/hosts/:id/parent", auth, hostsOnly, async (c) => {
    const b = await parse(c, SetParent);
    if (!b) return invalid(c);
    const h = await hostById(c.req.param("id"));
    if (!h) return nothing(c);
    if (!(await actable(c, h.id, ...(b.parentId ? [b.parentId] : []), ...(h.parentId ? [h.parentId] : [])))) return ownHost(c);
    const out = await db.transaction(async (tx) => {
      // Both rows locked in id order, so two moves at once can't each pass the depth check or deadlock.
      const ids = [...new Set([h.id, ...(b.parentId ? [b.parentId] : [])])];
      const locked = await tx.select().from(hosts).where(inArray(hosts.id, ids)).orderBy(hosts.id).for("update");
      const parent = locked.find((r) => r.id === b.parentId) ?? null;
      if (b.parentId) {
        const [{ n }] = (await tx.select({ n: count() }).from(hosts).where(eq(hosts.parentId, h.id))) as [{ n: number }];
        const ok = parentRule({ id: h.id, hasClubs: n > 0 }, parent);
        if (!ok.ok) return ok.error;
      }
      const from = locked.find((r) => r.id === h.id)!.parentId;
      await tx.update(hosts).set({ parentId: b.parentId, updatedAt: at() }).where(eq(hosts.id, h.id));
      await audit(tx, { actorId: c.var.actor.id, action: "hosts.parent", targetHost: h.id, reason: b.reason, data: { from, to: b.parentId } });
      return parent?.name ?? null;
    });
    if (out === "self") return fail(c, 400, "self", "A host can't be its own parent.");
    if (out === "notFound") return fail(c, 404, "notFound", "Pick a host that exists and isn't archived.");
    if (out === "tooDeep") return fail(c, 409, "tooDeep", "A club can't have clubs of its own; Orbit hosts go one level deep.");
    await staffSays(h, "hostParentSet", { parentId: b.parentId, parentName: out }, "hosts.parent", b.reason, c.var.actor.id);
    return c.json({ id: h.id, parentId: b.parentId });
  });

  return app;
}
