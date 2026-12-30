import { and, eq, isNull, sql } from "drizzle-orm";
import postgres from "postgres";
import type { AppVersions, Contact, StaffFeature } from "@orbit/contract";
import { createApp } from "./app.ts";
import type { Sender, SendPolicy } from "./auth/codes.ts";
import type { ProofConfig } from "./auth/proof.ts";
import type { ReviewConfig } from "./auth/review.ts";
import { memoryStore } from "./auth/store.ts";
import type { WaysConfig } from "./auth/ways.ts";
import { connect, migrateDb } from "./db/index.ts";
import { deliveries, inboxItems, staffRoles } from "./db/schema.ts";
import type { Mail } from "./auth/senders.ts";
import type { Push } from "./push.ts";
import type { Notice, Notify } from "./http.ts";
import { memoryFiles } from "./media.ts";
import { createNotifier, noticeRuns, runDeliveries, runNoticeJobs } from "./notifications.ts";
import type { Domains } from "./hosts/domains.ts";
import type { Razorpay } from "./payments/razorpay.ts";
import type { AskModel } from "./ask.ts";

// The database a test file empties. Files run four at a time (package.json), so each takes the first free slot: a
// lock on TEST_DATABASE_URL (or the local orbit_test, createdb orbit_test), held while any of the file's apps is open.
// Slot 2 empties orbit_s2_test, made beside it on first use, and no other file touches it while the lock is held.
// (Node's NODE_TEST_WORKER_ID can't do this: two files running at once can share one.)
let slot: Promise<{ url: string; end: () => Promise<void> }> | undefined;
let users = 0;
async function claim() {
  const base = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/orbit_test";
  if (!/_test(\?|$)/.test(base)) throw new Error("Tests empty their database, so its name must end in _test");
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  let n = 1;
  while (!(await admin`select pg_try_advisory_lock(7130, ${n}) as ok`)[0]!.ok) n++;
  const url = base.replace(/_test(\?|$)/, `_s${n}_test$1`);
  await admin.unsafe(`create database "${new URL(url).pathname.slice(1)}"`).catch((e) => { if (e.code !== "42P04") throw e; }); // 42P04: already made
  return { url, end: () => admin.end() };
}
export async function testDb() {
  users++;
  const held = (slot ??= claim());
  const { url, end } = await held;
  return { url, release: async () => { if (--users === 0 && slot === held) { slot = undefined; await end(); } } };
}

