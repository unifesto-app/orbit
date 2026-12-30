import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { inboxApp, KINDS, type NoticeKind } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { NotSent } from "./auth/senders.ts";
import { deliveries, events, hosts, inboxItems, pushDevices, sessions, staffGrants, users } from "./db/schema.ts";
import type { Notice } from "./http.ts";
import { emailFor, inboxFor, opensFor, pushFor } from "./notification-emails.ts";
import { checkProviders, opensIn, pruneNotifications } from "./notifications.ts";
import type { Device, Push, PushMessage } from "./push.ts";
import { holdersOf, tell, tellQueue } from "./roles/access.ts";
import { testApp } from "./testkit.ts";

// Notifications PR 1 against a real database: notify's rows, the worker's sends and retries, and the wording.
type Sent = { to: string; subject: string; text: string; html: string; replyTo?: string };
let mailed: Sent[] = [];
let sender: ((to: string, m: Omit<Sent, "to">) => Promise<void>) | null = null; // a test's own sender, else kept in `mailed`
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ mail: async (to, m) => (sender ? sender(to, m) : void mailed.push({ to, ...m })) })));
after(() => t.close());
beforeEach(async () => {
  await t.db.delete(deliveries);
  await t.db.delete(inboxItems);
  mailed = [];
  sender = null;
});

const device = { name: "iPhone", client: "app" as const };
const MIN = 60_000, DAY = 24 * 60 * MIN;
let n = 0;
const phone = () => `6${String(4_000_000 + ++n * 17).padStart(9, "0")}`;
const email = () => `n${++n}@example.com`;
const key = (to: string) => (to.includes("@") ? to : `+91${to}`);
const verify = async (to: string, extra: object = {}) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to })).status, 200);
  return t.call("POST", "/auth/code/verify", { to, code: t.lastCode(key(to)), device, ...extra });
};
type A = { p: string; access: string; me: { id: string }; email?: string };
// A new account by phone; `withEmail` puts a verified email on it.
const join = async (withEmail = false): Promise<A> => {
  const p = phone();
  const v = await verify(p);
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  const a: A = { p, ...s.body };
  if (withEmail) {
    a.email = email();
    await t.db.update(users).set({ email: a.email, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, a.me.id));
  }
  return a;
};
const inbox = (userId: string) => t.db.select().from(inboxItems).where(eq(inboxItems.userId, userId));
const rows = (kind: string) => t.db.select().from(deliveries).where(eq(deliveries.kind, kind));
const row = async (id: string) => (await t.db.select().from(deliveries).where(eq(deliveries.id, id)))[0]!;
const queue = async (to: Notice["to"], kind: NoticeKind = "accountLifted") => {
  await t.notify({ to, kind, data: {} });
  return (await rows(kind)).find((d) => d.status === "queued")!;
};

test("route to row: a sign-in change writes the inbox item, a queued email and a skipped push, then sends", async () => {
  const a = await join(true);
  t.tick(30_000);
  const np = phone();
  assert.equal((await t.call("POST", "/auth/code", { to: np })).status, 200); // a code to the new number
  const code = t.lastCode(key(np));
  assert.equal((await t.call("PUT", "/me/phone", { to: np, code }, a.access)).status, 200);

  const items = (await inbox(a.me.id)).filter((i) => i.kind === "signInMethodChanged");
  assert.equal(items.length, 1);
  assert.equal(items[0]!.app, "orbit");
  assert.deepEqual(items[0]!.opens, { to: "security" });
  assert.equal(items[0]!.fromName, "Orbit");
  const sent = await rows("signInMethodChanged");
  const mail = sent.find((d) => d.channel === "email")!;
  assert.deepEqual([mail.status, mail.target, mail.inboxItemId], ["queued", a.email, items[0]!.id]);
  const push = sent.find((d) => d.channel === "push")!;
  assert.deepEqual([push.status, push.reason, push.target], ["skipped", "noDevice", ""]);

  assert.equal(await t.deliver(), 1);
  const after = await row(mail.id);
  assert.equal(after.status, "sent");
  assert.ok(after.sentAt);
  assert.equal(after.lockedUntil, null);
  assert.equal(mailed.length, 1);
  assert.equal(mailed[0]!.to, a.email);
  assert.equal(mailed[0]!.replyTo, "hello@heyorbit.in");
  assert.equal(mailed[0]!.subject, "Your Orbit sign-in changed");
});

test("dedupe: the same key twice writes and sends once; no key writes twice", async () => {
  const a = await join(true);
  const n1: Notice = { to: { userId: a.me.id }, kind: "signInMethodChanged", data: { method: "passkey", change: "added" }, key: "pk-1" };
  await t.notify(n1);
  await t.notify(n1);
  assert.equal((await inbox(a.me.id)).length, 1);
  assert.equal((await rows("signInMethodChanged")).filter((d) => d.channel === "email").length, 1);
  await t.deliver();
  await t.deliver();
  assert.equal(mailed.length, 1);

  const { key: _, ...unkeyed } = n1;
  await t.notify(unkeyed);
  await t.notify(unkeyed);
  assert.equal((await inbox(a.me.id)).length, 3);
  assert.equal((await rows("signInMethodChanged")).filter((d) => d.channel === "email").length, 3);
});

test("recipients: a phone contact, an unknown email, a deleted account, an unproved email", async () => {
  const b = await join();
  await t.notify({ to: { contact: `+91${b.p}` }, kind: "signInMethodChanged", data: { method: "email", change: "added" } });
  assert.equal((await inbox(b.me.id)).length, 1);
  const mail = (await rows("signInMethodChanged")).find((d) => d.channel === "email")!;
  assert.deepEqual([mail.status, mail.reason, mail.userId, mail.contact], ["skipped", "noEmail", b.me.id, `+91${b.p}`]);

  await t.notify({ to: { contact: "nobody@example.com" }, kind: "teamInvite", data: { hostName: "Hyderabad Runners", role: "admin" } });
  const invite = await rows("teamInvite");
  assert.equal(invite.length, 1); // no push row: nobody to push to
  assert.deepEqual([invite[0]!.status, invite[0]!.target, invite[0]!.userId], ["queued", "nobody@example.com", null]);
  assert.equal((await t.db.select().from(inboxItems).where(eq(inboxItems.kind, "teamInvite"))).length, 0);

  const gone = await join(true);
  await t.db.update(users).set({ deletedAt: new Date(t.now()) }).where(eq(users.id, gone.me.id));
  await t.notify({ to: { userId: gone.me.id }, kind: "accountLifted", data: {} });
  assert.equal((await rows("accountLifted")).length, 0);

  const unproved = await join();
  await t.db.update(users).set({ email: email(), emailVerifiedAt: null }).where(eq(users.id, unproved.me.id));
  await t.notify({ to: { userId: unproved.me.id }, kind: "accountLifted", data: {} });
  const lifted = await rows("accountLifted");
  assert.deepEqual([lifted.length, lifted[0]!.status, lifted[0]!.reason], [1, "skipped", "noEmail"]);
});

test("account state: a suspended account gets Must kinds only", async () => {
  const a = await join(true);
  await t.db.update(users).set({ suspendedAt: new Date(t.now()), suspendedUntil: null }).where(eq(users.id, a.me.id));
  await t.notify({ to: { userId: a.me.id }, kind: "accountSuspended", data: { until: null, reason: "Spam" } });
  assert.equal((await rows("accountSuspended"))[0]!.status, "queued");
  await t.notify({ to: { userId: a.me.id }, kind: "teamRoleStarted", data: { hostName: "Hyderabad Runners", role: "desk" } });
  const started = await rows("teamRoleStarted");
  assert.deepEqual(started.map((d) => [d.channel, d.status, d.reason]), [["email", "skipped", "accountState"]]);
  assert.equal((await inbox(a.me.id)).length, 0);

  // Waiting for deletion counts too.
  const b = await join(true);
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()) }).where(eq(users.id, b.me.id));
  await t.notify({ to: { userId: b.me.id }, kind: "teamLeft", data: { hostName: "Hyderabad Runners", name: "Asha" } });
  assert.equal((await rows("teamLeft"))[0]!.reason, "accountState");
});

test("retries: refused fails at once, not set up skips, throttled and unknown retry after 1, 5, 30 minutes then fail", async () => {
  const a = await join(true);
  const failWith = (reason: NotSent["reason"]) => (sender = async () => { throw new NotSent("email", reason, `554 rejected ${a.email}`); });

  failWith("refused");
  let d = await queue({ userId: a.me.id });
  await t.deliver();
  assert.deepEqual([(await row(d.id)).status, (await row(d.id)).reason, (await row(d.id)).tries], ["failed", "refused", 1]);

  await t.db.delete(deliveries);
  failWith("notSetUp");
  d = await queue({ userId: a.me.id });
  await t.deliver();
  assert.deepEqual([(await row(d.id)).status, (await row(d.id)).reason], ["skipped", "notSetUp"]);

  for (const reason of ["throttled", "unknown"] as const) {
    await t.db.delete(deliveries);
    failWith(reason);
    d = await queue({ userId: a.me.id });
    for (const [i, wait] of [1, 5, 30].entries()) {
      await t.deliver();
      const r = await row(d.id);
      assert.deepEqual([r.status, r.tries, r.runAt.getTime()], ["queued", i + 1, t.now() + wait * MIN], `${reason} try ${i + 1}`);
      assert.equal(await t.deliver(), 0); // not due yet
      t.tick(wait * MIN);
    }
    await t.deliver();
    const r = await row(d.id);
    assert.deepEqual([r.status, r.reason, r.tries], ["failed", reason, 4]);
  }

  // Any other error counts as unknown.
  await t.db.delete(deliveries);
  sender = async () => { throw new Error("socket hang up"); };
  d = await queue({ userId: a.me.id });
  await t.deliver();
  assert.deepEqual([(await row(d.id)).status, (await row(d.id)).reason], ["queued", "unknown"]);
});

