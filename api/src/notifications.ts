import { and, count, countDistinct, eq, gt, gte, inArray, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { inboxApp, type InboxApp, isMust, KINDS, type NoticeKind, type NotificationSettings, SWITCH_KEYS, type SwitchKey } from "@orbit/contract";
import { type Mail, NotSent } from "./auth/senders.ts";
import type { Db } from "./db/index.ts";
import { broadcasts, deliveries, emailSuppressions, events, hosts, inboxItems, noticeJobs, notificationPrefs, notificationSwitches, payments, pushDevices, refunds, sessions, users } from "./db/schema.ts";
import { cards } from "./events/public.ts";
import { salesNow } from "./events/rules.ts";
import { isUuid, type Notice, type Notify, pgCode, type Tx } from "./http.ts";
import { emailFor, inboxFor, optionalSwitch, pushFor, unsubscribeToken, wordingFor } from "./notification-emails.ts";
import type { Push } from "./push.ts";
import { holdersOf, tell } from "./roles/access.ts";

// Notifications (build plan PR 1 and 2; contract/src/notifications.ts). notify() writes the inbox item and one deliveries
// row per channel (per device for push), inside the caller's transaction when given one; the worker sends queued email
// rows and pushes (APNs, FCM: push.ts) and releases held pushes. The queue is the deliveries table: no Redis, no queue
// service. WhatsApp is never a channel. Email "fallback" kinds email only when the push can't land.

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MIN = 60_000;
const IST = 330 * MIN; // India time, fixed UTC+5:30
const PUSH_CAP = 5; // Low pushes a day per person
const LOW_KINDS = (Object.keys(KINDS) as NoticeKind[]).filter((k) => KINDS[k].level === "low");
// Kinds about something still to come: dropped at release once their event was cancelled or has started.
const AHEAD: readonly string[] = ["reminder", "follow", "near"];

// The start of t's India calendar day.
const istDay = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST;
// Quiet hours, 22:00 to 07:00 India time: the next 07:00 when t is inside them, else null.
export const quietUntil = (t: number) => {
  const h = (t - istDay(t)) / HOUR;
  return h >= 7 && h < 22 ? null : new Date(istDay(t) + 7 * HOUR + (h >= 22 ? DAY : 0));
};

// What a row and its push open in `app`. A host kind's Event Partner target names its host (data.hostId) and, for refund
// and event, the event (data.eventId): host/src/notices.ts pushHref opens it only on a host the person is an Admin on.
// A venue's rows are in Play Partner's inbox, which the Console reads too: they keep the host alone, for the Console's Team
// (EVENT27); Play Partner itself opens nothing on it (pushHref), bar Today (opensFor's). A missing id: nothing, never half a target.
const LAUNCH: readonly unknown[] = ["refund", "event", "money", "host", "shows"];
export function opensIn(app: InboxApp | null, kind: NoticeKind, data: Record<string, unknown> | null | undefined, opens: unknown) {
  const def = KINDS[kind];
  if (def.group !== "host" || !LAUNCH.includes(def.opens)) return opens;
  const id = (v: unknown) => (typeof v === "string" && v ? v : null);
  const host = id(data?.hostId), event = id(data?.eventId);
  if (!host || !(app === "launch" || (app === "station" && def.opens === "host"))) return null;
  if (def.opens === "refund" || def.opens === "event") return event ? { to: def.opens, host, event } : null;
  return { to: def.opens, host };
}

// A switch's default: on, but new events near you only with a city set.
const switchDefault = (key: SwitchKey, city: string | null) => (key === "push.near" ? !!city : true);
// The person's settings with every key filled in from the defaults.
export const settingsFor = (row: typeof notificationPrefs.$inferSelect | undefined, city: string | null): NotificationSettings => ({
  push: row?.push ?? true,
  quiet: row?.quiet ?? true,
  switches: Object.fromEntries(SWITCH_KEYS.map((k) => [k, row?.switches[k] ?? switchDefault(k, city)])) as Record<SwitchKey, boolean>,
});
// Only the switches that differ from their defaults, as stored.
export const switchDiffs = (switches: Record<SwitchKey, boolean>, city: string | null) =>
  Object.fromEntries(Object.entries(switches).filter(([k, v]) => v !== switchDefault(k as SwitchKey, city)));
const settingsOf = async (q: Tx | Db, userId: string, city: string | null) =>
  settingsFor((await q.select().from(notificationPrefs).where(eq(notificationPrefs.userId, userId)))[0], city);
// Off for this kind on this channel: the master push switch, or the kind's own. Must kinds have no switch.
const switchedOff = (s: NotificationSettings, kind: NoticeKind, channel: "push" | "email") => {
  const sw = KINDS[kind].switch;
  if (!sw) return false;
  if (channel === "push" && !s.push) return true;
  return s.switches[`${channel}.${sw}` as SwitchKey] === false; // no email switch (tickets, near, inRoom): never off
};

// A person's devices on one app whose sign-in is still live.
// A device is live while its session is (not ended, not expired). One device when sessionId is given.
export const liveDevices = (q: Tx | Db, userId: string, app: InboxApp, at: Date, sessionId?: string) =>
  q
    .select({ sessionId: pushDevices.sessionId, app: pushDevices.app, platform: pushDevices.platform, env: pushDevices.env, token: pushDevices.token })
    .from(pushDevices)
    .innerJoin(sessions, eq(sessions.id, pushDevices.sessionId))
    .where(
      and(
        eq(pushDevices.userId, userId),
        eq(pushDevices.app, app),
        isNull(sessions.endedAt),
        gt(sessions.expiresAt, at),
        sessionId ? eq(pushDevices.sessionId, sessionId) : undefined,
      ),
    );

// Pushes counted against a day's caps: those delivering (run_at) that India day, so a push held overnight counts toward
// the morning it goes. Any that wasn't skipped or dropped counts, and the ones skipped only because sending isn't built
// yet. Counted from deliveries, never stored; one notice on two devices counts once. Without a host: Low kinds (the 5 a
// day); with one: that host's followedHostEvent.
// ponytail: two notices at the same instant can both pass a cap; a per-person lock if that ever matters.
const pushesOn = async (q: Tx | Db, userId: string, day: Date, hostId?: string) => {
  const from = istDay(day.getTime());
  const [r] = await q
    .select({ n: countDistinct(deliveries.dedupeKey) })
    .from(deliveries)
    .where(
      and(
        eq(deliveries.userId, userId),
        eq(deliveries.channel, "push"),
        gte(deliveries.runAt, new Date(from)),
        lt(deliveries.runAt, new Date(from + DAY)),
        or(notInArray(deliveries.status, ["skipped", "dropped"]), and(eq(deliveries.status, "skipped"), eq(deliveries.reason, "notSetUp"))),
        hostId ? and(eq(deliveries.kind, "followedHostEvent"), sql`${deliveries.payload}->>'hostId' = ${hostId}`) : inArray(deliveries.kind, LOW_KINDS),
      ),
    );
  return r!.n;
};

// Strings Postgres's jsonb refuses (a lone surrogate, a NUL) are mended once, so a notice never fails its caller's write.
const clean = (data: Record<string, unknown> | undefined): Record<string, unknown> =>
  JSON.parse(JSON.stringify(data ?? {}, (_, v) => (typeof v === "string" ? v.toWellFormed().replaceAll("\u0000", "") : v)));

// Suspended, or waiting for deletion: the account gets Must messages only.
const heldAt = (p: typeof users.$inferSelect, at: Date) => !!((p.suspendedAt && (!p.suspendedUntil || p.suspendedUntil > at)) || p.deletionRequestedAt);

// Where a notice's email goes: a {contact} notice to that contact itself, never the matched account's other email (D7);
// else the account's proved email.
const addressOf = (contact: string | null, person: typeof users.$inferSelect | undefined) =>
  contact ? (contact.includes("@") ? contact : null) : person?.emailVerifiedAt ? person.email : null;

// An address SES reported (email-hygiene.ts): a hard bounce stops all email to it, a complaint only optional email.
const suppressed = async (q: Tx | Db, address: string, kind: NoticeKind) => {
  const [row] = await q.select({ reason: emailSuppressions.reason }).from(emailSuppressions).where(eq(emailSuppressions.address, address.toLowerCase()));
  return !!row && (row.reason === "bounce" || KINDS[kind]?.level !== "must"); // not isMust: it throws on a kind this build lacks
};
// How an optional "fallback" kind would get to this person now, by write()'s own rules: their phone, else their email,
// else nothing. ponytail: Galaxy's kill switches aren't counted; they are for minutes, not a promise to one person.
export const reachOf = async (q: Tx | Db, person: typeof users.$inferSelect, kind: NoticeKind, at: Date): Promise<"push" | "email" | null> => {
  const s = await settingsOf(q, person.id, person.city);
  if (!switchedOff(s, kind, "push") && (await liveDevices(q, person.id, "orbit", at)).length) return "push";
  const address = addressOf(null, person);
  return address && !(await suppressed(q, address, kind)) ? "email" : null;
};
// A code just proved this address reaches its owner, which answers a hard bounce (not a complaint: that was the
// person's own word). Housekeeping: a failure is logged without the address and never fails the request.
export const unsuppress = (q: Tx | Db, address: string) =>
  q
    .delete(emailSuppressions)
    .where(and(eq(emailSuppressions.address, address.toLowerCase()), eq(emailSuppressions.reason, "bounce")))
    .then(
      () => undefined,
      (e: unknown) => console.error(`[suppressions] not cleared: ${e instanceof Error ? e.message : "unknown"}`),
    );
// Galaxy's kill switches (PR 7): the channels switched off for this kind, its own or the whole channel's (kind *). Read
// on every notice and every worker pass, so a switch takes hold at once. The whole-email switch never stops staff kinds:
// they are how Platform hears that email was switched off or a provider is failing, so they always try SES.
export const stops = (sw: { kind: string; channel: string }, kind: string) =>
  (sw.kind === kind || sw.kind === "*") && !(sw.kind === "*" && sw.channel === "email" && KINDS[kind as NoticeKind]?.group === "staff");
export const killedFor = async (q: Tx | Db, kind: string) =>
  new Set((await q.select().from(notificationSwitches).where(inArray(notificationSwitches.kind, [kind, "*"]))).filter((sw) => stops(sw, kind)).map((r) => r.channel));

type Base = Pick<typeof deliveries.$inferInsert, "userId" | "contact" | "kind" | "dedupeKey" | "payload" | "runAt" | "createdAt" | "inboxItemId" | "broadcastId">;
// The email row for a notice: switched off, held, queued to its address, suppressed, or no address. `s` is null for Must
// kinds and notices with no account. Used by "always" kinds in write() and by "fallback" kinds when the push can't land.
// Held: optional email with no email switch to unsubscribe from, or no account. Not Must, the one-off welcome, or the
// waitlist's alert (NB26), which the person asked for by joining and stops by leaving.
const writeEmail = async (q: Tx | Db, row: Base, s: NotificationSettings | null, address: string | null, killed: boolean) => {
  const kind = row.kind as NoticeKind;
  const v: Pick<typeof deliveries.$inferInsert, "status" | "reason" | "target"> = killed
    ? { status: "skipped", reason: "killSwitch", target: "" }
    : s && switchedOff(s, kind, "email")
      ? { status: "skipped", reason: "switchOff", target: "" }
      : !isMust(kind) && kind !== "welcome" && kind !== "waitlistSeatsFree" && (!optionalSwitch(kind) || !row.userId)
        ? { status: "skipped", reason: "optionalHeld", target: "" }
        : !address
          ? { status: "skipped", reason: "noEmail", target: "" }
          : (await suppressed(q, address, kind))
            ? { status: "skipped", reason: "suppressed", target: address }
            : { status: "queued", target: address };
  return q.insert(deliveries).values({ ...row, channel: "email", ...v }).onConflictDoNothing({ target: [deliveries.dedupeKey, deliveries.channel, deliveries.target] });
};

// A "fallback" kind's email once one of its pushes ended unsent (failed, dropped but not stale, skipped notSetUp):
// written only when no other push row of the notice is still on its way or sent. Two workers finishing a notice's last
// two devices at once can both get here: the deliveries unique key (dedupe_key, channel, target) with
// onConflictDoNothing makes the second insert a no-op.
const fallBack = async (db: Db, d: typeof deliveries.$inferSelect, at: Date) => {
  const kind = d.kind as NoticeKind;
  if (KINDS[kind]?.email !== "fallback" || !d.userId || d.dedupeKey.startsWith("test:")) return; // a Galaxy test push stays a push
  const [live] = await db
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(and(eq(deliveries.dedupeKey, d.dedupeKey), eq(deliveries.channel, "push"), inArray(deliveries.status, ["queued", "held", "sending", "sent", "delivered"])))
    .limit(1);
  if (live) return;
  const [person] = await db.select().from(users).where(eq(users.id, d.userId));
  if (!person || person.deletedAt) return;
  if (!isMust(kind) && heldAt(person, at)) return; // suspended or waiting for deletion since: Must only, as in write()
  const s = isMust(kind) ? null : await settingsOf(db, person.id, person.city);
  const row = { userId: d.userId, contact: d.contact, kind, dedupeKey: d.dedupeKey, payload: d.payload, runAt: at, createdAt: at, inboxItemId: d.inboxItemId, broadcastId: d.broadcastId };
  await writeEmail(db, row, s, addressOf(d.contact, person), (await killedFor(db, kind)).has("email"));
};

export function createNotifier({ db, now }: { db: Db; now: () => number }): Notify {
  const write = async (n: Notice, q: Tx) => {
    const def = KINDS[n.kind];
    const at = new Date(now());

    // Who it's for. A {contact} notice goes to that contact itself, never the matched account's other email (D7); its
    // inbox item goes to the account it names, else the one holding the contact.
    let person: typeof users.$inferSelect | undefined;
    if ("contact" in n.to) {
      const c = n.to.contact;
      [person] = await q
        .select()
        .from(users)
        .where(and(isNull(users.deletedAt), n.to.userId ? eq(users.id, n.to.userId) : or(eq(users.phone, c), eq(users.email, c))));
    } else {
      [person] = await q.select().from(users).where(eq(users.id, n.to.userId));
      if (!person || person.deletedAt) return void console.log(`[notify] ${n.kind} dropped: no account`);
    }
    const userId = person?.id ?? null;
    const contact = "contact" in n.to ? n.to.contact : null;
    const address = addressOf(contact, person);
    const dedupeKey = n.key ? `${n.kind}:${contact ?? userId}:${n.key}` : crypto.randomUUID(); // no key: no dedupe (D3)
    // A host's notice carries its host's kind, so a Venue's lands in Play Partner (inboxApp) in the item and the push.
    let data = n.data;
    // An Event Partner target on an event names the event's host when the caller didn't (venueAccepted, venueDeclined).
    const eventId = data?.eventId;
    if ((def.opens === "event" || def.opens === "refund") && def.group === "host" && data?.hostId === undefined && typeof eventId === "string" && isUuid(eventId)) {
      const [e] = await q.select({ hostId: events.hostId }).from(events).where(eq(events.id, eventId));
      if (e) data = { ...data, hostId: e.hostId };
    }
    const hostId = data?.hostId;
    if ((def.app === "launch" || def.app === "role") && typeof hostId === "string" && isUuid(hostId) && data?.hostKind === undefined) {
      const [h] = await q.select({ kind: hosts.kind }).from(hosts).where(eq(hosts.id, hostId));
      if (h) data = { ...data, hostKind: h.kind };
    }
    const payload = clean(data);
    const row = { userId, contact, kind: n.kind, dedupeKey, payload, runAt: at, createdAt: at, broadcastId: n.broadcastId ?? null };
    const log = (v: Pick<typeof deliveries.$inferInsert, "channel" | "status" | "reason" | "target" | "inboxItemId"> & { runAt?: Date }) =>
      q.insert(deliveries).values({ ...row, ...v }).onConflictDoNothing({ target: [deliveries.dedupeKey, deliveries.channel, deliveries.target] });
    // Written before: nothing again. (The caps would count the first and log a second row otherwise.)
    if (n.key) {
      const [seen] = await q.select({ id: deliveries.id }).from(deliveries).where(eq(deliveries.dedupeKey, dedupeKey)).limit(1);
      const [item] = userId && !seen ? await q.select({ id: inboxItems.id }).from(inboxItems).where(and(eq(inboxItems.userId, userId), eq(inboxItems.dedupeKey, dedupeKey))) : [];
      if (seen || item) return;
    }

    // Suspended, or waiting for deletion: Must messages only.
    const held = person && heldAt(person, at);
    if (held && !isMust(n.kind)) return void (await log({ channel: "email", status: "skipped", reason: "accountState", target: "" }));

    // Galaxy's kill switches: each channel switched off writes a skipped row instead.
    const killed = await killedFor(q, n.kind);
    let inboxItemId: string | null = null;
    const app = inboxApp(n.kind, payload);
    if (def.inbox && person && app && killed.has("inbox")) await log({ channel: "inbox", status: "skipped", reason: "killSwitch", target: "" });
    else if (def.inbox && person && app) {
      const words = inboxFor(n.kind, payload, await wordingFor(q, n.kind, "inbox"));
      const [made] = await q
        .insert(inboxItems)
        .values({ userId: person.id, app, kind: n.kind, type: def.type, fromName: words.fromName, text: words.text, opens: opensIn(app, n.kind, payload, words.opens), dedupeKey, createdAt: at })
        .onConflictDoNothing({ target: [inboxItems.userId, inboxItems.dedupeKey] })
        .returning({ id: inboxItems.id });
      inboxItemId = made?.id ?? null;
    }

    // The person's switches, caps and quiet hours. Must kinds skip all three. Whatever happens here, the inbox item landed.
    const must = isMust(n.kind);
    const s = person && !must ? await settingsOf(q, person.id, person.city) : null;
    const email = () => writeEmail(q, { ...row, inboxItemId }, s, address, killed.has("email"));
    if (def.email === "always" && (!n.channels || n.channels.includes("email"))) await email();
    if (!def.push || !person || (n.channels && !n.channels.includes("push"))) return;
    // No push for a "fallback" kind (switched off, no device): its email goes now. A cap or quiet hours isn't that.
    const skip = async (reason: string) => {
      await log({ channel: "push", status: "skipped", reason, target: "", inboxItemId });
      if (def.email === "fallback" && reason !== "capReached") await email();
    };
    if (killed.has("push")) return void (await skip("killSwitch"));
    if (s && switchedOff(s, n.kind, "push")) return void (await skip("switchOff"));
    // Low pushes are held in quiet hours and capped at 5 a day (by the day they deliver); followedHostEvent at 1 a day per
    // host. Normal pushes are neither held nor counted toward the 5.
    // The 3-a-day per-event announcement cap is the route's (announcements.ts): a 4th is refused, not sent.
    const low = def.level === "low";
    const quiet = low && s?.quiet ? quietUntil(at.getTime()) : null;
    const day = quiet ?? at;
    if (s && low && (await pushesOn(q, person.id, day)) >= PUSH_CAP) return void (await skip("capReached"));
    if (s && n.kind === "followedHostEvent" && (await pushesOn(q, person.id, day, String(payload.hostId))) >= 1) return void (await skip("capReached"));
    // A row per live device on the kind's app, its target the device's session (the token never goes in the log).
    const devices = await liveDevices(q, person.id, app ?? "orbit", at);
    if (!devices.length) return void (await skip("noDevice"));
    for (const d of devices) await log({ channel: "push", status: quiet ? "held" : "queued", runAt: quiet ?? at, target: d.sessionId, inboxItemId });
  };
  return async (n, tx) => {
    if (tx) return write(n, tx);
    // On its own: all rows or none. Its caller's action has already committed, so a failure here is logged, not a 500.
    try {
      await db.transaction((q) => write(n, q));
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      console.error(`[notify] ${n.kind} not written (${err.cause?.code ?? err.code ?? "error"})`); // the code only: no addresses
    }
  };
}

// Held pushes whose quiet hours are over: queued again, or dropped when the device is no longer live, the switch went
// off, or (for kinds about something still ahead) the event was cancelled or has started; near you's also when it sold out
// or closed sales. Each row moves only from
// held, so two workers can't both move it. A row that throws is dropped as "error" and logged; the rest carry on.
export async function releaseHeld({ db, now, limit = 100 }: { db: Db; now: () => number; limit?: number }) {
  const at = new Date(now());
  const due = await db.select().from(deliveries).where(and(eq(deliveries.status, "held"), lte(deliveries.runAt, at))).orderBy(deliveries.runAt).limit(limit);
  for (const d of due) {
    // A drop (but not stale: the event it was about is over) can send a fallback kind's email.
    const move = async (v: Partial<typeof deliveries.$inferInsert>) => {
      const moved = await db.update(deliveries).set(v).where(and(eq(deliveries.id, d.id), eq(deliveries.status, "held"))).returning({ id: deliveries.id });
      if (moved.length && v.status === "dropped" && v.reason !== "stale") await fallBack(db, d, at);
    };
    try {
      const def = KINDS[d.kind as NoticeKind];
      if (!def || !d.userId) {
        await move({ status: "dropped", reason: "error" });
        continue;
      }
      const kind = d.kind as NoticeKind;
      const [person] = await db.select({ city: users.city }).from(users).where(eq(users.id, d.userId));
      const [device] = person ? await liveDevices(db, d.userId, inboxApp(kind, d.payload) ?? "orbit", at, d.target) : [];
      if (!device) await move({ status: "dropped", reason: "noDevice" });
      else if (switchedOff(await settingsOf(db, d.userId, person!.city), kind, "push")) await move({ status: "dropped", reason: "switchOff" });
      else if (AHEAD.includes(def.type) && (await stale(db, kind, d.payload.eventId, at))) await move({ status: "dropped", reason: "stale" });
      else await move({ status: "queued", runAt: at });
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      console.error(`[release] ${d.id} dropped (${err.cause?.code ?? err.code ?? "error"})`);
      await move({ status: "dropped", reason: "error" }).catch(() => {});
    }
  }
  return due.length;
}
const stale = async (db: Db, kind: NoticeKind, eventId: unknown, at: Date) => {
  if (typeof eventId !== "string" || !isUuid(eventId)) return false;
  const [e] = await db.select({ status: events.status, startsAt: events.startsAt }).from(events).where(eq(events.id, eventId));
  if (!e) return false;
  if (e.status === "cancelled" || (e.startsAt && e.startsAt <= at)) return true;
  if (kind !== "nearYou") return false;
  const [card] = await cards(db, { where: eq(events.id, eventId), order: [] });
  return ["full", "closed"].includes(salesNow(card!.tiers, at.getTime()));
};

// Notice jobs (schema noticeJobs, API30), claimed in one statement as the refund poller claims, so two runners never
// both hold one: `id` that job if it's due, else up to `limit` due ones. Each person is told in a transaction of their
// own, so a write that fails throws (notify with a transaction); it's logged and the rest are still told, and the job
// stays for its next claim, which tells everyone again: those told stay told (the notice's key makes them no-ops). Done
// once a run tells everyone. Run by the server's notice-jobs worker, apart from the deliveries one.
const JOB_CLAIM = 5 * MIN; // a run holds its job this long; one not done goes again after it
// ponytail: a run longer than the claim (10k+ holders, or a holder's row held) is claimed again while it runs; the second
// run's notices are no-ops and it spends a try. A claim renewed as the run goes if a cancel ever gets that big.
// ponytail: given up after 20 runs (about 100 minutes), logged; a staff queue if one ever stays stuck.
const JOB_TRIES = 20;
export async function runNoticeJobs({ db, notify, now, id, limit = 10 }: { db: Db; notify: Notify; now: () => number; id?: string; limit?: number }) {
  const at = new Date(now());
  const due = db
    .select({ id: noticeJobs.id })
    .from(noticeJobs)
    .where(and(id ? eq(noticeJobs.id, id) : undefined, isNull(noticeJobs.doneAt), lte(noticeJobs.runAt, at), lt(noticeJobs.attempts, JOB_TRIES)))
    .orderBy(noticeJobs.runAt)
    .limit(limit)
    .for("update", { skipLocked: true });
  // A claim that fails is logged and claims nothing: the next pass tries again.
  const claimed = await db
    .update(noticeJobs)
    .set({ runAt: new Date(at.getTime() + JOB_CLAIM), attempts: sql`${noticeJobs.attempts} + 1` })
    .where(inArray(noticeJobs.id, due))
    .returning()
    .catch((e) => {
      console.error(`[notice-jobs] not claimed (${pgCode(e) ?? "error"})`);
      return [];
    });
  for (const j of claimed) {
    const end = j.attempts >= JOB_TRIES ? ", given up" : "";
    try {
      // eventCancelled: refundPaise is what the cancel's refunds send each holder; no hostName comes from Orbit.
      const { holders, back, key = j.eventId, ...words } = j.data;
      const paid = back.length
        ? await db
            .select({ userId: payments.userId, paise: sql<number>`sum(${refunds.amountPaise})::int` })
            .from(refunds)
            .innerJoin(payments, eq(payments.id, refunds.paymentId))
            .where(inArray(refunds.id, back))
            .groupBy(payments.userId)
        : [];
      const money = new Map(paid.map((p) => [p.userId, p.paise]));
      let failed = 0;
      for (const userId of holders) {
        const refundPaise = money.get(userId) ?? 0;
        const data = { eventId: j.eventId, ...words, ...(refundPaise > 0 ? { refundPaise } : {}) };
        await db.transaction((q) => notify({ to: { userId }, kind: j.kind, key, data }, q)).catch((e) => {
          failed++;
          // A warning, not an error (Sentry takes errors): the job's one error is the summary below.
          console.warn(`[notice-jobs] ${j.id} ${j.kind} to ${userId} not written (${pgCode(e) ?? "error"})`);
        });
      }
      if (failed) console.error(`[notice-jobs] ${j.id} ${j.kind} not done (${failed} of ${holders.length} not told)${end}`);
      else await db.update(noticeJobs).set({ doneAt: new Date(now()) }).where(eq(noticeJobs.id, j.id));
    } catch (e) {
      console.error(`[notice-jobs] ${j.id} ${j.kind} not done (${pgCode(e) ?? "error"})${end}`);
    }
  }
}
// Jobs started after their transaction commits, in this process. The worker needn't wait for them (a claimed job's run_at
// is 5 minutes ahead, so its claim skips one still running); the test kit's deliver() does (noticeRuns), to find them run.
const started = new Set<Promise<void>>();
export function startNoticeJobs(db: Db, notify: Notify, ids: string[], now: () => number) {
  if (!ids.length) return;
  const run: Promise<void> = (async () => {
    for (const id of ids) await runNoticeJobs({ db, notify, now, id });
  })()
    .catch((e) => console.error(`[notice-jobs] not started (${pgCode(e) ?? "error"})`)) // the worker runs them
    .finally(() => started.delete(run));
  started.add(run);
}
export const noticeRuns = () => Promise.all(started);

// One pass of the worker: releases due held pushes, then claims due rows (queued, or stuck in sending past their lock) in
// one statement, so the claim commits before any send, then sends each. Retries after 1, 5 and 30 minutes, then failed.
// Returns rows handled. `unsubscribe`: AUTH_SECRET and the API's public URL, for optional emails' links.
export async function runDeliveries({
  db,
  mail,
  push,
  now,
  limit = 20,
  unsubscribe,
}: {
  db: Db;
  mail: Mail | undefined;
  push?: Push;
  now: () => number;
  limit?: number;
  unsubscribe?: { secret: string; url: string };
}) {
  await releaseHeld({ db, now });
  const at = new Date(now());
  const due = db
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(or(and(eq(deliveries.status, "queued"), lte(deliveries.runAt, at)), and(eq(deliveries.status, "sending"), lt(deliveries.lockedUntil, at))))
    // Broadcast rows last, so a big broadcast can't hold up anyone's ticket or code.
    // ponytail: the leading sort key means deliveries_due_idx no longer gives the order, so the due rows are sorted;
    // fine at today's sizes, an index on (broadcast_id is not null, run_at) if a broadcast queues hundreds of thousands.
    .orderBy(sql`${deliveries.broadcastId} is not null`, deliveries.runAt)
    .limit(limit)
    .for("update", { skipLocked: true });
  const claimed = await db
    .update(deliveries)
    .set({ status: "sending", lockedUntil: new Date(at.getTime() + 2 * MIN), tries: sql`${deliveries.tries} + 1` })
    .where(inArray(deliveries.id, due))
    .returning();
  // Galaxy's kill switches, read once a pass: a claimed row on a channel switched off since it was queued is skipped.
  const off = await db.select().from(notificationSwitches);
  // Broadcasts cancelled since their rows were written: those rows are dropped, not sent.
  const fromBroadcasts = [...new Set(claimed.flatMap((d) => (d.broadcastId ? [d.broadcastId] : [])))];
  const cancelled = new Set(
    fromBroadcasts.length
      ? (await db.select({ id: broadcasts.id }).from(broadcasts).where(and(inArray(broadcasts.id, fromBroadcasts), eq(broadcasts.status, "cancelled")))).map((b) => b.id)
      : [],
  );

  for (const d of claimed) {
    // Only while the row is still this pass's: a slow pass whose lock lapsed has lost it to another worker's claim.
    const ours = and(eq(deliveries.id, d.id), eq(deliveries.status, "sending"), eq(deliveries.tries, d.tries));
    // True when this pass still held the row and wrote it.
    const done = async (v: Partial<typeof deliveries.$inferInsert>) =>
      (await db.update(deliveries).set({ lockedUntil: null, ...v }).where(ours).returning({ id: deliveries.id })).length > 0;
    // A send that threw: not set up is skipped; refused, gone or the 4th try failed; else again after 1, 5, 30 minutes.
    // True when the row ended (not queued again) and was written. Only the reason word is logged: the provider's text
    // can hold the address or the token.
    const settle = async (e: unknown) => {
      const reason = e instanceof NotSent ? e.reason : "unknown";
      (reason === "gone" ? console.log : console.error)(`[deliveries] ${d.kind} ${d.id} not sent (${reason}), try ${d.tries}`);
      if (reason === "notSetUp") return done({ status: "skipped", reason });
      if (reason === "refused" || reason === "gone" || d.tries >= 4) return done({ status: "failed", reason });
      await done({ status: "queued", reason, runAt: new Date(now() + [1, 5, 30][d.tries - 1]! * MIN) });
      return false;
    };
    const relet = await db.update(deliveries).set({ lockedUntil: new Date(now() + 2 * MIN) }).where(ours).returning({ id: deliveries.id });
    if (!relet.length) continue;

    if (d.broadcastId && cancelled.has(d.broadcastId)) {
      await done({ status: "dropped", reason: "cancelled" });
      continue;
    }
    if (off.some((sw) => sw.channel === d.channel && stops(sw, d.kind))) {
      if ((await done({ status: "skipped", reason: "killSwitch" })) && d.channel === "push") await fallBack(db, d, at);
      continue;
    }
    if (d.channel === "push") {
      // The device behind the row's session, while that sign-in is live: sign-out, security sweeps and deletion keep
      // the device row, so this is what keeps a push off an ended session.
      const kind = d.kind as NoticeKind;
      const app = KINDS[kind] ? inboxApp(kind, d.payload) : null;
      const [device] = KINDS[kind] && d.userId ? await liveDevices(db, d.userId, app ?? "orbit", at, d.target) : [];
      const send = device && push?.[device.platform];
      let ended: boolean;
      if (!device) ended = await done({ status: "dropped", reason: "noDevice" });
      else if (!send) ended = await done({ status: "skipped", reason: "notSetUp" });
      else {
        try {
          const words = pushFor(kind, d.payload, await wordingFor(db, kind, "push", d));
          const badge = device.platform === "ios" ? await unread(db, d.userId!, device.app) : undefined;
          const message = { title: words.title, body: words.body, data: { id: d.inboxItemId, opens: opensIn(app, kind, d.payload, words.opens) }, badge, collapseId: d.id };
          const providerId = await send(device, message);
          await done({ status: "sent", reason: null, sentAt: new Date(now()), providerId: providerId ?? null });
          ended = false;
        } catch (e) {
          // The token that was sent, so one the phone rolled in the meantime stays.
          if (e instanceof NotSent && e.reason === "gone")
            await db.delete(pushDevices).where(and(eq(pushDevices.sessionId, d.target), eq(pushDevices.token, device.token)));
          ended = await settle(e);
        }
      }
      if (ended) await fallBack(db, d, at);
      continue;
    }
    // An optional email carries its one-click unsubscribe link; without the means to make one it doesn't go.
    const sw = optionalSwitch(d.kind as NoticeKind);
    const link = sw && d.userId && unsubscribe && `${unsubscribe.url}/public/unsubscribe?t=${unsubscribeToken(unsubscribe.secret, d.userId, sw)}`;
    if (!mail || (sw && !link)) {
      await done({ status: "skipped", reason: "notSetUp" });
      continue;
    }
    // Rechecked just before sending: a bounce, a complaint or an unsubscribe since the row was queued.
    if (await suppressed(db, d.target, d.kind as NoticeKind)) {
      await done({ status: "skipped", reason: "suppressed" });
      continue;
    }
    if (sw && d.userId && !d.dedupeKey.startsWith("test:")) {
      // (A Galaxy test send goes to its sender whatever their switches.)
      const [person] = await db.select({ city: users.city }).from(users).where(eq(users.id, d.userId));
      if (!person || switchedOff(await settingsOf(db, d.userId, person.city), d.kind as NoticeKind, "email")) {
        await done({ status: "skipped", reason: "switchOff" });
        continue;
      }
    }
    try {
      const words = await wordingFor(db, d.kind, "email", d);
      const providerId = await mail(d.target, emailFor(d.kind, d.payload, undefined, sw && link ? { s: sw, link } : undefined, words));
      await done({ status: "sent", reason: null, sentAt: new Date(now()), providerId: providerId || null });
    } catch (e) {
      await settle(e);
    }
  }
  return claimed.length;
}

// A person's unread inbox items on one app: the iOS badge.
const unread = async (db: Db, userId: string, app: InboxApp) =>
  (await db.select({ n: count() }).from(inboxItems).where(and(eq(inboxItems.userId, userId), eq(inboxItems.app, app), isNull(inboxItems.readAt))))[0]!.n;

// The hourly provider check: per channel, over rows made in the last hour. Failing: failed (not counting a dead phone or
// a bad address: gone, refused, bounced, complained), and rows waiting on a retry after unknown or throttled, since only a 4th try fails and
// that is 36 minutes on. OK: sent and delivered. At least 20 of those and more than 20% failing: an error line (Sentry
// picks it up through captureConsoleIntegration) and providerFailing to every Platform holder, once per channel an hour.
export async function checkProviders({ db, notify, now }: { db: Db; notify: Notify; now: () => number }) {
  const at = new Date(now());
  const failing = or(
    and(eq(deliveries.status, "failed"), or(isNull(deliveries.reason), notInArray(deliveries.reason, ["gone", "refused", "bounced", "complained"]))),
    and(inArray(deliveries.status, ["queued", "sending"]), inArray(deliveries.reason, ["unknown", "throttled"])),
  )!;
  const counts = await db
    .select({ channel: deliveries.channel, failed: sql<number>`count(*) filter (where ${failing})`.mapWith(Number), total: count() })
    .from(deliveries)
    .where(and(gte(deliveries.createdAt, new Date(at.getTime() - HOUR)), or(inArray(deliveries.status, ["sent", "delivered"]), failing)))
    .groupBy(deliveries.channel);
  const hour = new Date(Math.floor(at.getTime() / HOUR) * HOUR).toISOString();
  for (const { channel, failed, total } of counts) {
    if (total < 20 || failed * 5 <= total) continue;
    console.error(`[providers] ${channel} failing: ${failed}/${total} in the last hour`);
    await tell(notify, await holdersOf(db, ["notifications"], at), "providerFailing", { channel, failed, total }, `${channel}:${hour}`);
  }
}

// Inbox items and deliveries go after 180 days; push devices unseen for 270.
export async function pruneNotifications(db: Db, now: number) {
  const before = new Date(now - 180 * DAY);
  await db.delete(deliveries).where(lt(deliveries.createdAt, before));
  await db.delete(inboxItems).where(lt(inboxItems.createdAt, before));
  await db.delete(pushDevices).where(lt(pushDevices.seenAt, new Date(now - 270 * DAY)));
}