// A real Postgres for tests (testDb). Each call empties it and runs every migration, so a test file starts clean.
// `send` replaces the sender that records codes, and `codes` sets the opening gate and daily cap (default: open).
// `ways` sets passkeys, Google and Apple (auth/ways.ts), with `fetch` answering for Google and Apple. `media: false`
// leaves uploads out, as on a server with no bucket. `proof` checks that requests come from Orbit (default: unchecked).
// Every notice goes through the real pipeline (notifications.ts) and is also kept in `notices`; nothing is sent until a
// test calls `deliver()`, which runs one worker pass with `mail` (default: kept in `mails`) and an optional fake `push`.
// `razorpay`: paying on, with a fake fetch (payments.test.ts); without it the pay routes answer paymentsOff.
// `ask`: a fake model for Ask Orbit (ask.test.ts); without it POST /ask answers askOff.
const roles = {} as Record<StaffFeature, string>;
export async function testApp(opts: { send?: Sender; codes?: SendPolicy; ways?: WaysConfig; media?: false; proof?: ProofConfig; mail?: Mail; razorpay?: Razorpay; ask?: AskModel; domains?: Domains; review?: ReviewConfig; appVersions?: AppVersions; festNames?: boolean; picks?: boolean; refundCutoff?: boolean; questions?: boolean; coupons?: boolean; photos?: boolean } = {}) {
  const { url, release } = await testDb();
  const conn = connect(url);
  const db = conn.db;
  const close = async () => { await conn.close(); await release(); };
  await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await migrateDb(db);

  let clock = Date.now();
  const secret = "test-secret-that-is-at-least-32-characters";
  const sent: { to: Contact; code: string }[] = [];
  const mails: { to: string; subject: string; html: string; text: string; replyTo?: string }[] = []; // what deliver() and careers emailed
  const notices: Notice[] = [];
  const store = memoryStore(() => clock);
  const media = { files: memoryFiles(), url: "https://api.test/media" };
  const mail: Mail = opts.mail ?? (async (to, m) => void mails.push({ to, ...m }));
  const real = createNotifier({ db, now: () => clock });
  const notify: Notify = async (n, tx) => {
    notices.push(n);
    await real(n, tx);
  };
  const app = createApp({
    db,
    store,
    secret,
    now: () => clock,
    send: opts.send ?? (async (to, code) => void sent.push({ to, code })),
    mail,
    codes: opts.codes,
    review: opts.review,
    appVersions: opts.appVersions,
    ways: opts.ways,
    proof: opts.proof,
    notify,
    media: opts.media === false ? undefined : media,
    razorpay: opts.razorpay,
    ask: opts.ask,
    domains: opts.domains,
    festNames: opts.festNames,
    picks: opts.picks,
    refundCutoff: opts.refundCutoff,
    questions: opts.questions,
    coupons: opts.coupons,
    photos: opts.photos,
  });

  const call = async (method: string, path: string, body?: unknown, access?: string, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", ...(access ? { authorization: `Bearer ${access}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: res.status === 204 ? null : ((await res.json()) as any) };
  };
  // The code last sent to a phone or email.
  const lastCode = (to: string) => sent.filter((s) => (s.to.kind === "phone" ? s.to.e164 : s.to.email) === to).at(-1)?.code;

  // Notice jobs first (the server runs them in a loop of their own): the runs routes started, then any due.
  const deliver = async (push?: Push) => {
    await noticeRuns();
    await runNoticeJobs({ db, notify, now: () => clock });
    return runDeliveries({ db, mail, push, now: () => clock, unsubscribe: { secret, url: "https://api.test" } });
  };

  // The six starter roles the migrations make, one per old feature and holding its pages (FEATURE_PAGES), by that
  // feature: tests give staff access with `roleId: t.roles.people`. One object for every app, as a second testApp in a
  // file empties the database and makes them anew.
  const starters: Record<string, StaffFeature> = { People: "people", "Hosts and events": "hosts", Queues: "queues", Money: "money", Platform: "platform", Staff: "staff" };
  for (const r of await db.select().from(staffRoles).where(isNull(staffRoles.createdBy))) roles[starters[r.name]!] = r.id;

  // A staff queue notice (HQ PR 17) as one person got it: HQ inbox rows, queued emails, and every deliveries row.
  const got = async (userId: string, kind: string) => {
    const inbox = await db.select().from(inboxItems).where(and(eq(inboxItems.userId, userId), eq(inboxItems.kind, kind), eq(inboxItems.app, "hq")));
    const rows = await db.select().from(deliveries).where(and(eq(deliveries.userId, userId), eq(deliveries.kind, kind)));
    return { inbox: inbox.length, email: rows.filter((r) => r.channel === "email" && r.status === "queued").length, rows: rows.length, text: inbox.map((i) => i.text) };
  };
  // Every staff inbox write fails until the returned function is called: a notice that can't be written.
  const breakStaffInbox = async () => {
    await db.execute(sql`create or replace function test_no_staff() returns trigger language plpgsql as $$ begin
      if new.kind like 'staff%' then raise exception 'no staff notices'; end if; return new; end $$`);
    await db.execute(sql`drop trigger if exists test_no_staff on inbox_items`);
    await db.execute(sql`create trigger test_no_staff before insert on inbox_items for each row execute function test_no_staff()`);
    return () => db.execute(sql`drop trigger test_no_staff on inbox_items`);
  };

  return { db, url, app, store, call, got, breakStaffInbox, sent, mails, notices, notify, deliver, lastCode, media, secret, roles, close, tick: (ms: number) => void (clock += ms), now: () => clock };
}