test("a row stuck in sending is claimed again once its lock has passed, not before", async () => {
  const a = await join(true);
  const d = await queue({ userId: a.me.id });
  await t.db.update(deliveries).set({ status: "sending", lockedUntil: new Date(t.now() + MIN) }).where(eq(deliveries.id, d.id));
  assert.equal(await t.deliver(), 0);
  assert.equal((await row(d.id)).status, "sending");
  await t.db.update(deliveries).set({ lockedUntil: new Date(t.now() - 1000) }).where(eq(deliveries.id, d.id));
  assert.equal(await t.deliver(), 1);
  assert.equal((await row(d.id)).status, "sent");
  assert.equal(mailed.length, 1);
});

test("rollback: a notice written in a transaction goes with it", async () => {
  const a = await join(true);
  await assert.rejects(
    t.db.transaction(async (tx) => {
      await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: { method: "google", change: "added" } }, tx);
      throw new Error("rolled back");
    }),
    /rolled back/,
  );
  assert.equal((await inbox(a.me.id)).length, 0);
  assert.equal((await rows("signInMethodChanged")).length, 0);
  assert.equal(await t.deliver(), 0);
  assert.equal(mailed.length, 0);
});

test("concurrency: three workers at once send each of 50 emails exactly once", async () => {
  for (let i = 0; i < 50; i++) await t.notify({ to: { contact: `c${i}@example.com` }, kind: "accountLifted", data: {} });
  sender = async (to, m) => {
    await new Promise((r) => setTimeout(r, 2));
    mailed.push({ to, ...m });
  };
  while ((await Promise.all([t.deliver(), t.deliver(), t.deliver()])).some((x) => x > 0));
  assert.equal(mailed.length, 50);
  assert.equal(new Set(mailed.map((m) => m.to)).size, 50);
  const all = await rows("accountLifted");
  assert.ok(all.every((d) => d.status === "sent" && d.tries === 1));
});

test("welcome: once on sign-up with an email; recorded as undelivered by phone alone", async () => {
  const e = email(), p = phone();
  const v = await verify(e);
  assert.equal(v.body.step, "phone");
  const v2 = await verify(p, { signup: v.body.signup });
  assert.equal(v2.body.step, "aboutYou");
  const s = await t.call("POST", "/auth/signup", { signup: v2.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  const w = (await rows("welcome")).filter((d) => d.userId === s.body.me.id);
  assert.deepEqual(w.map((d) => [d.channel, d.status, d.target]), [["email", "queued", e]]);
  assert.equal(w[0]!.dedupeKey, `welcome:${s.body.me.id}:welcome`);
  await t.deliver();
  assert.equal(mailed.find((m) => m.to === e)?.subject, "Welcome to Orbit");

  const b = await join();
  const bw = (await rows("welcome")).filter((d) => d.userId === b.me.id);
  assert.deepEqual(bw.map((d) => [d.status, d.reason]), [["skipped", "noEmail"]]);
});

test("cleanup: inbox items and deliveries over 180 days old go", async () => {
  const a = await join();
  const at = (days: number) => new Date(t.now() - days * DAY);
  for (const days of [181, 179]) {
    const [item] = await t.db
      .insert(inboxItems)
      .values({ userId: a.me.id, app: "orbit", kind: "accountLifted", type: "account", fromName: "Orbit", text: "x", dedupeKey: `old-${days}`, createdAt: at(days) })
      .returning();
    await t.db.insert(deliveries).values({ kind: "accountLifted", channel: "email", dedupeKey: `old-${days}`, payload: {}, status: "sent", runAt: at(days), createdAt: at(days), inboxItemId: item!.id });
  }
  await pruneNotifications(t.db, t.now());
  assert.deepEqual((await rows("accountLifted")).map((d) => d.dedupeKey), ["old-179"]);
  assert.deepEqual((await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, a.me.id), eq(inboxItems.kind, "accountLifted")))).map((i) => i.dedupeKey), ["old-179"]);
});

test("email change: the old address is told, the inbox item and log row are the account's", async () => {
  const a = await join(true);
  t.tick(30_000);
  const ne = email();
  assert.equal((await t.call("POST", "/auth/code", { to: ne })).status, 200);
  assert.equal((await t.call("PUT", "/me/email", { to: ne, code: t.lastCode(ne) }, a.access)).status, 200);
  const items = (await inbox(a.me.id)).filter((i) => i.kind === "signInMethodChanged");
  assert.equal(items.length, 1);
  const mail = (await rows("signInMethodChanged")).find((d) => d.channel === "email")!;
  assert.deepEqual([mail.status, mail.target, mail.contact, mail.userId, mail.inboxItemId], ["queued", a.email, a.email, a.me.id, items[0]!.id]);
});

test("team invites: 20 a day per inviter, 1 a day per address; the subject never carries the host name", async () => {
  const a = await join();
  const h = (await t.call("POST", "/hosts", { name: "Free iPhones <b>here</b>", kind: "comedy-group", city: "Hyderabad" }, a.access)).body;
  const invite = (to: string) => t.call("POST", `/hosts/${h.id}/team`, { to }, a.access);
  const first = email();
  const r = await invite(first);
  assert.equal(r.status, 201);
  assert.equal((await t.call("DELETE", `/hosts/${h.id}/team/${r.body.id}`, undefined, a.access)).status, 204);
  const again = await invite(first);
  assert.deepEqual([again.status, again.body.error], [429, "tooMany"]); // withdrawn, but that address had its one today
  for (let i = 0; i < 18; i++) assert.equal((await invite(email())).status, 201);
  const over = await invite(email());
  assert.deepEqual([over.status, over.body.error], [429, "tooMany"]); // the 21st try today
  t.tick(DAY);
  assert.equal((await invite(first)).status, 201);

  await t.deliver();
  const m = mailed.find((x) => x.to === first)!;
  assert.equal(m.subject, "You’re invited to a team on Orbit");
  assert.ok(!m.html.includes("<b>here") && m.html.includes("Free iPhones &#60;b&#62;"));
});

test("data: a lone surrogate or NUL is mended, not a failed write; welcome carries no name", async () => {
  const a = await join(true);
  await t.notify({ to: { userId: a.me.id }, kind: "hostVerified", data: { hostName: "Club \uD800\u0000x" } });
  const [item] = (await inbox(a.me.id)).filter((i) => i.kind === "hostVerified");
  assert.equal(item!.text, "Club \uFFFDx is verified");
  assert.deepEqual((await rows("welcome")).find((d) => d.userId === a.me.id)!.payload, {});
});

test("notify on its own: a failed write is all or nothing, and never throws at its caller", async () => {
  const a = await join(true);
  const items = (await inbox(a.me.id)).length;
  // An address too big for the deliveries index: the email row's insert fails after the inbox item's.
  const huge = `${randomBytes(4000).toString("hex")}@example.com`;
  await t.notify({ to: { contact: huge, userId: a.me.id }, kind: "signInMethodChanged", data: {} }).catch(assert.fail);
  assert.equal((await inbox(a.me.id)).length, items);
  assert.equal((await rows("signInMethodChanged")).length, 0);
});

test("optional kinds write the inbox and queue the email (held until PR 6)", async () => {
  const a = await join(true);
  await t.notify({ to: { userId: a.me.id }, kind: "teamRoleStarted", data: { hostName: "Club", role: "desk" } });
  assert.equal((await inbox(a.me.id)).filter((i) => i.kind === "teamRoleStarted").length, 1);
  const mail = (await rows("teamRoleStarted")).find((d) => d.channel === "email")!;
  assert.deepEqual([mail.status, mail.reason], ["queued", null]);
});

test("day-30 deletion: inbox gone, old rows scrubbed, nothing queued sends, the goodbye goes to the old address", async () => {
  const a = await join(true);
  await t.notify({ to: { userId: a.me.id }, kind: "accountLifted", data: { note: "x" } });
  await t.deliver(); // one sent row
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: { method: "passkey", change: "added" } }); // an inbox item
  await t.notify({ to: { userId: a.me.id }, kind: "accountSuspended", data: { reason: "Spam" } }); // one still queued
  assert.ok((await inbox(a.me.id)).length > 0);
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now() - 31 * DAY), deletionDueAt: new Date(t.now() - 1) }).where(eq(users.id, a.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);

  assert.equal((await inbox(a.me.id)).length, 0);
  assert.equal((await t.db.select().from(deliveries).where(eq(deliveries.userId, a.me.id))).length, 0);
  const lifted = (await rows("accountLifted")).find((d) => d.channel === "email")!;
  assert.deepEqual([lifted.status, lifted.userId, lifted.contact, lifted.payload, lifted.target], ["sent", null, null, {}, `deleted:${lifted.id}`]);
  for (const kind of ["accountSuspended", "signInMethodChanged"]) {
    const held = (await rows(kind)).find((d) => d.channel === "email")!;
    assert.deepEqual([held.status, held.reason, held.payload], ["skipped", "accountDeleted", {}], kind);
  }
  const bye = (await rows("accountDeleted")).find((d) => d.channel === "email")!;
  assert.deepEqual([bye.status, bye.target, bye.userId], ["queued", a.email, null]);
  mailed = [];
  await t.deliver();
  assert.deepEqual(mailed.map((m) => [m.to, m.subject]), [[a.email, "Your Orbit account is deleted"]]);
});

