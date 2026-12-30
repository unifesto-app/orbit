import { and, count, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { AskVerify, DecideRequest, type EventRequest, NewEventRequest, type RequestHost, RequestKind, RequestStatus, type StaffEventRequest, type StaffRequest, type StaffVerifyRequest, type VerifyNeed } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { auditLog, eventRequests, follows, hosts, users } from "../db/schema.ts";
import { fail, invalid, isUuid, listPage, type Notify, parse, signedIn, taken, type Tx } from "../http.ts";
import { newDraft } from "../events/routes.ts";
import { adminsOf, holdersOf, lock, onHost, ownHost, requirePage, type StaffEnv, teamOf, tell, tellQueue } from "../roles/access.ts";
import { isReview } from "../auth/review.ts";
import { isSuspended } from "../auth/sessions.ts";
import { NoContact, noContact, startHost } from "../roles/routes.ts";
import { answeredWith, followersOf, forStaff as ownerForStaff, hostForStaff, involved, ownersForStaff, ownRequest, senderOf, tellClosed } from "./owner.ts";
import { verificationOf, verifyNeeds } from "./routes.ts";

// Event Requests (contract/src/requests.ts; docs/context/event-partner-api.md 2b): a person asks to host; staff with
// Hosts approve, ask for changes or decline. Approving starts the host (as POST /hosts does, without its daily cap: staff
// chose it) with the requester as owner and Admin, and the first event as a draft. Each answer reaches the requester.
// EVENT23: the same table and page hold a second kind, `verify`: a host's Admin asks Orbit to verify it. Every read here
// names its kind, and a verify row is never approved or sent back here: staff verify the host (hosts/routes.ts), or decline.
// EVENT27: a third, `owner`, changes a host's owner (owner.ts, which approves it too). Here it's listed and declined.

type Deps = { db: Db; notify: Notify; secret: string; now?: () => number };
type Row = typeof eventRequests.$inferSelect;

const WAITING = ["open", "changes"] as const;
const SENDS_PER_DAY = 5; // send, withdraw, send again: staff read each one
const VERIFY_ASKS = 3; // per host in 30 days, whatever became of them
const DAY = 24 * 3600 * 1000;
const iso = (d: Date | null) => d?.toISOString() ?? null;
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

const isKind = (k: Row["kind"]) => eq(eventRequests.kind, k);
const NEED: Record<VerifyNeed, [code: string, message: string]> = {
  live: ["notLive", "Only a live host can ask to be verified."],
  public: ["pagePrivate", "Make your host page public first, so Orbit can check it."],
  logo: ["noLogo", "Add a logo first."],
  about: ["noAbout", "Write your host's about first."],
};

const toOut = (r: Row): EventRequest => ({
  id: r.id, status: r.status, note: r.note, host: r.host, event: r.event, hostId: r.hostId, eventId: r.eventId,
  createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), decidedAt: iso(r.decidedAt),
});

