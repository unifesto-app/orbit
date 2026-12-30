import { desc, eq, inArray } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AskPayout, bankName, type EventMoney, type HostMoney, type HostPayout, type PayoutAccount, type PayoutAsked, SetPayoutAccount } from "@orbit/contract";
import type { Deps } from "../auth/routes.ts";
import { auditLog, events, hosts, payoutAccounts, payouts, users, venues } from "../db/schema.ts";
import { type Env, fail, invalid, keyed, parse, signedIn } from "../http.ts";
import { bankHeld } from "../hosts/owner.ts";
import { adminsOf, changeable, eventAs, holdersOf, onHost, teamOf, tell, tellQueue } from "../roles/access.ts";
import { LEAD_TOO } from "../roles/rules.ts";
import { agreementOf } from "../sign/routes.ts";
import { askPayout, booksOf, earningsOf, holdOf, lastHold, venueMoneyOf, WAIT } from "./galaxy.ts";

// A host's own money (Money flow: Your earnings, Bank account and payouts; X4), for its Admins in Event Partner and Play
// Partner: the numbers worked out on the server (earningsOf, venueMoneyOf), asking for a payout, and where Orbit
// pays. Anyone else gets the same 404 as PATCH /hosts/:id. A bank account goes back masked (the bank's name and the
// last 4): the number and the UPI ID are for Galaxy's Money holders alone, and never logged. An Event lead reads their
// event's statement alone (B11): never the fee plan, the account, payouts or an ask.

const DAY = 24 * 3600_000;
const CHECK = 72 * 3600_000; // how long a check takes, as the apps say it
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

const masked = (a: typeof payoutAccounts.$inferSelect): PayoutAccount => ({
  kind: a.kind, bankName: a.bankName, last4: a.last4, holder: a.holder, state: a.state, reason: a.reason,
  until: a.state === "checking" ? new Date(a.updatedAt.getTime() + CHECK).toISOString() : null,
});
// A cancel's reason is written for the host; any other is staff's note. What the ask held back (API29) is on its last.
const hostPayout = (o: typeof payouts.$inferSelect, eventTitle: string | null): HostPayout => ({
  id: o.id, eventId: o.eventId, eventTitle, amountPaise: o.amountPaise, status: o.status, utr: o.utr, reason: o.status === "cancelled" ? o.reason : null,
  askedAt: o.createdAt.toISOString(), at: o.at.toISOString(), heldPaise: o.heldPaise, heldFor: o.heldFor,
});