test("lease: a row another worker took over is neither sent nor overwritten; each send gets a fresh lock", async () => {
  await t.notify({ to: { contact: "l1@example.com" }, kind: "accountLifted", data: {} });
  await t.notify({ to: { contact: "l2@example.com" }, kind: "accountLifted", data: {} });
  const steal = (to: string) => t.db.update(deliveries).set({ tries: sql`${deliveries.tries} + 1` }).where(eq(deliveries.target, to));
  sender = async (to, m) => {
    mailed.push({ to, ...m });
    await steal(to); // taken over mid-send: the result isn't written over the new claim
    await steal(to === "l1@example.com" ? "l2@example.com" : "l1@example.com"); // taken over before its turn: not sent
  };
  assert.equal(await t.deliver(), 2);
  assert.equal(mailed.length, 1);
  assert.deepEqual((await rows("accountLifted")).map((d) => [d.status, d.tries]), [["sending", 2], ["sending", 2]]);

  await t.db.delete(deliveries);
  await t.notify({ to: { contact: "l3@example.com" }, kind: "accountLifted", data: {} });
  await t.notify({ to: { contact: "l4@example.com" }, kind: "accountLifted", data: {} });
  const locks: number[] = [];
  sender = async (to) => {
    locks.push((await rows("accountLifted")).find((d) => d.target === to)!.lockedUntil!.getTime() - t.now());
    t.tick(3 * MIN); // a slow send
  };
  await t.deliver();
  assert.deepEqual(locks, [2 * MIN, 2 * MIN]);
});

// The data each call site passes today (build plan section 8).
const SAMPLES: Partial<Record<NoticeKind, Record<string, unknown>>> = {
  welcome: { name: "Riya" },
  signInMethodChanged: { method: "passkey", change: "added", name: "iPhone" },
  signInMethodChangeHeld: { method: "account", change: "delete", until: "2026-12-03T10:00:00.000Z" },
  phoneMovedAway: { phone: "+919876543210" },
  deletionScheduled: { dueAt: "2026-12-26T10:00:00.000Z" },
  deletionCancelled: {},
  deletionBlocked: { blockers: [{ kind: "onlyStaffHolder" }] },
  accountDeleted: {},
  accountSuspended: { until: null, reason: "Spam" },
  accountLifted: {},
  teamInvite: { seatId: "s", hostId: "h", hostName: "Hyderabad Runners", role: "admin" },
  teamInviteWithdrawn: { hostId: "h", hostName: "Hyderabad Runners", contact: "+919876543210" },
  teamAccepted: { seatId: "s", hostId: "h", name: "Asha" },
  teamRoleStarted: { hostId: "h", hostName: "Hyderabad Runners", role: "desk" },
  teamRemoved: { hostId: "h", hostName: "Hyderabad Runners" },
  teamLeft: { hostId: "h", hostName: "Hyderabad Runners", name: "Asha" },
  hostStatus: { hostId: "h", hostName: "Hyderabad Runners", status: "paused" },
  hostVerified: { hostId: "h", hostName: "Hyderabad Runners" },
  hostUnverified: { hostId: "h", hostName: "Hyderabad Runners", reason: "Docs expired" },
  hostVerifyDeclined: { hostId: "h", hostName: "Hyderabad Runners", reason: "Your page doesn’t show the Orbit link" },
  hostOwnerOffered: { hostId: "h", hostName: "Hyderabad Runners", name: "Asha", until: "2026-12-10T10:00:00.000Z" },
  hostOwnerAsked: { hostId: "h", hostName: "Hyderabad Runners", name: "Asha", why: "unreachable", from: "2026-12-03T10:00:00.000Z" },
  hostOwnerClosed: { hostId: "h", hostName: "Hyderabad Runners", name: "Asha", ask: true, how: "stopped", reason: null, until: "2026-12-26T10:00:00.000Z" },
  ownerChange: { hostId: "h", hostName: "Hyderabad Runners", name: "Asha", you: "old", how: "handover", until: "2026-12-03T10:00:00.000Z" },
  hostSuspended: { hostId: "h", hostName: "Hyderabad Runners", reason: "Reports" },
  hostLifted: { hostId: "h", hostName: "Hyderabad Runners" },
  hostParentSet: { hostId: "h", hostName: "Hyderabad Runners", parentId: "p", parentName: "Runners India" },
  eventRequestAnswered: { requestId: "r", decision: "changes", name: "Hyderabad Runners", reason: "Add a date" },
  slotReleased: { claimId: "c", hostId: "h", hostName: "Turf 9", start: "2026-11-26T12:30:00.000Z" },
  slotConfirmed: { claimId: "c", hostId: "h", hostName: "Turf 9", station: "5-a-side", start: "2026-11-26T12:30:00.000Z", count: 1, code: "K7QX2M4P" },
  waitlistSeatsFree: { eventId: "e", slug: "open-mic-night-abc123", title: "Open Mic Night", hostName: "Jam Circle" },
  slotFreedAgain: { alertId: "a", hostId: "h", venueId: "h", hostName: "Turf 9", station: "5-a-side", start: "2026-11-26T12:30:00.000Z" },
  slotBooked: { claimId: "c", hostId: "h", hostName: "Turf 9", station: "5-a-side", start: "2026-11-26T12:30:00.000Z", count: 1 },
  slotCancelled: { claimId: "c", hostId: "h", hostName: "Turf 9", station: "5-a-side", start: "2026-11-26T12:30:00.000Z", count: 1 },
  venueAsked: { askId: "a", hostId: "h", hostName: "Gachibowli Runners", venueName: "Kickoff Arena", title: "Sunday Run Club", start: "2026-12-20T00:30:00.000Z", end: "2026-12-20T02:30:00.000Z" },
  venueAccepted: { askId: "a", eventId: "e", venueName: "Kickoff Arena", title: "Sunday Run Club", start: "2026-12-20T00:30:00.000Z", end: "2026-12-20T02:30:00.000Z" },
  venueDeclined: { askId: "a", eventId: "e", venueName: "Kickoff Arena", title: "Sunday Run Club", start: "2026-12-20T00:30:00.000Z", end: "2026-12-20T02:30:00.000Z", reason: "Pitch resurfacing" },
  staffGrantAdded: { userId: "u", roles: ["Support", "Finance"], reason: "New hire", by: "b", startsAt: null, grants: ["g"] },
  staffGrantStarted: { userId: "u", role: "Support", reason: "New hire", by: "b" },
  staffGrantEnded: { userId: "u", role: "Support", reason: "Left", by: "b" },
  staffRiskyAction: { action: "people.suspend", userId: "u", reason: "Spam", by: "b" },
  staffHeavyPaging: { by: "b", pages: 200 },
};

