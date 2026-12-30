import { and, count, desc, eq, gte, notInArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { DISPUTE_STATES, type DisputeDetail, type DisputeList, type DisputeRow, type DisputeState } from "@orbit/contract";
import type { Deps } from "../auth/routes.ts";
import type { Db } from "../db/index.ts";
import { auditLog, disputes, events, hosts, payments, users } from "../db/schema.ts";
import { fail, listPage, type Notify, signedIn, type Tx } from "../http.ts";
import { scrub } from "../instrument.ts";
import { requirePage, type StaffEnv, tellQueue } from "../roles/access.ts";
import type { Razorpay, RzDispute } from "./razorpay.ts";

// Payments a buyer's bank is questioning (HQ23; plan NB37). Razorpay is the source of truth and is read one way, by
// syncDispute. A webhook only makes sure the row is there: they repeat, come out of order, and must be answered in 5
// seconds, so its status is never taken and Razorpay is never called from it. No money moves here yet (D1): the hold (D2)
// and a loss (D3) go in under lockSale's locks.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// Razorpay's statuses that end a dispute. Any other, one we don't know too, is open.
const ENDED = ["won", "lost", "closed"];
const OPEN = notInArray(disputes.status, ENDED);
// Where each stands (DISPUTE_STATES): the list, its filter and the Dashboard's count all read this one. From the status
// alone: when Razorpay says open it wants an answer, even after evidence went.
const STATE = sql<DisputeState>`case when ${disputes.status} in ('won', 'lost', 'closed') then ${disputes.status}
  when ${disputes.status} = 'under_review' then 'sent' else 'toAnswer' end`;

// The sale a dispute is on, held for the rest of the transaction, or null when it isn't one of ours. Lock order: the event
// (slot money: its host), the payment, then the caller's dispute row. The first is the lock askPayout and settlePayout
// take, so a payout sees what's written here or finishes first. A payment has its Razorpay id only once settled, and
// nothing holding a settled payment waits for its event or host, so this can't deadlock with settle.
// ponytail: three at once can (this, a refund or paid-twice telling its buyer, and that buyer acting on the event): 40P01, and
// each is tried again, as answer() in refund-requests.ts has it.
// A payment made twice on one order isn't the sale (its money goes back on its own), so a dispute on it is null too.
async function lockSale(tx: Tx, razorpayPaymentId: string) {
  const [p] = await tx.select({ id: payments.id, eventId: payments.eventId, hostId: payments.hostId }).from(payments).where(eq(payments.razorpayPaymentId, razorpayPaymentId));
  if (!p) return null;
  if (p.eventId) await tx.select({ id: events.id }).from(events).where(eq(events.id, p.eventId)).for("update");
  else await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, p.hostId)).for("no key update");
  await tx.select({ id: payments.id }).from(payments).where(eq(payments.id, p.id)).for("update");
  return p.id;
}

const when = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null);
// What the bank asked, which is the same in every copy of a dispute; never how it stands.
const askOf = (d: RzDispute) => ({
  razorpayPaymentId: d.payment_id, phase: d.phase ?? null, reasonCode: d.reason_code ?? null, reasonText: d.reason_description ?? null,
  amountPaise: d.amount, respondBy: when(d.respond_by),
});

/** Writes a dispute we don't have yet, as open; one we have is left as it is. False for something that isn't a dispute. */
export async function noteDispute(db: Db, d: RzDispute | undefined, now: number) {
  if (!d?.id || !d.payment_id || !Number.isInteger(d.amount)) return false;
  const [had] = await db.select({ id: disputes.id }).from(disputes).where(eq(disputes.id, d.id));
  if (!had)
    await db.transaction(async (tx) => {
      const paymentId = await lockSale(tx, d.payment_id);
      await tx.insert(disputes).values({ id: d.id, paymentId, ...askOf(d), notedAt: new Date(now), createdAt: when(d.created_at) ?? new Date(now) }).onConflictDoNothing();
    });
  return true;
}

/** Reads one dispute from Razorpay and applies it, forward only: an ended one never changes again, and a read older than
 * the last one applied is dropped. An open one may go back from sent to toAnswer, when the bank wants more evidence.
 * `now`: a time from before the read. Throws when Razorpay can't be read. */
export async function syncDispute(db: Db, rz: Razorpay, id: string, now: number) {
  const d = await rz.dispute(id);
  await noteDispute(db, d, now);
  const at = new Date(now);
  await db.transaction(async (tx) => {
    const paymentId = await lockSale(tx, d.payment_id); // again each time: it may have settled since
    const [r] = await tx.select().from(disputes).where(eq(disputes.id, id)).for("update");
    if (!r || ENDED.includes(r.status) || (r.syncedAt && r.syncedAt > at)) return;
    await tx
      .update(disputes)
      .set({
        ...askOf(d), paymentId, status: d.status, deductedPaise: d.amount_deducted ?? 0, fee: d.fee ?? null,
        parentId: d.lifecycle?.map((x) => x.change?.new?.parent_id).findLast((x) => !!x) ?? null,
        submittedAt: when(d.evidence?.submitted_at) ?? r.submittedAt, closedAt: ENDED.includes(d.status) ? (when(d.resolved_at) ?? at) : null, syncedAt: at,
      })
      .where(eq(disputes.id, id));
  });
}