export function hostMoneyRoutes({ db, store, secret, notify, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const cap = bodyLimit({ maxSize: 4 * 1024, onError: (c) => invalid(c) });
  const at = () => new Date(now());
  const adminOf = async (c: Context<Env>) => {
    const t = await teamOf(db, c.req.param("id")!, c.var.user.id);
    return t?.mine.role === "admin" ? t.host : null;
  };
  // A host's payout account waiting to be checked: holders of Payout accounts, who check it.
  const tellMoney = async (action: string, reason: string, by: string) =>
    tell(notify, await holdersOf(db, ["payout-accounts"], at()), "staffRiskyAction", { action, reason, by });

  // GET /hosts/:id/money: the fee plan, the account (masked), each event's earnings, what one ask can take on an event
  // host, a Venue's slot money (by day, and its counter's cash this week), and the last 100 payouts.
  app.get("/hosts/:id/money", auth, async (c) => {
    const host = await adminOf(c);
    if (!host) return nothing(c);
    const [a] = await db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, host.id));
    const mine = await db.select({ id: events.id, endsAt: events.endsAt }).from(events).where(eq(events.hostId, host.id));
    const ends = new Map(mine.map((e) => [e.id, e.endsAt]));
    const [venue] = await db.select({ id: venues.hostId }).from(venues).where(eq(venues.hostId, host.id));
    const rows = await db
      .select({ o: payouts, eventTitle: events.title })
      .from(payouts)
      .leftJoin(events, eq(events.id, payouts.eventId))
      .where(eq(payouts.hostId, host.id))
      .orderBy(desc(payouts.createdAt))
      .limit(100);
    const t = now();
    const earned = (await earningsOf(db, { eventIds: mine.map((e) => e.id) }, new Date(t))).map((e) => ({ ...e, endsAt: ends.get(e.eventId!) ?? null }));
    const slot = venue ? await venueMoneyOf(db, host.id, t) : null;
    // B50: what its cancels' charges hold back (booksOf, as askPayout caps an ask) comes off the Available shown where
    // the money stays: first a ready event with an ask open (or a Venue's events: its ask is its slot money), then the
    // free ready events newest first (one ask takes oldest first), then slot money. `held`: what came off money the host
    // could ask for now; `owes`: what the cover doesn't reach. API29: what an ask made now would newly hold, and for which
    // events (holdOf, against the same last standing ask askPayout reads).
    const book = [...earned, ...(slot ? [{ ...slot, eventId: null, endsAt: null }] : [])];
    const k = booksOf(book, t).get(host.id) ?? { owedPaise: 0, coverPaise: 0 };
    const newHold = holdOf(book, t, await lastHold(db, host.id));
    const free = (e: { requestedPaise: number }) => host.kind !== "venue" && e.requestedPaise === 0;
    let hold = Math.min(k.owedPaise, k.coverPaise), held = 0, ready = 0;
    const off = (paise: number, askable: boolean) => {
      const take = Math.min(hold, Math.max(0, paise));
      hold -= take;
      if (askable) held += take;
      return Math.max(0, paise) - take;
    };
    const shown = new Map<string, number>();
    const due = earned.filter((e) => e.endsAt && e.endsAt.getTime() + WAIT <= t);
    for (const e of due.sort((x, y) => Number(free(x)) - Number(free(y)) || y.endsAt!.getTime() - x.endsAt!.getTime())) {
      shown.set(e.eventId!, off(e.availablePaise, free(e)));
      if (free(e)) ready += shown.get(e.eventId!)!;
    }
    const left = slot ? off(slot.availablePaise, true) : 0;
    const out: HostMoney = {
      plan: host.feePlan,
      feeIncluded: host.feeIncluded,
      account: a ? masked(a) : null,
      events: earned.map(({ endsAt: end, ...e }) => ({
        // An eventIds scope gives events only, each with its title. Below 0 when refunds came after an ask, or by a
        // cancel's charge (owed, below): the host sees nothing to ask for on it.
        ...e, eventId: e.eventId!, eventTitle: e.eventTitle!, availablePaise: shown.get(e.eventId!) ?? Math.max(0, e.availablePaise), endsAt: end?.toISOString() ?? null, opensAt: end ? new Date(end.getTime() + WAIT).toISOString() : null,
      })),
      readyPaise: host.kind === "venue" ? null : ready,
      venue: slot ? { ...slot, availablePaise: left } : null,
      payouts: rows.map(({ o, eventTitle }) => hostPayout(o, eventTitle)),
      heldPaise: held,
      owesPaise: Math.max(0, k.owedPaise - k.coverPaise),
      newHeldPaise: newHold.heldPaise,
      heldFor: newHold.heldFor,
    };
    return c.json(out);
  });

  // GET /events/:id/money (B11): one event's statement and when its payout opens, for its host's Admins and its lead:
  // the fields of its row above that make the statement, picked one by one, so nothing of the host's rides along.
  app.get("/events/:id/money", auth, async (c) => {
    const t = await eventAs(db, c.req.param("id"), c.var.user.id, now(), LEAD_TOO);
    if (!t) return nothing(c);
    const { event: e, host } = t;
    const [m] = await earningsOf(db, { eventIds: [e.id] }, at()); // none before a sale
    const out: EventMoney = {
      eventId: e.id, eventTitle: e.title, hostId: host.id, hostName: host.name,
      salesPaise: m?.salesPaise ?? 0, commissionPaise: m?.commissionPaise ?? 0, includedPaise: m?.includedPaise ?? 0, refundedPaise: m?.refundedPaise ?? 0,
      chargePaise: m?.chargePaise ?? 0, cancelledAs: m?.cancelledAs ?? e.cancelledAs ?? null, earningsPaise: m?.earningsPaise ?? 0,
      endsAt: e.endsAt?.toISOString() ?? null, opensAt: e.endsAt ? new Date(e.endsAt.getTime() + WAIT).toISOString() : null,
      couponPaise: m?.couponPaise, tickets: m?.tickets,
    };
    return c.json(out);
  });

  // POST /hosts/:id/payouts {eventId?, amountPaise, key?}: an Admin asks; askPayout says when it can't. With no event on
  // an event host, one ask spreads over its ready events (B8); the answer lists each event's payout. Orbit pays each by
  // bank transfer and marks it paid with the UTR in Galaxy. A repeat of the key (API26, API28: a lost answer would have
  // taken the same amount again from the next event) answers the first ask as it is now with `repeat: true`, 200, with no
  // audit row or notice.
  app.post("/hosts/:id/payouts", cap, auth, async (c) => {
    const b = await parse(c, AskPayout);
    if (!b) return invalid(c);
    const host = await adminOf(c);
    if (!host) return nothing(c);
    if (!changeable(host)) return fail(c, 409, "hostClosed", "This host can't ask for payouts right now.");
    // Orbit's host agreement (PR 9): no ask till the owner has signed the version that counts. Older apps have no screen
    // for it, and show this message as it is.
    if (!(await agreementOf(db, host)).current)
      return fail(c, 409, "agreementNeeded", "Payouts wait until this host's owner signs Orbit's host agreement, from the Money tab in Event Partner or Play Partner. Don't see it there? Update the app.");
    const userId = c.var.user.id;
    const asked = await keyed(b.key, () => db.transaction(async (tx) => {
      const made = await askPayout(tx, { ...b, hostId: host.id }, { id: userId, fromHost: true }, now());
      if ("no" in made) return fail(c, ...made.no);
      if ("again" in made) return made;
      await tx.insert(auditLog).values(made.map((o) => ({ actorId: userId, action: "payouts.request", targetHost: host.id, data: { payoutId: o.id, eventId: o.eventId, amountPaise: o.amountPaise }, at: at() })));
      return made;
    }));
    if (asked instanceof Response) return asked;
    const done = "again" in asked ? asked.again : asked;
    const ids = done.flatMap((o) => (o.eventId ? [o.eventId] : []));
    const titles = new Map(ids.length ? (await db.select({ id: events.id, title: events.title }).from(events).where(inArray(events.id, ids)).catch(() => [])).map((e) => [e.id, e.title]) : []);
    const titleOf = (o: (typeof done)[number]) => (o.eventId && titles.get(o.eventId)) ?? null;
    const out: PayoutAsked = { id: done[0]!.id, payouts: done.map((o) => hostPayout(o, titleOf(o))) };
    if ("again" in asked) return c.json({ ...out, repeat: true });
    // Holders of Money hear once, with the total (HQ PR 17), the asker and anyone on the host aside: Galaxy refuses them
    // its payout actions.
    const skip = async (id: string) => {
      if (id === userId) return true;
      const [u] = await db.select().from(users).where(eq(users.id, id));
      return !u || (await onHost(db, host.id, u, now()));
    };
    const total = done.reduce((s, o) => s + o.amountPaise, 0);
    const title = done.length > 1 ? `${done.length} events` : titleOf(done[0]!);
    await tellQueue(db, notify, ["payouts"], "staffPayoutAsked", { name: host.name, title, amountPaise: total }, `payout:${done[0]!.id}`, at(), skip);
    return c.json(out, 201);
  });

  // GET /hosts/:id/payout-account: masked, or null.
  app.get("/hosts/:id/payout-account", auth, async (c) => {
    const host = await adminOf(c);
    if (!host) return nothing(c);
    const [a] = await db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, host.id));
    return c.json(a ? masked(a) : null);
  });

  // PUT /hosts/:id/payout-account {holder, account, ifsc} | {holder?, upi}: added, or replaced; either way it's checked
  // again before Orbit pays to it. Every Admin hears (a replacement they didn't make is the thing to catch), and staff
  // with Money, who check it. Not for 7 days after the host changes owner, nor while an Admin asks to be it (EVENT27).
  // ponytail: no "confirm it's you" (passkey or code) before a replacement yet; it comes with step-up in the host apps.
  app.put("/hosts/:id/payout-account", cap, auth, async (c) => {
    const b = await parse(c, SetPayoutAccount);
    if (!b) return fail(c, 400, "invalid", "Add the holder’s name, an account number of 9 to 18 digits and an 11-character IFSC, or a UPI ID.");
    const host = await adminOf(c);
    if (!host) return nothing(c);
    if (!changeable(host)) return fail(c, 409, "hostClosed", "This host can't be edited right now.");
    const held = await bankHeld(db, host, now()); // before the day's count: a refusal isn't a change
    if (held) return fail(c, ...held);
    // Each change sends every Admin an email and staff a check to do: a few a day is plenty.
    if ((await store.incr(`payacct:${host.id}`, DAY)) > 5) return fail(c, 429, "tooMany", "You've changed this account 5 times today. Try again tomorrow.");
    const [handle, name] = "upi" in b ? [b.upi.split("@")[1]!, b.upi.split("@")[0]!] : ["", ""];
    const v =
      "upi" in b
        ? { kind: "upi" as const, holder: b.holder ?? host.name, upi: b.upi, accountNumber: null, ifsc: null, bankName: `UPI · ${handle}`, last4: name.slice(name.length > 4 ? -4 : -1) }
        : { kind: "bank" as const, holder: b.holder, upi: null, accountNumber: b.account, ifsc: b.ifsc, bankName: bankName(b.ifsc), last4: b.account.slice(-4) };
    const userId = c.var.user.id;
    const a = await db.transaction(async (tx) => {
      // The host, then its account, with the person's seat and the hold read again: a removal, or an ask to be the owner, that
      // landed first stands. No key update: staff checking the account hold it, then name the host in their audit row.
      const [cur] = await tx.select().from(hosts).where(eq(hosts.id, host.id)).for("no key update");
      if ((await teamOf(tx, host.id, userId))?.mine.role !== "admin") return nothing(c);
      if (!changeable(cur!)) return fail(c, 409, "hostClosed", "This host can't be edited right now.");
      const held = await bankHeld(tx, cur!, now());
      if (held) return fail(c, ...held);
      const [had] = await tx.select({ id: payoutAccounts.hostId }).from(payoutAccounts).where(eq(payoutAccounts.hostId, host.id)).for("update");
      const fresh = { ...v, state: "checking" as const, reason: null, checkedBy: null, checkedAt: null, updatedAt: at() };
      const [a] = await tx
        .insert(payoutAccounts)
        .values({ hostId: host.id, ...fresh, createdAt: at() })
        .onConflictDoUpdate({ target: payoutAccounts.hostId, set: fresh })
        .returning();
      // The kind only: never the number, the UPI ID or its last 4.
      await tx.insert(auditLog).values({ actorId: userId, action: "payouts.account", targetHost: host.id, data: { kind: v.kind, replaced: !!had }, at: at() });
      return a!;
    });
    if (a instanceof Response) return a;
    await tell(notify, await adminsOf(db, host.id), "bankChanged", { hostId: host.id, hostName: host.name });
    await tellMoney("payouts.account", `${host.name}'s account is waiting to be checked`, userId);
    return c.json(masked(a));
  });

  return app;
}