test("wording: every called kind builds a subject, text and html; data is escaped; never an id", () => {
  for (const [kind, data] of Object.entries(SAMPLES) as [NoticeKind, Record<string, unknown>][]) {
    const e = emailFor(kind, data);
    assert.ok(e.subject && e.subject !== "A message from Orbit", kind);
    assert.ok(!/undefined|null|\[object|!/.test(e.subject + e.text), `${kind}: ${e.text}`);
    assert.ok(e.text.startsWith(e.subject) && e.text.includes("Terms: https://heyorbit.in/terms"), kind);
    assert.ok(e.html.startsWith("<!doctype html>") && !e.html.includes("See the role"), kind);
    assert.equal(e.replyTo, "hello@heyorbit.in");
    for (const id of ["seatId", "hostId", "userId", "by", "claimId", "parentId"]) {
      if (typeof data[id] === "string") assert.ok(!e.text.includes(` ${data[id]} `), `${kind} prints ${id}`);
    }
  }
  assert.match(emailFor("staffRiskyAction", SAMPLES.staffRiskyAction).text, /staff access on Orbit/);
  assert.match(emailFor("accountLifted").text, /can’t be switched off/);
  assert.match(emailFor("phoneMovedAway", SAMPLES.phoneMovedAway).text, /ending in 3210 /);
  assert.ok(!emailFor("phoneMovedAway", SAMPLES.phoneMovedAway).text.includes("9876543210"));
  assert.equal(emailFor("deletionScheduled", SAMPLES.deletionScheduled).subject, "Your Orbit account will be deleted on 26 Dec");
  assert.equal(emailFor("hostParentSet", { hostName: "Club" }).subject, "Club is no longer part of another host");
  assert.equal(emailFor("bookingConfirmed", {}).subject, "A message from Orbit"); // a kind with no wording yet

  const evil = "<script>alert(1)</script>";
  for (const e of [emailFor("hostSuspended", { hostName: evil, reason: evil }), emailFor("accountSuspended", { reason: evil })]) {
    assert.ok(!e.html.includes("<script>"));
    assert.ok(e.html.includes("&#60;script&#62;"));
  }
  assert.deepEqual(inboxFor("teamRemoved", SAMPLES.teamRemoved), { text: "You no longer have access to this team.", fromName: "Hyderabad Runners", opens: null });
  assert.deepEqual(inboxFor("hostVerified", SAMPLES.hostVerified).text, "Hyderabad Runners is verified");
  assert.equal(inboxFor("hostVerifyDeclined", { ...SAMPLES.hostVerifyDeclined, reason: "No link." }).text, "Orbit declined your ask to be verified. Reason: No link.");
  assert.equal(inboxFor("teamAccepted", { ...SAMPLES.teamAccepted, role: "desk" }).text, "Asha is on the counter now, as Desk.");
  assert.equal(inboxFor("teamAccepted", { role: "desk" }).text, "Someone is on the counter now, as Desk.");
  assert.equal(inboxFor("teamAccepted", { ...SAMPLES.teamAccepted, role: "admin" }).text, "Confirm them as Admin to start their role.");
  assert.equal(emailFor("slotCancelled", SAMPLES.slotCancelled).subject, "Booking cancelled at Turf 9");
});

test("wording: a host's owner, as each person it concerns reads it", () => {
  const said = (kind: NoticeKind, d: object) => inboxFor(kind, { ...SAMPLES[kind], ...d }).text;
  const tell = "Not you? Tell Orbit in Help and support, or write to hello@heyorbit.in.";
  assert.equal(said("hostOwnerAsked", {}), "They asked Orbit because they can’t reach the owner. Not right? Any Admin can stop it, in Orbit Event Partner or the Orbit Console. Orbit decides from 3 Dec. The bank account can’t change and payouts wait until that’s settled.");
  assert.equal(said("ownerChange", {}), `Asha is the owner now. You’re still an Admin. ${tell}`);
  assert.equal(said("ownerChange", { how: "undo" }), `Orbit gave it back to Asha, who owned it before. ${tell}`);
  assert.equal(said("ownerChange", { you: "admin" }), "Asha is the owner now.");
  assert.equal(said("ownerChange", { you: "new" }), "Its bank account can’t be added or changed until 3 Dec. To ask for payouts, sign Orbit’s host agreement.");
  assert.equal(said("ownerChange", { you: "new", how: "undo" }), "Only you can add or change its bank account until 3 Dec. To ask for payouts, sign Orbit’s host agreement if you haven’t.");
  for (const ask of [true, false]) assert.equal(said("hostOwnerClosed", { ask, how: "undone", until: null }), "Orbit changed the host’s owner back, so this closed.");
  assert.equal(said("hostOwnerClosed", { how: "archived" }), "The owner archived the host, so this closed.");
  assert.equal(emailFor("ownerChange", { ...SAMPLES.ownerChange, you: "new", how: "undo" }).subject, "You’re the owner of Hyderabad Runners again");
  assert.equal(said("hostOwnerClosed", {}), "The owner or another Admin stopped it. You can ask again from 26 Dec.");
  assert.equal(said("hostOwnerClosed", { how: "declined", reason: "The owner is here" }), "Orbit declined it. Reason: The owner is here. You can ask again from 26 Dec.");
  assert.equal(said("hostOwnerClosed", { ask: false }), "The offer is closed. You’re still the owner.");
  assert.match(emailFor("hostOwnerOffered", { ...SAMPLES.hostOwnerOffered, hostId: "h1" }).text, /Open the Console: https:\/\/console\.heyorbit\.in\/h1/);
  const held = emailFor("signInMethodChangeHeld", { method: "host", change: "change the owner of", until: "2026-12-03T10:00:00.000Z" });
  assert.equal(held.subject, "A change to a host’s owner is on hold");
  assert.match(held.text, /Someone tried to change a host’s owner from your account\. It’s on hold until 3 Dec\./);
  assert.ok(!/sign-in/.test(held.subject + held.text.split("You’re getting")[0]));
  for (const kind of ["hostOwnerOffered", "hostOwnerAsked", "hostOwnerClosed", "ownerChange", "staffOwnerAsked"] as const) assert.ok(!emailFor(kind, SAMPLES[kind]).text.includes("—"), kind);
});

test("wording: eventChanged gives the new day and place, and the refund's end only when one opened", () => {
  const d = { eventId: "e", title: "Open Mic Night", hostName: "Jam Circle", startsAt: "2026-12-05T13:30:00.000Z", was: "2026-12-04T13:30:00.000Z", venue: "The Courtyard" };
  assert.equal(emailFor("eventChanged", d).subject, "Open Mic Night has changed");
  assert.equal(inboxFor("eventChanged", d).text, "Now 5 Dec, 7:00 pm at The Courtyard.");
  assert.equal(inboxFor("eventChanged", { ...d, venue: null, refundUntil: "2026-12-12T13:30:00.000Z" }).text, "Now 5 Dec, 7:00 pm. Can’t make it? Get a full refund in the app until 12 Dec.");
});

test("wording: seriesDatesAdded names the host and the event", () => {
  const d = { eventId: "e", title: "Open Mic Night", hostName: "Jam Circle" };
  assert.equal(emailFor("seriesDatesAdded", d).subject, "Jam Circle added dates to Open Mic Night");
  assert.equal(inboxFor("seriesDatesAdded", d).text, "You’re on the new dates too.");
});

test("wording: showUpdate says what happened to the show, from its host or Orbit, once for a series; actLeft who left which date", () => {
  const d = { eventId: "e", hostId: "h", title: "Open Mic Night", hostName: "Jam Circle", actName: "Tara Menon", start: "2026-12-05T13:30:00.000Z", venue: "The Courtyard", later: 0 };
  const says = (o: object) => [emailFor("showUpdate", { ...d, ...o }).subject, inboxFor("showUpdate", { ...d, ...o }).text];
  assert.deepEqual(says({ change: "added" }), ["Tara Menon is on Open Mic Night", "Jam Circle put Tara Menon on Open Mic Night, 5 Dec, 7:00 pm at The Courtyard."]);
  assert.deepEqual(says({ change: "added", later: 11, venue: null })[1], "Jam Circle put Tara Menon on Open Mic Night, 5 Dec, 7:00 pm, and 11 later dates.");
  assert.deepEqual(says({ change: "added", hostName: undefined })[1], "Orbit put Tara Menon on Open Mic Night, 5 Dec, 7:00 pm at The Courtyard.");
  assert.deepEqual(says({ change: "removed" }), ["Tara Menon is off Open Mic Night", "Jam Circle took Tara Menon off Open Mic Night, 5 Dec."]);
  assert.deepEqual(says({ change: "removed", start: undefined })[1], "Jam Circle took Tara Menon off Open Mic Night, which isn’t published any more.");
  assert.deepEqual(says({ change: "removed", title: undefined, start: undefined }), ["Tara Menon is off a show", "Jam Circle took Tara Menon off a show that isn’t published any more."]);
  assert.deepEqual(says({ change: "moved" }), ["Open Mic Night has changed", "Tara Menon’s show Open Mic Night is now 5 Dec, 7:00 pm at The Courtyard."]);
  assert.deepEqual(says({ change: "moved", later: 1 })[1], "Tara Menon’s show Open Mic Night is now 5 Dec, 7:00 pm at The Courtyard. 1 later date changed too.");
  assert.deepEqual(says({ change: "cancelled" }), ["Open Mic Night is cancelled", "Tara Menon’s show Open Mic Night is cancelled: 5 Dec."]);
  assert.deepEqual(says({ change: "cancelled", later: 3 })[1], "Tara Menon’s show Open Mic Night is cancelled: 5 Dec and 3 later dates.");
  assert.deepEqual(says({ change: "left", name: "Riya Kapoor", later: 2 }), ["Tara Menon left Open Mic Night", "Riya Kapoor took Tara Menon off Open Mic Night, 5 Dec and 2 later dates."]);
  assert.deepEqual(says({ change: "left" })[1], "An Admin took Tara Menon off Open Mic Night, 5 Dec.");
  // The email: the same words, as text and as HTML, escaped.
  for (const change of ["added", "removed", "moved", "cancelled", "left"]) {
    const [subject, line] = says({ change, later: 1 });
    const m = emailFor("showUpdate", { ...d, change, later: 1 });
    assert.ok(m.text.startsWith(`${subject}\n\n${line}\n`), m.text);
    assert.ok(m.html.includes(line!), change);
  }
  const typed = emailFor("showUpdate", { ...d, change: "added", title: "<b>Jam</b>" }).html;
  assert.ok(!typed.includes("<b>Jam</b>") && typed.includes("&#60;b&#62;Jam"));
  assert.deepEqual([inboxFor("showUpdate", { ...d, change: "added" }).fromName, inboxFor("showUpdate", { ...d, hostName: undefined, change: "added" }).fromName], ["Jam Circle", "Orbit"]);
  assert.deepEqual(inboxFor("actLeft", d).text, "Tara Menon left Open Mic Night, 5 Dec.");
  assert.deepEqual(inboxFor("actLeft", { ...d, later: 1 }).text, "Tara Menon left Open Mic Night, 5 Dec and 1 later date.");
  // On an event, so a Venue's lands with Event Partner's (the Console reads it there), as seriesDatesAdded does.
  assert.equal(inboxApp("showUpdate", { ...d, hostKind: "venue" }), "launch");
});

test("wording: eventCancelled names the reason with one stop, and the money only when some comes back", () => {
  const base = { eventId: "e", title: "Open Mic Night", hostName: "Jam Circle" };
  const free = { ...base, reason: "Venue flooded" };
  const paid = { ...base, reason: "Venue flooded.", refundPaise: 49900 };
  const freeLine = "Open Mic Night is cancelled. Reason: Venue flooded.";
  const paidLine = "Open Mic Night is cancelled. Reason: Venue flooded. ₹499 comes back to you.";
  for (const [d, line] of [[free, freeLine], [paid, paidLine], [{ ...free, refundPaise: 0 }, freeLine]] as const) {
    const e = emailFor("eventCancelled", d);
    assert.equal(e.subject, "Open Mic Night is cancelled");
    assert.ok(e.text.includes(line), e.text);
    assert.equal(inboxFor("eventCancelled", d).text, line);
    assert.deepEqual(pushFor("eventCancelled", d), { title: "Jam Circle", body: line, opens: { to: "ticket", event: "e" } });
  }
  assert.equal(inboxFor("eventCancelled", { eventId: "e", title: "Open Mic Night", reason: "Rain" }).fromName, "Orbit");
});

test("wording: teamRoleStarted names the role", () => {
  assert.equal(inboxFor("teamRoleStarted", { hostName: "Club", role: "desk" }).text, "You’re on the team as Desk.");
  assert.equal(inboxFor("teamRoleStarted", { hostName: "Club", role: "admin" }).text, "You’re on the team as Admin.");
  assert.equal(inboxFor("teamRoleStarted", { hostName: "Club", role: "crew" }).text, "You’re on the team as Crew.");
});

test("a host notice carries its host's kind: a Venue's lands in Play Partner, an event host's in Event Partner", async () => {
  const a = await join();
  const hostOf = async (kind: "venue" | "comedy-group") =>
    (await t.db.insert(hosts).values({ name: "H", slug: `h-${randomBytes(6).toString("hex")}`, kind, city: "Hyderabad", ownerId: a.me.id, createdBy: a.me.id }).returning({ id: hosts.id }))[0]!.id;
  for (const [kind, app] of [["venue", "station"], ["comedy-group", "launch"]] as const) {
    const hostId = await hostOf(kind);
    await t.notify({ to: { userId: a.me.id }, kind: "payoutPaid", data: { hostId, amountPaise: 100, utr: "U1" }, key: hostId });
    const [item] = (await inbox(a.me.id)).filter((i) => i.dedupeKey.endsWith(hostId));
    assert.equal(item!.app, app, kind);
    const [d] = await t.db.select().from(deliveries).where(eq(deliveries.dedupeKey, item!.dedupeKey)).limit(1);
    assert.equal((d!.payload as { hostKind?: string }).hostKind, kind);
  }
  // A malformed or unknown host id never throws: the notice lands where it did.
  for (const hostId of ["not-a-uuid", "00000000-0000-4000-8000-000000000000"]) {
    await t.notify({ to: { userId: a.me.id }, kind: "payoutPaid", data: { hostId, amountPaise: 100, utr: "U1" }, key: hostId });
    const [item] = (await inbox(a.me.id)).filter((i) => i.dedupeKey.endsWith(hostId));
    assert.equal(item!.app, "launch");
  }
});

test("staff kinds land in a holder's HQ inbox with their own line, opening nothing, and still email", async () => {
  const a = await join(true);
  await t.db.insert(staffGrants).values({ userId: a.me.id, roleId: t.roles.people, addedBy: a.me.id, addedAt: new Date(t.now() - DAY), startsAt: new Date(t.now() - DAY) });
  assert.ok((await holdersOf(t.db, ["users"], new Date(t.now()))).includes(a.me.id));
  await tell(t.notify, [a.me.id], "staffRiskyAction", SAMPLES.staffRiskyAction!);
  const [item] = await inbox(a.me.id);
  assert.deepEqual([item!.app, item!.kind, item!.type, item!.fromName, item!.text, item!.opens], ["hq", "staffRiskyAction", "account", "Orbit", "Staff action: people.suspend. Reason: Spam.", null]);
  const sent = await rows("staffRiskyAction");
  // HQ's push too (PR 17): skipped with no HQ device, queued to a live one.
  assert.deepEqual(sent.map((d) => [d.channel, d.status, d.reason, d.target]).sort(), [["email", "queued", null, a.email], ["push", "skipped", "noDevice", ""]]);
  await t.deliver();
  assert.equal(mailed.filter((m) => m.to === a.email).length, 1);

  // Every staff kind's line: short, plain, never the email's bare "Role: …" or an id.
  const lines = {
    staffGrantAdded: "Staff access given: Support, Finance. Reason: New hire.",
    staffGrantStarted: "Staff access started: Support. Reason: New hire.",
    staffGrantEnded: "Staff access ended: Support. Reason: Left.",
    staffRiskyAction: "Staff action: people.suspend. Reason: Spam.",
    staffHeavyPaging: "Someone paged through 200 pages of people today.",
    broadcastWaiting: "“Doors open early” to 120 people is waiting for a second person.",
    providerFailing: "Email is failing: 6 of 25 failed in the last hour.",
  };
  const data: Record<string, Record<string, unknown>> = { ...SAMPLES, broadcastWaiting: { title: "Doors open early", audienceCount: 120 }, providerFailing: { channel: "email", failed: 6, total: 25 } };
  for (const [kind, text] of Object.entries(lines)) assert.deepEqual(inboxFor(kind as NoticeKind, data[kind]), { text, fromName: "Orbit", opens: null }, kind);
  assert.equal(inboxFor("providerFailing", { channel: "push", failed: 5, total: 24 }).text, "Push is failing: 5 of 24 failed in the last hour.");
  assert.equal(inboxFor("broadcastWaiting", { title: "Hi", audienceCount: 1 }).text, "“Hi” to 1 person is waiting for a second person.");
  assert.equal(inboxFor("staffRiskyAction", { action: "x", reason: "Spam." }).text, "Staff action: x. Reason: Spam.");
  assert.equal(inboxFor("staffGrantEnded", { role: "Support", reason: "Why?" }).text, "Staff access ended: Support. Reason: Why?");
});

test("staff kinds push to a holder's live HQ device", async () => {
  const a = await join(true);
  const [s] = await t.db.select().from(sessions).where(eq(sessions.userId, a.me.id));
  await t.db.insert(pushDevices).values({ userId: a.me.id, sessionId: s!.id, app: "hq", platform: "ios", env: "production", token: "hq-token", seenAt: new Date(t.now()) });
  await tell(t.notify, [a.me.id], "staffNewSupport", { app: "orbit" });
  const sent = await rows("staffNewSupport");
  assert.deepEqual(sent.map((d) => [d.channel, d.status, d.target]).sort(), [["email", "queued", a.email], ["push", "queued", s!.id]]);
});

test("staff queue kinds' lines: every branch, plain, no ids", () => {
  const SOON = "2026-12-13T13:30:00.000Z"; // 13 Dec, 7 pm in India
  const lines: [NoticeKind, Record<string, unknown>, string][] = [
    ["staffNewRequest", { again: false }, "A new event request is waiting."],
    // Nothing the requester typed, even when a payload carries it.
    ["staffNewRequest", { name: "Riya Kapoor +919876543210", title: "Visit evil.example", again: false }, "A new event request is waiting."],
    ["staffNewRequest", { again: true }, "An event request came back with the changes."],
    ["staffVerifyAsked", {}, "A host asked to be verified."],
    ["staffVerifyAsked", { name: "Visit evil.example" }, "A host asked to be verified."],
    ["staffOwnerAsked", {}, "An Admin asked to be their host’s owner."],
    ["staffOwnerAsked", { name: "Visit evil.example" }, "An Admin asked to be their host’s owner."],
    ["staffNewSupport", { app: "orbit" }, "A new message on Help from the Orbit app is waiting."],
    ["staffNewSupport", { app: "launch" }, "A new message on Help from Orbit Event Partner is waiting."],
    ["staffNewSupport", { app: "station" }, "A new message on Help from Orbit Play Partner is waiting."],
    ["staffNewReport", { about: "event", title: "Late Show", reason: "misleading" }, "Late Show was reported: misleading."],
    ["staffNewReport", { about: "host", title: "Punchline", reason: "scam" }, "Punchline was reported: a scam."],
    ["staffNewReport", { about: "person", title: "Founders Meetup", reason: "other" }, "Someone in the room for Founders Meetup was reported: another reason."],
    ["staffPayoutAsked", { name: "Open Mic Club", title: "Open Mic Night", amountPaise: 1_250_000 }, "Open Mic Club asked for a payout of ₹12,500 for Open Mic Night."],
    ["staffPayoutAsked", { name: "Corner Courts", title: null, amountPaise: 1_250_000 }, "Corner Courts asked for a payout of ₹12,500."],
    ["staffRefundFailed", { title: "Open Mic Night", amountPaise: 120_000 }, "Refunds on Open Mic Night are failing."],
    ["staffRefundFailed", { title: null, amountPaise: 120_000 }, "A refund of ₹1,200 failed."],
    ["staffDispute", { step: "opened", title: "Open Mic Night", amountPaise: 61_594, respondBy: SOON }, "A buyer’s bank is questioning a payment of ₹615.94 for Open Mic Night. Reply by 13 Dec, 7:00 pm."],
    ["staffDispute", { step: "opened", title: null, amountPaise: 61_594, respondBy: null }, "A buyer’s bank is questioning a payment of ₹615.94."],
    ["staffDispute", { step: "dueSoon", title: "Open Mic Night", amountPaise: 61_594, respondBy: SOON }, "A buyer’s bank is questioning a payment of ₹615.94 for Open Mic Night. Reply by 13 Dec, 7:00 pm, or it’s lost."],
    ["staffDispute", { step: "won", title: "Open Mic Night", amountPaise: 61_594, respondBy: SOON }, "The dispute on a payment of ₹615.94 for Open Mic Night was won."],
    ["staffDispute", { step: "lost", title: null, amountPaise: 61_594, respondBy: SOON }, "The dispute on a payment of ₹615.94 was lost."],
  ];
  for (const [kind, data, text] of lines) {
    assert.deepEqual(inboxFor(kind, data), { text, fromName: "Orbit", opens: null }, text);
    const e = emailFor(kind, data);
    assert.ok(!/[!{}]/.test(e.subject) && !e.subject.includes(String(data.name ?? "~")) && !e.subject.includes(String(data.title ?? "~")), e.subject);
    assert.ok(e.text.includes(text) && e.text.includes("staff access on Orbit"), kind);
  }
  assert.equal(emailFor("staffNewRequest", lines[2]![1]).subject, "An event request came back");
  assert.match(emailFor("staffRefundFailed", lines[15]![1]).text, /send it again from HQ, Money, Refunds/);
});

test("tellQueue never throws: a notify that throws, a holders read that fails, a skip that fails for one holder", async () => {
  const a = await join(true);
  await t.db.insert(staffGrants).values({ userId: a.me.id, roleId: t.roles.money, addedBy: a.me.id, addedAt: new Date(t.now() - DAY), startsAt: new Date(t.now() - DAY) });
  const at = new Date(t.now());
  await tellQueue(t.db, async () => { throw new Error("down"); }, ["refunds"], "staffRefundFailed", {}, "k", at);
  await tellQueue(t.db, t.notify, ["refunds"], "staffRefundFailed", {}, "k", at, () => { throw new Error("skip down"); });
  const broken = { select: () => { throw new Error("db down"); } } as unknown as typeof t.db;
  await tellQueue(broken, t.notify, ["refunds"], "staffRefundFailed", {}, "k", at);
  assert.equal((await rows("staffRefundFailed")).length, 0);
  // A skip that fails for one holder leaves that holder out, not the rest.
  const c = await join(true);
  await t.db.insert(staffGrants).values({ userId: c.me.id, roleId: t.roles.money, addedBy: c.me.id, addedAt: new Date(t.now() - DAY), startsAt: new Date(t.now() - DAY) });
  const failsForA = (id: string) => {
    if (id === a.me.id) throw new Error("read down");
    return false;
  };
  await tellQueue(t.db, t.notify, ["refunds"], "staffRefundFailed", { title: null, amountPaise: 500 }, "one", at, failsForA);
  const told = async (id: string) => (await inbox(id)).filter((i) => i.kind === "staffRefundFailed").length;
  assert.deepEqual([await told(a.me.id), await told(c.me.id)], [0, 1]);
  // And the same key twice: one notice.
  await tellQueue(t.db, t.notify, ["refunds"], "staffRefundFailed", { title: null, amountPaise: 500 }, "k", at);
  await tellQueue(t.db, t.notify, ["refunds"], "staffRefundFailed", { title: null, amountPaise: 500 }, "k", at);
  assert.equal((await inbox(a.me.id)).filter((i) => i.kind === "staffRefundFailed").length, 1);
});

test("inbox rows open the app's screen with the id from the data, or nothing without it", () => {
  const e = "0b9d6a3e-1c2f-4f7a-9d1e-2a3b4c5d6e7f";
  assert.deepEqual(opensFor("hostAnnouncement", { eventId: e, hostName: "H" }), { to: "ticket", event: e });
  assert.deepEqual(opensFor("refundSent", { eventId: e }), { to: "refund", event: e });
  assert.deepEqual(opensFor("followedHostEvent", { hostId: "h", eventId: e }), { to: "event", event: e });
  assert.deepEqual(opensFor("inRoomAsk", { eventId: e }), { to: "room", event: e });
  assert.deepEqual(opensFor("thanksForComing", { eventId: e }), { to: "event", event: e });
  assert.deepEqual(opensFor("slotFreedAgain", { venueId: "v" }), { to: "slot", venue: "v" });
  assert.deepEqual(opensFor("waitlistSeatsFree", { eventId: e, slug: "open-mic-abc123" }), { to: "book", event: "open-mic-abc123" }); // the slug
  assert.equal(opensFor("waitlistSeatsFree", { eventId: e }), null);
  assert.deepEqual(opensFor("teamInvite", { hostId: "h" }), { to: "host", host: "h" });
  assert.deepEqual(opensFor("signInMethodChanged", {}), { to: "security" });
  assert.equal(opensFor("hostAnnouncement", {}), null);
  assert.equal(opensFor("hostAnnouncement", { eventId: 7 }), null);
  assert.deepEqual(opensFor("slotReleased", { hostId: "h", claimId: "c" }), { to: "slotTicket", slot: "c", host: "h" });
  assert.deepEqual(opensFor("slotConfirmed", { hostId: "h", claimId: "c" }), { to: "slotTicket", slot: "c", host: "h" });
  assert.equal(opensFor("slotConfirmed", { hostId: "h" }), null);
  assert.equal(opensFor("orbitNews", { eventId: e }), null);
  assert.equal(opensFor("teamRemoved", { hostId: "h" }), null); // a host-app inbox: nothing of the people app's
  // Every target names one the app knows. Another app's inbox only gets the account targets (security, help, refunds,
  // request), never a people-app screen (an email-only kind has no inbox at all).
  const account = ["security", "help", "refunds", "request"];
  // Event Partner's host kinds name its screens (opensIn fills them).
  const known = [...account, "ticket", "refund", "event", "book", "room", "slot", "slotTicket", "host", "today", "money", "shows"];
  const launch = ["refund", "event", "money", "host", "shows"];
  for (const [kind, def] of Object.entries(KINDS))
    if (def.opens)
      assert.ok(
        known.includes(def.opens) &&
          (def.app === "orbit" || !def.inbox || account.includes(def.opens) || (def.app === "station" && def.opens === "today") ||
            (def.group === "host" && (def.app === "launch" || def.app === "role") && launch.includes(def.opens))),
        kind,
      );
  assert.deepEqual(opensFor("slotBooked", { hostId: "h" }), { to: "today", host: "h" }); // Play Partner opens Today, on that venue
  assert.deepEqual(opensFor("slotCancelled"), { to: "today" });
});

// Event Partner's targets (host/src/notices.ts pushHref): each host kind's shape, and nothing without its ids.
const EP: Record<string, string> = {
  refundRequested: "refund",
  eventSummary: "event", eventTakenDown: "event", seriesDateKept: "event", seriesDatesAdded: "event", loveSummary: "event", loveRemoved: "event",
  venueAccepted: "event", venueDeclined: "event", actLeft: "event", takenOff: "event", showUpdate: "shows",
  payoutPaid: "money", payoutCancelled: "money", bankChecked: "money", bankChanged: "money", disputeHold: "money", feeChange: "money",
  teamAccepted: "host", teamRoleStarted: "host", teamLeft: "host", hostStatus: "host", hostVerified: "host", hostUnverified: "host", hostVerifyDeclined: "host",
  hostSuspended: "host", hostLifted: "host", hostParentSet: "host", ownerChange: "host", hostOwnerOffered: "host", hostOwnerAsked: "host", hostOwnerClosed: "host",
};

test("Event Partner: host kinds open the refund sheet, the event, Money or Host, on their host; nothing without the ids", () => {
  const h = "h1", e = "e1";
  for (const [kind, to] of Object.entries(EP)) {
    assert.equal(KINDS[kind as NoticeKind].opens, to, kind);
    const want = to === "refund" || to === "event" ? { to, host: h, event: e } : { to, host: h };
    assert.deepEqual(opensIn("launch", kind as NoticeKind, { hostId: h, eventId: e }, "x"), want, kind);
    assert.equal(opensIn("launch", kind as NoticeKind, { eventId: e }, "x"), null, kind); // no host
    assert.equal(opensIn("launch", kind as NoticeKind, { hostId: 7, eventId: e }, "x"), null, kind);
    if (to === "refund" || to === "event") assert.equal(opensIn("launch", kind as NoticeKind, { hostId: h }, "x"), null, kind); // no event
    // Play Partner's inbox: its host for the Console, which reads it too; nothing else.
    assert.deepEqual(opensIn("station", kind as NoticeKind, { hostId: h, eventId: e }, "x"), to === "host" ? { to, host: h } : null, kind);
    assert.equal(opensIn("station", kind as NoticeKind, {}, "x"), null, kind);
  }
  // The rest of the host kinds still open nothing anywhere; no other kind's target changes.
  for (const kind of ["teamRemoved", "venueAsked", "judgeReady", "judgeDue"] as const) assert.equal(KINDS[kind].opens, null, kind);
  assert.deepEqual(opensIn("station", "slotBooked", { hostId: h }, opensFor("slotBooked", { hostId: h })), { to: "today", host: h });
  assert.deepEqual(opensIn("orbit", "teamInvite", { hostId: h }, opensFor("teamInvite", { hostId: h })), { to: "host", host: h }); // people app
  assert.deepEqual(opensIn("orbit", "refundSent", { eventId: e }, opensFor("refundSent", { eventId: e })), { to: "refund", event: e });
  assert.deepEqual(opensIn("launch", "eventRequestAnswered", {}, opensFor("eventRequestAnswered", {})), { to: "request" });
  assert.equal(opensIn("hq", "staffRiskyAction", { hostId: h }, null), null);
});

// ---- Push (PR 4): the worker with a fake sender, the email fallback and the provider check.

type Pushed = { d: Device; m: PushMessage };
// A fake sender for both platforms; `answer` throws to fail a send, else the provider id.
const fakePush = (answer?: (d: Device, i: number) => string) => {
  const got: Pushed[] = [];
  const one = async (d: Device, m: PushMessage) => {
    got.push({ d, m });
    return answer ? answer(d, got.length) : `pid-${got.length}`;
  };
  return { push: { ios: one, android: one } as Push, got };
};
const addDevice = async (access: string, platform: "ios" | "android" = "ios") =>
  assert.equal((await t.call("PUT", "/me/push-device", { app: "orbit", platform, env: "sandbox", token: `tok-${++n}` }, access)).status, 204);
const pushRows = async (userId: string, kind: string) =>
  (await t.db.select().from(deliveries).where(and(eq(deliveries.userId, userId), eq(deliveries.kind, kind), eq(deliveries.channel, "push")))).sort((x, y) => x.target.localeCompare(y.target));
const changed: Notice["data"] = { method: "passkey", change: "added" };

test("push: a live device gets title, body and {id, opens}, and the row keeps the provider's id", async () => {
  const a = await join();
  await addDevice(a.access);
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  const [r0] = await pushRows(a.me.id, "signInMethodChanged");
  assert.equal(r0!.status, "queued");
  const { push, got } = fakePush();
  await t.deliver(push);
  const item = (await inbox(a.me.id)).find((i) => i.kind === "signInMethodChanged")!;
  const words = inboxFor("signInMethodChanged", changed);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0]!.m, { title: "Orbit", body: words.text, data: { id: item.id, opens: { to: "security" } }, badge: 1, collapseId: r0!.id });
  assert.deepEqual([got[0]!.d.platform, got[0]!.d.app, got[0]!.d.env], ["ios", "orbit", "sandbox"]);
  const after = await row(r0!.id);
  assert.deepEqual([after.status, after.providerId], ["sent", "pid-1"]);
  assert.ok(after.sentAt);
});