export function requestsRoutes({ db, notify, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());
  const mineWaiting = (userId: string) => and(isKind("host"), eq(eventRequests.userId, userId), inArray(eventRequests.status, WAITING));
  // Holders of Hosts hear of a request waiting (HQ PR 17), the requester aside. Nothing the requester typed: it would go
  // by email and to lock screens before staff saw it.
  const tellHosts = (r: Row, again: boolean, key: string) => tellQueue(db, notify, ["requests"], "staffNewRequest", { again }, key, at(), (id) => id === r.userId);

  // ---------- The requester ----------

  // The body, with a first event that hasn't started yet.
  const body = async (c: Context) => {
    const b = await parse(c, NewEventRequest);
    if (!b) return invalid(c);
    if (b.event && Date.parse(b.event.startsAt) <= now()) return fail(c, 400, "past", "Pick a start time that hasn't passed yet.");
    return b;
  };

  // POST /event-requests: one waiting at a time (the partial unique index decides a race), 5 sent a day.
  app.post("/event-requests", auth, async (c) => {
    const b = await body(c);
    if (b instanceof Response) return b;
    const u = c.var.user;
    try {
      const r = await db.transaction(async (tx) => {
        // Counted under a lock on the person, as POST /hosts does.
        await tx.select({ id: users.id }).from(users).where(eq(users.id, u.id)).for("update");
        const [sent] = await tx.select({ n: count() }).from(eventRequests).where(and(isKind("host"), eq(eventRequests.userId, u.id), gt(eventRequests.createdAt, new Date(now() - DAY))));
        if (sent!.n >= SENDS_PER_DAY) return null;
        const [r] = await tx.insert(eventRequests).values({ userId: u.id, host: b.host, event: b.event, createdAt: at(), updatedAt: at() }).returning();
        return r!;
      });
      if (!r) return fail(c, 429, "tooMany", `You can send ${SENDS_PER_DAY} requests a day. Try again tomorrow.`);
      await tellHosts(r, false, `request:${r.id}`);
      return c.json(toOut(r), 201);
    } catch (e) {
      if (taken(e)) return fail(c, 409, "requestOpen", "You already have a request waiting. Edit or withdraw it first.");
      throw e;
    }
  });

  // GET /me/event-request: the latest, whatever became of it, or null.
  app.get("/me/event-request", auth, async (c) => {
    const [r] = await db.select().from(eventRequests).where(and(isKind("host"), eq(eventRequests.userId, c.var.user.id))).orderBy(desc(eventRequests.createdAt)).limit(1);
    return c.json(r ? toOut(r) : null);
  });

  // PATCH /me/event-request: the whole request again, only after staff asked for changes; it goes back to open.
  app.patch("/me/event-request", auth, async (c) => {
    const b = await body(c);
    if (b instanceof Response) return b;
    const [r] = await db
      .update(eventRequests)
      .set({ host: b.host, event: b.event, status: "open", note: null, decidedBy: null, decidedAt: null, updatedAt: at() })
      .where(and(isKind("host"), eq(eventRequests.userId, c.var.user.id), eq(eventRequests.status, "changes")))
      .returning();
    if (!r) return fail(c, 409, "notChanges", "You can edit your request only when Orbit asks for changes.");
    await tellHosts(r, true, `request:${r.id}:${r.updatedAt.getTime()}`);
    return c.json(toOut(r));
  });

  // DELETE /me/event-request: withdraw the waiting one.
  app.delete("/me/event-request", auth, async (c) => {
    const [r] = await db.update(eventRequests).set({ status: "withdrawn", updatedAt: at() }).where(mineWaiting(c.var.user.id)).returning();
    return r ? c.json(toOut(r)) : nothing(c);
  });

  // ---------- A host's Admins: verify us (EVENT23) ----------

  const adminHost = async (q: Db | Tx, hostId: string, userId: string) => {
    const t = await teamOf(q, hostId, userId);
    return t?.mine.role === "admin" ? t.host : null;
  };
  // The host locked, then it and the person's seat read again: a rename, suspension, removal or answer that landed first
  // stands. Asking, withdrawing and declining take any person's row (`lock`), the host's, then the ask's, as a booking takes
  // its person, then the host. Staff Verify (routes.ts) takes the host's, then the ask's.
  const lockedHost = async (tx: Tx, hostId: string, userId: string) => {
    await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, hostId)).for("update");
    return adminHost(tx, hostId, userId);
  };

  // POST /hosts/:id/verification: one open ask per host (the partial unique index stands behind the lock), 3 in 30 days.
  // Orbit never opens the link: staff do.
  app.post("/hosts/:id/verification", auth, async (c) => {
    const b = await parse(c, AskVerify);
    if (!b) return invalid(c);
    const u = c.var.user;
    const id = c.req.param("id");
    if (!(await adminHost(db, id, u.id))) return nothing(c);
    const waiting = () => fail(c, 409, "verifyOpen", "This host has already asked. Withdraw that ask to send another.");
    try {
      const done = await db.transaction(async (tx) => {
        await lock(tx, [u.id]);
        const h = await lockedHost(tx, id, u.id);
        if (!h) return "gone" as const;
        // A review account's host, or one a reviewer runs, never reaches staff's queue, as it never goes public (PATCH).
        const [owner] = await tx.select({ review: users.review }).from(users).where(eq(users.id, h.ownerId));
        if (isReview(owner!) || isReview(u)) return "review" as const;
        if (h.verifiedAt) return "already" as const;
        const asks = and(isKind("verify"), eq(eventRequests.hostId, h.id));
        const [open] = await tx.select({ id: eventRequests.id }).from(eventRequests).where(and(asks, eq(eventRequests.status, "open")));
        if (open) return "waiting" as const;
        const missing = verifyNeeds(h);
        const need = (["live", "public", "logo", "about"] as const).find((n) => missing.includes(n));
        if (need) return { need, ask: null };
        const [sent] = await tx.select({ n: count() }).from(eventRequests).where(and(asks, gt(eventRequests.createdAt, new Date(now() - 30 * DAY))));
        if (sent!.n >= VERIFY_ASKS) return "tooMany" as const;
        const was = { name: h.name, kind: h.kind, city: h.city, about: h.about } as RequestHost;
        const [r] = await tx.insert(eventRequests).values({ userId: u.id, kind: "verify", host: was, hostId: h.id, link: b.link, createdAt: at(), updatedAt: at() }).returning();
        return { ask: r!, host: h };
      });
      if (done === "gone") return nothing(c);
      if (done === "review") return fail(c, 409, "reviewPrivate", "A demo host can't ask to be verified.");
      if (done === "already") return fail(c, 409, "already", "This host is already verified.");
      if (done === "waiting") return waiting();
      if (done === "tooMany") return fail(c, 429, "tooMany", `A host can ask ${VERIFY_ASKS} times in 30 days. Try again later.`);
      if (!done.ask) return fail(c, 409, ...NEED[done.need]);
      // Holders of Requests hear of it, less the asker and anyone on the host's team, who couldn't answer it.
      const skip = async (uid: string) => {
        if (uid === u.id) return true;
        const [s] = await db.select().from(users).where(eq(users.id, uid));
        return !s || (await onHost(db, id, s, now()));
      };
      await tellQueue(db, notify, ["requests"], "staffVerifyAsked", {}, `verify:${done.ask.id}`, at(), skip);
      return c.json(await verificationOf(db, done.host), 201);
    } catch (e) {
      if (taken(e)) return waiting();
      throw e;
    }
  });

  // DELETE /hosts/:id/verification: any Admin withdraws the open ask, whoever sent it.
  app.delete("/hosts/:id/verification", auth, async (c) => {
    const id = c.req.param("id");
    if (!(await adminHost(db, id, c.var.user.id))) return nothing(c);
    const h = await db.transaction(async (tx) => {
      const h = await lockedHost(tx, id, c.var.user.id);
      if (!h) return null;
      const [r] = await tx
        .update(eventRequests)
        .set({ status: "withdrawn", updatedAt: at() })
        .where(and(isKind("verify"), eq(eventRequests.hostId, h.id), eq(eventRequests.status, "open")))
        .returning({ id: eventRequests.id });
      return r ? h : null;
    });
    return h ? c.json(await verificationOf(db, h)) : nothing(c);
  });

  // ---------- Galaxy: Hosts ----------
  const hostsOnly = requirePage(db, now, "requests");
  const forStaff = (r: Row, u: typeof users.$inferSelect): StaffEventRequest => {
    return { ...toOut(r), kind: "host", user: senderOf(u), decidedBy: r.decidedBy };
  };
  // A verify ask with its host as it is now; the ask keeps only the name it asked under.
  const verifyForStaff = (r: Row, u: typeof users.$inferSelect, h: typeof hosts.$inferSelect, followers: number): StaffVerifyRequest => ({
    id: r.id, kind: "verify", status: r.status, note: r.note, link: r.link, askedName: r.host.name,
    host: hostForStaff(h, followers),
    user: senderOf(u), createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), decidedAt: iso(r.decidedAt), decidedBy: r.decidedBy,
  });
  // Any kind's rows, each with who sent it, and its host when it has one.
  const rowsOf = (where: ReturnType<typeof and>) =>
    db
      .select({ r: eventRequests, u: users, h: hosts, followers: sql<number>`(select count(*)::int from ${follows} where ${follows.hostId} = ${hosts.id})` })
      .from(eventRequests)
      .innerJoin(users, eq(users.id, eventRequests.userId))
      .leftJoin(hosts, eq(hosts.id, eventRequests.hostId))
      .where(where)
      .orderBy(eventRequests.createdAt, eventRequests.id);
  // `full`: one on its own page, an owner ask with what Orbit holds for deciding it. `known` keeps out what isn't staff's to
  // see (an owner's offer) and any kind this API doesn't know, which is never shown as a request to host.
  const known = or(inArray(eventRequests.kind, ["host", "verify"]), ownerForStaff);
  const toStaff = async (rows: Awaited<ReturnType<typeof rowsOf>>, full = false): Promise<StaffRequest[]> => {
    const owners = new Map((await ownersForStaff(db, rows.filter((x) => x.r.kind === "owner"), now(), full)).map((o) => [o.id, o]));
    return rows.map(({ r, u, h, followers }) => (r.kind === "host" ? forStaff(r, u) : r.kind === "verify" ? verifyForStaff(r, u, h!, followers) : owners.get(r.id)!));
  };

  // GET /galaxy/event-requests?kind=&status=&page=: oldest first, so the longest waiting is answered first. Default: open
  // requests to host. Verify and owner asks come only when asked for: older HQ apps can't show them.
  app.get("/galaxy/event-requests", auth, hostsOnly, async (c) => {
    const status = RequestStatus.safeParse(c.req.query("status") ?? "open");
    const kind = RequestKind.safeParse(c.req.query("kind") ?? "host");
    if (!status.success || !kind.success) return invalid(c);
    const { page, limit, offset } = listPage(c);
    const where = and(isKind(kind.data), known, eq(eventRequests.status, status.data));
    const rows = await rowsOf(where).limit(limit).offset(offset);
    const [total] = await db.select({ n: count() }).from(eventRequests).where(where);
    return c.json({ requests: await toStaff(rows), total: total!.n, page, pageSize: limit });
  });

  app.get("/galaxy/event-requests/:id", auth, hostsOnly, async (c) => {
    const id = c.req.param("id");
    const rows = isUuid(id) ? await rowsOf(and(eq(eventRequests.id, id), known)) : [];
    // What Orbit holds about a change of owner isn't for staff it's about, or on the host: they couldn't answer it.
    const [r] = await toStaff(rows, rows[0]?.r.kind === "owner" && !(await involved(db, c.var.user, await answeredWith(db, rows[0].r, rows[0].h!), now())));
    return r ? c.json(r) : nothing(c);
  });

  // Each answer: under a lock on the request, only from the statuses it allows; logged, told to the requester in the same
  // transaction, and to every holder of Hosts after, as other staff actions are. Staff never answer their own request;
  // the platform owner may. A verify ask can only be declined, and never by staff on its host; its Admins are told after.
  // An owner ask the same, nor by the owner's or the asker's other accounts; the asker alone is told. Approving any kind but
  // `host` here would make a second host.
  const decide = (action: "approve" | "changes" | "decline", from: readonly Row["status"][]) =>
    app.post(`/galaxy/event-requests/:id/${action}`, auth, hostsOnly, async (c) => {
      const b = await parse(c, DecideRequest);
      if (!b) return invalid(c);
      const id = c.req.param("id");
      if (!isUuid(id)) return nothing(c);
      const actor = c.var.actor.id;
      for (let tries = 0; ; tries++) {
        try {
          const done = await db.transaction(async (tx) => {
            // About a host there is: the people this names (its rows check they exist), the host, then the ask, as asking does.
            // None of them changes once sent.
            const [sent] = await tx.select({ kind: eventRequests.kind, hostId: eventRequests.hostId, userId: eventRequests.userId }).from(eventRequests).where(and(eq(eventRequests.id, id), known));
            if (!sent || (sent.kind !== "host" && action !== "decline")) return "missing" as const;
            const about = sent.kind !== "host";
            if (about) await lock(tx, [actor, sent.userId]);
            const [host] = about ? await tx.select().from(hosts).where(eq(hosts.id, sent.hostId!)).for("update") : [];
            const [r] = await tx.select().from(eventRequests).where(eq(eventRequests.id, id)).for("update");
            if (!r || (r.kind === "owner" && !r.why)) return "missing" as const;
            if (r.userId === actor && !c.var.actor.owner) return "self" as const;
            if (r.kind === "owner" && (await involved(tx, c.var.user, [r], now())) === "self") return "party" as const;
            if (host && (await onHost(tx, host.id, c.var.user, now()))) return "ownHost" as const;
            if (!from.includes(r.status)) return "notOpen" as const;
            const set: Partial<typeof eventRequests.$inferInsert> = { decidedBy: actor, decidedAt: at(), updatedAt: at() };
            if (action === "approve") {
              const [u] = await tx.select().from(users).where(eq(users.id, r.userId)).for("update");
              if (u!.deletedAt || u!.deletionRequestedAt || isSuspended(u!, now())) return "unavailable" as const;
              const h = await startHost(tx, r.host, u!, at());
              const e = r.event
                ? await newDraft(tx, h, { title: r.event.title, category: r.event.category, startsAt: new Date(r.event.startsAt) }, u!.id, at())
                : null;
              Object.assign(set, { status: "approved", note: null, hostId: h.id, eventId: e?.id ?? null });
            } else Object.assign(set, { status: action === "changes" ? "changes" : "declined", note: b.reason });
            const [out] = await tx.update(eventRequests).set(set).where(eq(eventRequests.id, r.id)).returning();
            await tx.insert(auditLog).values({
              actorId: actor, action: r.kind === "owner" ? "hosts.ownerDecline" : host ? "hosts.verifyDecline" : `requests.${action}`, targetUser: r.userId, targetHost: out!.hostId, reason: b.reason, data: { requestId: r.id }, at: at(),
            });
            if (host) return { r: out!, host };
            const decision = action === "approve" ? "approved" : action === "changes" ? "changes" : "declined";
            await notify(
              { to: { userId: r.userId }, kind: "eventRequestAnswered", data: { requestId: r.id, decision, name: r.host.name, kind: r.host.kind, reason: decision === "approved" ? null : b.reason } },
              tx,
            );
            return { r: out!, host: null };
          });
          if (done === "missing") return nothing(c);
          if (done === "self") return fail(c, 403, "self", "Staff never answer their own request. Ask another staff member with this access.");
          if (done === "party") return ownRequest(c);
          if (done === "ownHost") return ownHost(c);
          if (done === "notOpen") return fail(c, 409, "notOpen", "That request isn't waiting for this answer any more.");
          if (done === "unavailable") return fail(c, 409, "unavailable", "The account that sent this can't run a host right now.");
          const { r, host } = done;
          // The host's Admins, once it's committed, as staff's other actions on a host tell them (sayStaff).
          const owner = r.kind === "owner";
          if (owner) await tellClosed(db, notify, r, actor, r.decidedAt!, "declined", b.reason);
          else if (host) await tell(notify, await adminsOf(db, host.id), "hostVerifyDeclined", { hostId: host.id, hostName: host.name, reason: b.reason });
          const risky = host ? { action: owner ? "hosts.ownerDecline" : "hosts.verifyDecline", hostId: host.id } : { action: `requests.${action}` };
          await tell(notify, await holdersOf(db, owner ? ["requests", "hosts"] : ["requests"], at()), "staffRiskyAction", { ...risky, requestId: id, reason: b.reason, by: actor });
          const [u] = await db.select().from(users).where(eq(users.id, r.userId));
          return c.json((await toStaff([{ r, u: u!, h: host, followers: host ? await followersOf(db, host.id) : 0 }], true))[0]);
        } catch (e) {
          if (e instanceof NoContact) return noContact(c);
          // A random slug ending met another host's or event's: try again with fresh ones.
          if (action === "approve" && taken(e) && tries < 2) continue;
          throw e;
        }
      }
    });
  decide("approve", ["open"]);
  decide("changes", ["open"]);
  decide("decline", ["open", "changes"]);

  return app;
}