const joined = (db: Db) =>
  db
    .select({ d: disputes, state: STATE, userName: users.name, hostId: payments.hostId, hostName: hosts.name, eventId: payments.eventId, eventTitle: events.title })
    .from(disputes)
    .leftJoin(payments, eq(payments.id, disputes.paymentId))
    .leftJoin(users, eq(users.id, payments.userId))
    .leftJoin(hosts, eq(hosts.id, payments.hostId))
    .leftJoin(events, eq(events.id, payments.eventId));
type Joined = Awaited<ReturnType<typeof joined>>[number];

// Tells the holders of Disputes where this one stands: to answer (with its deadline), due within a day, won or lost. Said
// from the row on every pass, and once each by its key, so a pass that died before telling is made up by the next. The
// deadline and when evidence last went are in the key, so when the bank wants more it's told again.
async function tellDispute(db: Db, notify: Notify, { d, state, hostName, eventTitle }: Joined, now: number) {
  const by = d.respondBy?.getTime();
  const step = state === "won" || state === "lost" ? state : state !== "toAnswer" || (by && by <= now) ? null : by && by - now <= DAY ? "dueSoon" : "opened";
  if (!step) return;
  const data = { step, title: eventTitle ?? hostName, amountPaise: d.amountPaise, respondBy: d.respondBy?.toISOString() ?? null };
  await tellQueue(db, notify, ["disputes"], "staffDispute", data, `dispute:${d.id}:${step}${state === "toAnswer" ? `:${by ?? ""}:${d.submittedAt?.getTime() ?? ""}` : ""}`, new Date(now));
}

/** pollPayments' part, every 15 minutes: once an hour the last 7 days are listed, for one whose webhook was lost; every
 * open one is read again; then staff are told. It never throws, and one that can't be read is still told from its row. */
export async function pollDisputes({ db, rz, notify, now }: { db: Db; rz: Razorpay; notify: Notify; now: number }) {
  const log = (what: string) => (e: Error) => console.error("[disputes]", what, scrub(e.message));
  // ponytail: "hourly" is the pass in the hour's first 15 minutes, so a late pass can miss one hour; 7 days are listed each time.
  if (now % HOUR < 15 * MIN)
    try {
      for (let skip = 0; skip < 10_000; skip += 100) {
        const some = await rz.disputes(now - 7 * DAY, now, skip);
        for (const d of some) await noteDispute(db, d, now).catch(log(d.id));
        if (some.length < 100) break;
      }
    } catch (e) {
      log("list")(e as Error);
    }
  try {
    for (const { id } of await db.select({ id: disputes.id }).from(disputes).where(OPEN)) await syncDispute(db, rz, id, now).catch(log(id));
    // The open ones, and those read as ended in the last day, but not one that ended over a day before we first heard of it.
    const news = and(gte(disputes.syncedAt, new Date(now - DAY)), sql`${disputes.closedAt} >= ${disputes.notedAt} - interval '1 day'`);
    for (const r of await joined(db).where(or(OPEN, news))) await tellDispute(db, notify, r, now);
  } catch (e) {
    log("pass")(e as Error);
  }
}

/** Disputes to answer: the Dashboard's waiting count, as the list's toAnswer. */
export const disputesToAnswer = async (db: Db) => (await db.select({ n: count() }).from(disputes).where(eq(STATE, "toAnswer")))[0]!.n;

const iso = (t: Date | null) => t?.toISOString() ?? null;
const rowOf = ({ d, state, ...names }: Joined): DisputeRow => ({
  id: d.id, state, status: d.status, phase: d.phase, reasonCode: d.reasonCode, reasonText: d.reasonText, amountPaise: d.amountPaise, deductedPaise: d.deductedPaise,
  respondBy: iso(d.respondBy), submittedAt: iso(d.submittedAt), closedAt: iso(d.closedAt), createdAt: d.createdAt.toISOString(),
  razorpayPaymentId: d.razorpayPaymentId, paymentId: d.paymentId, ...names,
});

export function disputesRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const staff = [signedIn(db, secret, now), requirePage(db, now, "disputes")] as const;

  // GET /galaxy/money/disputes?state=&page=: the ones to answer first, soonest deadline first, then the newest. On a
  // payment that isn't ours too: Razorpay takes that money from Orbit all the same.
  app.get("/galaxy/money/disputes", ...staff, async (c) => {
    const { page, limit, offset } = listPage(c);
    const state = DISPUTE_STATES.find((s) => s === c.req.query("state"));
    const where = state && eq(STATE, state);
    const first = sql`case when ${STATE} = 'toAnswer' then coalesce(${disputes.respondBy}, 'infinity') end asc nulls last`;
    const rows = await joined(db).where(where).orderBy(first, desc(disputes.createdAt), disputes.id).limit(limit).offset(offset);
    const [{ n }] = (await db.select({ n: count() }).from(disputes).where(where)) as [{ n: number }];
    return c.json({ disputes: rows.map(rowOf), total: n, page, pageSize: limit } satisfies DisputeList);
  });

  // GET /galaxy/money/disputes/:id: one, by Razorpay's id. Logged.
  app.get("/galaxy/money/disputes/:id", ...staff, async (c) => {
    const [r] = await joined(db).where(eq(disputes.id, c.req.param("id")));
    if (!r) return fail(c, 404, "notFound", "There's nothing here.");
    await db.insert(auditLog).values({ actorId: c.var.actor.id, action: "money.dispute.view", targetHost: r.hostId, data: { disputeId: r.d.id }, at: new Date(now()) });
    return c.json({ ...rowOf(r), parentId: r.d.parentId, fee: r.d.fee, syncedAt: iso(r.d.syncedAt) } satisfies DisputeDetail);
  });

  return app;
}