test("Event Partner: the inbox row and the push carry the same target; Play Partner gets nothing", async () => {
  // An Admin, a Desk and a Crew, each with a live device on their app; quiet hours off so the Normal kinds push now.
  const person = async (app: "launch" | "station") => {
    const a = await join();
    assert.equal((await t.call("PUT", "/me/notification-settings", { quiet: false }, a.access)).status, 200);
    const [s] = await t.db.select().from(sessions).where(eq(sessions.userId, a.me.id));
    await t.db.insert(pushDevices).values({ userId: a.me.id, sessionId: s!.id, app, platform: "ios", env: "sandbox", token: `${app}-${++n}`, seenAt: new Date(t.now()) });
    return a;
  };
  const a = await person("launch"), b = await person("station"), c = await person("launch");
  const hostOf = async (kind: "venue" | "comedy-group") =>
    (await t.db.insert(hosts).values({ name: "H", slug: `h-${randomBytes(6).toString("hex")}`, kind, city: "Hyderabad", ownerId: a.me.id, createdBy: a.me.id }).returning({ id: hosts.id }))[0]!.id;
  const hostId = await hostOf("comedy-group"), venueId = await hostOf("venue");
  const [ev] = await t.db
    .insert(events)
    .values({ hostId, slug: `e-${randomBytes(6).toString("hex")}`, title: "Open Mic", status: "published", startsAt: new Date(t.now() + DAY), endsAt: new Date(t.now() + DAY + 3_600_000), createdBy: a.me.id })
    .returning();
  const eventId = ev!.id;
  const to = (u: A) => ({ userId: u.me.id });
  await t.notify({ to: to(a), kind: "refundRequested", data: { hostId, eventId, title: "Open Mic", amountPaise: 500, until: null } });
  await t.notify({ to: to(a), kind: "payoutPaid", data: { hostId, amountPaise: 100, utr: "U1" } });
  await t.notify({ to: to(a), kind: "teamLeft", data: { hostId, hostName: "H", name: "Asha" } });
  // No hostId from the caller: the event's host.
  await t.notify({ to: to(a), kind: "venueAccepted", data: { eventId, venueName: "Arena", title: "Open Mic", start: "s", end: "e" } });
  // An event kind without its event: nothing, never half a target.
  await t.notify({ to: to(a), kind: "eventSummary", data: { hostId } });
  // A Venue's money lands in Play Partner and opens nothing, as before; Today is unchanged. A Crew role lands in Event
  // Partner naming its host, which the app opens only for that host's Admins (else its Inbox: host/src/notices.ts).
  await t.notify({ to: to(b), kind: "payoutPaid", data: { hostId: venueId, amountPaise: 100, utr: "U2" } });
  await t.notify({ to: to(b), kind: "slotBooked", data: { hostId: venueId, hostName: "H", station: "Court", start: "s", count: 1 } });
  await t.notify({ to: to(c), kind: "teamRoleStarted", data: { hostId, hostName: "H", eventId, role: "crew" } });
  const { push, got } = fakePush();
  await t.deliver(push);
  const want: [A, NoticeKind, string, unknown][] = [
    [a, "refundRequested", "launch", { to: "refund", host: hostId, event: eventId }],
    [a, "payoutPaid", "launch", { to: "money", host: hostId }],
    [a, "teamLeft", "launch", { to: "host", host: hostId }],
    [a, "venueAccepted", "launch", { to: "event", host: hostId, event: eventId }],
    [a, "eventSummary", "launch", null],
    [b, "payoutPaid", "station", null],
    [b, "slotBooked", "station", { to: "today", host: venueId }],
    [c, "teamRoleStarted", "launch", { to: "host", host: hostId }],
  ];
  for (const [u, kind, app, opens] of want) {
    const item = (await inbox(u.me.id)).find((i) => i.kind === kind)!;
    assert.deepEqual([item.app, item.opens], [app, opens], `${kind} row`);
    const sent = got.filter((g) => g.m.data.id === item.id);
    assert.equal(sent.length, 1, `${kind} push`);
    assert.deepEqual([sent[0]!.d.app, sent[0]!.m.data.opens], [app, opens], `${kind} push`);
  }
});

