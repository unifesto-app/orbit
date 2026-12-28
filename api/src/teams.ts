import { randomInt } from "node:crypto";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { CODE_ALPHABET, EditTeam, type EventDetails, type TeamSize, type Ticket } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, events, users } from "./db/schema.ts";
import { ticketsOf } from "./bookings.ts";
import { fail, invalid, isUuid, type Env, parse, signedIn, type Tx } from "./http.ts";
import { eventTeamOf } from "./roles/access.ts";
import { mine } from "./saves.ts";
import { firstName } from "./seats.ts";
import { notAllowed, objectionable } from "./words.ts";

// Hackathon teams (Orbit flows: Running hackathons, Registering and teams; APP23). A team is its lead's booking of a team
// ticket (ticket_types.team): `teamName` on it, and on every seat claimed off it by its link (claims.ts). Teammates come
// in on their own QR, so the lead's admits the lead alone, and a team seat is never passed on (seats.ts claimable).
// ponytail: no tracks, no handing the lead over, and the name can change until the start rather than a first deadline;
// they come with the host's hackathon setup (EVENT31), which can key its own teams to the lead's booking.

type Row = typeof bookings.$inferSelect;

/** Whether this ticket books a team now: a team ticket, while the event is a hackathon. */
export const isTeam = (e: { category: string | null }, tier: { team: boolean }) => tier.team && e.category === "hackathons";
/** How many a team holds, from the event's details: 1 to 10 where the host gave no number. */
export const sizeOf = (d: EventDetails | null | undefined): TeamSize => ({ min: d?.teamMin ?? 1, max: d?.teamMax ?? 10 });

/** Nobody running a hackathon is on a team in it. */
export const runsIt = async (tx: Tx, eventId: string, userId: string, now: number) => !!(await eventTeamOf(tx, eventId, userId, now));
/** One team a person: their seat on one at this event, if they have it. */
export const onTeam = async (tx: Tx, eventId: string, userId: string) =>
  (await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.eventId, eventId), eq(bookings.userId, userId), eq(bookings.status, "confirmed"), sql`${bookings.teamName} is not null`)))[0];

/** Whether another team at the event has the name, whatever its capitals. Names are taken one at a time per event (an
 * advisory lock, held to the commit; whoever holds it waits on nothing but its own team's seats), so the answer holds until this one is written. */
export async function nameTaken(tx: Tx, eventId: string, name: string, but?: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`teams:${eventId}`}))`);
  const [t] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.eventId, eventId), eq(bookings.status, "confirmed"), isNull(bookings.parentId), sql`lower(${bookings.teamName}) = lower(${name})`, but ? ne(bookings.id, but) : undefined));
  return !!t;
}
export const TAKEN = "Another team has that name. Pick a different one.";

/** The name a paid team gets once its money lands. Never a refusal, as it's paid for: one taken meanwhile gets a number,
 * and an order made before the ticket became a team ticket gets a plain one. The lead can change either. */
export async function paidName(tx: Tx, eventId: string, name: string | null): Promise<string> {
  const want = name ?? `Team ${Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("")}`;
  let got = want;
  for (let i = 2; await nameTaken(tx, eventId, got); i++) got = `${[...want].slice(0, 36).join("").trim()} ${i}`;
  return got;
}

/** A lead whose account goes (auth/deletion.ts): the names they typed go too. A team that stands gets a plain one, for
 * the teammates still on it. */
export async function forgetNames(tx: Tx, userId: string) {
  const led = await tx.select({ id: bookings.id, eventId: bookings.eventId, status: bookings.status }).from(bookings).where(and(eq(bookings.userId, userId), isNull(bookings.parentId), sql`${bookings.teamName} is not null`));
  for (const b of led) await tx.update(bookings).set({ teamName: b.status === "confirmed" ? await paidName(tx, b.eventId, null) : null }).where(or(eq(bookings.id, b.id), eq(bookings.parentId, b.id)));
}

/** The team on each of these bookings that's on one, as its holder reads it. Teammates by first name only; the lead has
 * their full names in `claims`. */
export async function teamsOf(db: Db, rows: Row[], sizes: Map<string, TeamSize>): Promise<Map<string, NonNullable<Ticket["team"]>>> {
  const live = rows.filter((r) => r.teamName && r.status === "confirmed");
  if (!live.length) return new Map();
  const leads = [...new Set(live.map((r) => r.parentId ?? r.id))];
  const all = await db
    .select({ id: bookings.id, parentId: bookings.parentId, quantity: bookings.quantity, name: users.name })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(and(or(inArray(bookings.id, leads), inArray(bookings.parentId, leads)), eq(bookings.status, "confirmed")))
    .orderBy(sql`${bookings.parentId} is not null`, asc(users.name), asc(bookings.id));
  return new Map(
    live.map((r) => {
      const lead = r.parentId ?? r.id;
      const on = all.filter((b) => b.id === lead || b.parentId === lead);
      const open = (on.find((b) => b.id === lead)?.quantity ?? 1) - 1;
      return [
        r.id,
        {
          name: r.teamName!, lead: !r.parentId, open,
          // Never more than there are seats for: a team booked before the host raised the size stands as it is.
          short: Math.min(open, Math.max(0, sizes.get(r.eventId)!.min - on.length)),
          members: on.map((b) => ({ name: firstName(b.name), lead: b.id === lead, you: b.id === r.id })),
        },
      ];
    }),
  );
}

export function teamsRoutes({ db, secret, now = Date.now }: { db: Db; secret: string; now?: () => number }) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);

  // PUT /me/tickets/:id/team {name}: the lead renames the team, until the event starts. Everyone's ticket says the new one.
  app.put("/me/tickets/:id/team", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return invalid(c);
    const b = await parse(c, EditTeam);
    if (!b) return invalid(c);
    if (objectionable(b.name)) return notAllowed(c);
    const done = await mine(db, c, c.var.user.id, async (tx) => {
      const [row] = await tx.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, c.var.user.id))).for("update");
      if (!row?.teamName) return fail(c, 404, "notFound", "There's nothing here.");
      if (row.status !== "confirmed") return fail(c, 409, "notNow", "This ticket is cancelled.");
      if (row.parentId) return fail(c, 403, "notLead", "Only the team's lead can change its name.");
      const [e] = await tx.select({ startsAt: events.startsAt, status: events.status }).from(events).where(eq(events.id, row.eventId));
      if (e!.status !== "published" || !e!.startsAt || e!.startsAt.getTime() <= now()) return fail(c, 409, "started", "The event has started, so the team's name can't change.");
      if (await nameTaken(tx, row.eventId, b.name, row.id)) return fail(c, 409, "teamTaken", TAKEN);
      await tx.update(bookings).set({ teamName: b.name }).where(and(or(eq(bookings.id, row.id), eq(bookings.parentId, row.id)), eq(bookings.status, "confirmed")));
      return { ...row, teamName: b.name };
    });
    return done instanceof Response ? done : c.json((await ticketsOf(db, [done], now()))[0]!);
  });

  return app;
}