test("push: a signed-out session is dropped as noDevice and nothing is sent", async () => {
  const a = await join();
  await addDevice(a.access);
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  assert.equal((await t.call("POST", "/auth/signout", undefined, a.access)).status, 204);
  const { push, got } = fakePush();
  await t.deliver(push);
  assert.equal(got.length, 0);
  const [r] = await pushRows(a.me.id, "signInMethodChanged");
  assert.deepEqual([r!.status, r!.reason], ["dropped", "noDevice"]);
});

test("push: a dead token fails as gone and its device goes; the next notice finds no device", async () => {
  const a = await join();
  await addDevice(a.access);
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  const [r] = await pushRows(a.me.id, "signInMethodChanged");
  const { push } = fakePush(() => {
    throw new NotSent("push", "gone", "APNs 410");
  });
  await t.deliver(push);
  assert.deepEqual([(await row(r!.id)).status, (await row(r!.id)).reason], ["failed", "gone"]);
  assert.equal((await t.db.select().from(pushDevices).where(eq(pushDevices.userId, a.me.id))).length, 0);
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  const next = (await pushRows(a.me.id, "signInMethodChanged")).find((d) => d.id !== r!.id);
  assert.deepEqual([next!.status, next!.reason], ["skipped", "noDevice"]);
});

test("push: with no sender at all, pushes are skipped as not set up and emails still go", async () => {
  const a = await join(true);
  await addDevice(a.access);
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  await t.deliver();
  const [r] = await pushRows(a.me.id, "signInMethodChanged");
  assert.deepEqual([r!.status, r!.reason], ["skipped", "notSetUp"]);
  assert.deepEqual(mailed.map((m) => m.to), [a.email]);
  // A sender for the other platform only: the same.
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  await t.deliver({ android: fakePush().push.android });
  const l = (await pushRows(a.me.id, "signInMethodChanged")).find((d) => d.id !== r!.id);
  assert.deepEqual([l!.status, l!.reason], ["skipped", "notSetUp"]);
});

test("push: throttled is queued again after 1 minute", async () => {
  const a = await join();
  await addDevice(a.access, "android");
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  const [r] = await pushRows(a.me.id, "signInMethodChanged");
  const { push, got } = fakePush(() => {
    throw new NotSent("push", "throttled", "FCM 429");
  });
  await t.deliver(push);
  const after = await row(r!.id);
  assert.deepEqual([after.status, after.reason, after.runAt.getTime()], ["queued", "throttled", t.now() + MIN]);
  assert.equal(got[0]!.m.badge, undefined); // no badge on Android
});

test("fallback: no device emails at once; with two devices, only once the second push fails", async () => {
  const kind = "eventTomorrow"; // Normal, push + inbox + email fallback
  const data = { eventId: crypto.randomUUID(), title: "Run club" };
  const a = await join(true);
  await t.notify({ to: { userId: a.me.id }, kind, data });
  const emails = async (userId: string) => (await rows(kind)).filter((d) => d.userId === userId && d.channel === "email");
  assert.equal((await pushRows(a.me.id, kind))[0]!.reason, "noDevice");
  const [mail] = await emails(a.me.id);
  assert.deepEqual([mail!.status, mail!.reason], ["queued", null]);

  const b = await join(true);
  await addDevice(b.access);
  t.tick(30_000);
  const v = await verify(b.p, { device: { ...device, id: "second" } }); // a second sign-in, a second device
  const again = await t.call("POST", "/auth/confirm", { ticket: v.body.ticket, me: true, device: { ...device, id: "second" } });
  assert.equal(again.body.step, "signedIn");
  await addDevice(again.body.access, "android");
  await t.notify({ to: { userId: b.me.id }, kind, data });
  assert.equal((await pushRows(b.me.id, kind)).length, 2);
  assert.equal((await emails(b.me.id)).length, 0);
  // The iPhone is refused; the Android is throttled, so still on its way: no email yet.
  const first = fakePush((d) => {
    throw new NotSent("push", d.platform === "ios" ? "refused" : "throttled", "x");
  });
  await t.deliver(first.push);
  assert.deepEqual((await pushRows(b.me.id, kind)).map((d) => d.status).sort(), ["failed", "queued"]);
  assert.equal((await emails(b.me.id)).length, 0);
  t.tick(MIN);
  await t.deliver(fakePush(() => { throw new NotSent("push", "refused", "x"); }).push);
  assert.deepEqual((await pushRows(b.me.id, kind)).map((d) => d.status), ["failed", "failed"]);
  const [late] = await emails(b.me.id);
  assert.deepEqual([late!.status, late!.reason, late!.inboxItemId !== null], ["queued", null, true]);
  assert.equal((await emails(b.me.id)).length, 1);
});


// A second sign-in for the same account, with its own device; returns its access token.
const secondDevice = async (a: A, platform: "ios" | "android" = "android") => {
  const id = `second-${++n}`;
  const v = await verify(a.p, { device: { ...device, id } });
  const c = await t.call("POST", "/auth/confirm", { ticket: v.body.ticket, me: true, device: { ...device, id } });
  assert.equal(c.body.step, "signedIn");
  await addDevice(c.body.access, platform);
  return c.body.access as string;
};
const devicesOf = (userId: string) => t.db.select().from(pushDevices).where(eq(pushDevices.userId, userId));

test("push: gone on one device deletes only that one; a token rolled mid-send stays", async () => {
  const a = await join();
  await addDevice(a.access);
  await secondDevice(a, "android");
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  const { push, got } = fakePush((d) => {
    if (d.platform === "ios") throw new NotSent("push", "gone", "APNs 410");
    return "fcm-1";
  });
  await t.deliver(push);
  assert.equal(got.length, 2);
  assert.deepEqual((await pushRows(a.me.id, "signInMethodChanged")).map((d) => d.reason ?? d.status).sort(), ["gone", "sent"]);
  assert.deepEqual((await devicesOf(a.me.id)).map((d) => d.platform), ["android"]);

  // The phone sends a new token while the old one's push is out; the old one comes back gone: the new one stays.
  const b = await join();
  await addDevice(b.access);
  await t.notify({ to: { userId: b.me.id }, kind: "signInMethodChanged", data: changed });
  const rolled = {
    ios: async () => {
      await t.call("PUT", "/me/push-device", { app: "orbit", platform: "ios", env: "sandbox", token: "f00dfeed" }, b.access);
      throw new NotSent("push", "gone", "APNs 410");
    },
  } as Push;
  await t.deliver(rolled);
  assert.deepEqual((await devicesOf(b.me.id)).map((d) => d.token), ["f00dfeed"]);
});

test("push: a session past its expiry is dropped as noDevice; sent clears an earlier retry's reason", async () => {
  const a = await join();
  await addDevice(a.access);
  await t.notify({ to: { userId: a.me.id }, kind: "signInMethodChanged", data: changed });
  const [d] = await devicesOf(a.me.id);
  await t.db.update(sessions).set({ expiresAt: new Date(t.now() - 1000) }).where(eq(sessions.id, d!.sessionId));
  const { push, got } = fakePush();
  await t.deliver(push);
  assert.equal(got.length, 0);
  const [r] = await pushRows(a.me.id, "signInMethodChanged");
  assert.deepEqual([r!.status, r!.reason], ["dropped", "noDevice"]);

  const b = await join();
  await addDevice(b.access);
  await t.notify({ to: { userId: b.me.id }, kind: "signInMethodChanged", data: changed });
  await t.deliver(fakePush(() => { throw new NotSent("push", "throttled", "x"); }).push);
  t.tick(MIN);
  await t.deliver(fakePush().push);
  const [s] = await pushRows(b.me.id, "signInMethodChanged");
  assert.deepEqual([s!.status, s!.reason, s!.tries], ["sent", null, 2]);
});

test("fallback: one push sent and one failed writes no email; a suspended account gets none", async () => {
  const kind = "eventTomorrow";
  const data = { eventId: crypto.randomUUID(), title: "Run club" };
  const emails = async (userId: string) => (await rows(kind)).filter((d) => d.userId === userId && d.channel === "email");
  const a = await join(true);
  await addDevice(a.access);
  await secondDevice(a, "android");
  await t.notify({ to: { userId: a.me.id }, kind, data });
  await t.deliver(fakePush((d) => {
    if (d.platform === "ios") throw new NotSent("push", "refused", "x");
    return "fcm";
  }).push);
  assert.deepEqual((await pushRows(a.me.id, kind)).map((d) => d.status).sort(), ["failed", "sent"]);
  assert.equal((await emails(a.me.id)).length, 0);

  // Suspended after the notice was written: its push fails, and the fallback email isn't written.
  const b = await join(true);
  await addDevice(b.access);
  await t.notify({ to: { userId: b.me.id }, kind, data });
  await t.db.update(users).set({ suspendedAt: new Date(t.now()) }).where(eq(users.id, b.me.id));
  await t.deliver(fakePush(() => { throw new NotSent("push", "refused", "x"); }).push);
  assert.equal((await pushRows(b.me.id, kind))[0]!.status, "failed");
  assert.equal((await emails(b.me.id)).length, 0);
});

test("providers: over 20% failing of at least 20 alerts Platform holders once an hour", async () => {
  const owner = await join(true);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, owner.me.id));
  type Spec = [count: number, status: "sent" | "failed" | "queued" | "sending" | "delivered", reason: string | null, ageMin?: number];
  const fill = (channel: "email" | "push", specs: Spec[]) =>
    t.db.insert(deliveries).values(
      specs.flatMap(([count, status, reason, ageMin = 1]) =>
        Array.from({ length: count }, () => ({
          kind: "accountLifted", channel, target: `p${++n}`, dedupeKey: `pv-${n}`, payload: {}, status, reason,
          runAt: new Date(t.now()), createdAt: new Date(t.now() - ageMin * MIN),
        })),
      ),
    );
  const alerts = () => t.notices.filter((x) => x.kind === "providerFailing");
  const check = () => checkProviders({ db: t.db, notify: t.notify, now: t.now });
  // Each case starts clean; the alert's own email rows are dropped with the rest.
  const run = async (channel: "email" | "push", specs: Spec[]) => {
    await t.db.delete(deliveries);
    const before = alerts().length;
    await fill(channel, specs);
    await check();
    return alerts().slice(before);
  };

  // 6 of 25 failed (24%): one alert per Platform holder, its payload the counts; the same hour again writes nothing.
  const [first, ...more] = await run("email", [[19, "sent", null], [6, "failed", "unknown"]]);
  assert.equal(more.length, 0);
  assert.deepEqual(first!.data, { channel: "email", failed: 6, total: 25 });
  const emailed = async () => (await rows("providerFailing")).filter((d) => d.channel === "email"); // and a push row (HQ PR 17)
  const sent = await emailed();
  assert.deepEqual([sent.length, sent[0]!.userId, sent[0]!.status, sent[0]!.target], [1, owner.me.id, "queued", owner.email]);
  await check();
  assert.equal((await emailed()).length, 1);

  // Push too, and rows waiting on a retry after unknown or throttled count as failing.
  const [push] = await run("push", [[17, "sent", null], [2, "delivered", null], [3, "queued", "throttled"], [2, "sending", "unknown"]]);
  assert.deepEqual(push!.data, { channel: "push", failed: 5, total: 24 });

  // No alert: gone, refused, bounced or complained failures; rows over an hour old; under 20 rows; exactly 20%.
  assert.equal((await run("email", [[19, "sent", null], [6, "failed", "gone"]])).length, 0);
  assert.equal((await run("email", [[19, "sent", null], [6, "failed", "refused"]])).length, 0);
  assert.equal((await run("email", [[19, "sent", null], [6, "failed", "bounced"]])).length, 0); // SES said so (email-hygiene.ts)
  assert.equal((await run("email", [[19, "sent", null], [6, "failed", "complained"]])).length, 0);
  assert.equal((await run("push", [[19, "sent", null], [6, "failed", "unknown", 61]])).length, 0);
  assert.equal((await run("email", [[10, "failed", "unknown"]])).length, 0);
  assert.equal((await run("email", [[20, "sent", null], [5, "failed", "unknown"]])).length, 0);
  // Queued rows with no retry reason (first try still to come) are neither ok nor failing.
  assert.equal((await run("email", [[19, "sent", null], [5, "failed", "unknown"], [30, "queued", null]])).length, 1);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, owner.me.id));
});
