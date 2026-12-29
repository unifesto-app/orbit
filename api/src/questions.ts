import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql, type SQLWrapper } from "drizzle-orm";
import { type Answer, type Answers, type EditQuestions, type EventAnswers, isAsked, type Question, questionsFor, YES_NO } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, events, payments, users } from "./db/schema.ts";
import { allDates } from "./events/series.ts";
import type { Tx } from "./http.ts";
import { cantAsk, objectionable } from "./words.ts";

// Booking questions (EVENT18): the host asks, the buyer answers once a booking. The answers take the path a fest's names
// do: on the order (payments.answers) until the money lands, then on the booking; sweepNames (seats.ts) empties both.
// Read by the booker, the host's Admins and the event's lead: never at the door, on the ticket's link, by HQ or in a notice.
// The event's row is the lock: answers are written while it's held shared, and questions change while it's held for
// update, so what someone was asked can't change between their answer and its write.

const options = (q: Question): readonly string[] | null => (q.kind === "text" ? null : q.kind === "yesno" ? YES_NO : (q.choices ?? []));
const fits = (q: Question, answer: string) => options(q)?.includes(answer) ?? true;

/** What to keep of the answers sent for this ticket type: null when a needed one is missing, one isn't a choice, or
 * one was given to other words. None
 * sent at all is an app from before the questions, which books without. Money landing never comes here. */
export function answersFor(questions: Question[], ticketTypeId: string, sent: Answers | undefined): Answer[] | null {
  const out: Answer[] = [];
  if (!sent) return out;
  for (const q of questionsFor(questions, ticketTypeId)) {
    const { answer, ask } = sent.find((a) => a.q === q.id) ?? {};
    if (ask !== undefined && ask !== q.ask) return null;
    if (answer ? !fits(q, answer) : q.must) return null;
    if (answer) out.push({ q: q.id, ask: q.ask, answer });
  }
  return out;
}
export const ANSWERS = "The host's questions need another look. Check your answers and try again.";

/** Whether these answers, checked a moment ago, still stand, with the event held shared until the caller has written
 * them: /pay makes its order at Razorpay with no lock held, and a host's edit can land meanwhile. */
export async function stillAsked(tx: Tx, eventId: string, answers: Answer[]) {
  if (!answers.length) return true;
  const [e] = await tx.select({ questions: events.questions }).from(events).where(eq(events.id, eventId)).for("share");
  return answers.every((a) => e!.questions.some((q) => q.id === a.q && q.ask === a.ask && fits(q, a.answer)));
}

/** The event's questions after a host's edit, or why not. `tickets`: the event's own ticket types; `answered`: the ids
 * someone has answered, whose words, kind and choices stay, and which are kept as stopped when left out. */
export function editQuestions(was: Question[], sent: EditQuestions, tickets: string[], answered: Set<string>): Question[] | "questionLocked" | "cantAsk" | "notAllowed" {
  const next: Question[] = [];
  for (const { id = randomUUID(), kind, ask, choices, must, tickets: on, off } of sent) {
    const old = was.find((q) => q.id === id);
    if (old && answered.has(id) && (old.ask !== ask || old.kind !== kind || old.choices?.some((c) => !choices!.includes(c)))) return "questionLocked";
    // Only words that are new: a longer list never holds up an edit of something else.
    if (!old || old.ask !== ask || choices?.some((c) => !old.choices?.includes(c))) {
      if (cantAsk(ask, choices)) return "cantAsk";
      if ([ask, ...(choices ?? [])].some(objectionable)) return "notAllowed"; // a choice is sent back as an answer, which would be refused
    }
    next.push({ id, kind, ask, ...(choices && { choices }), must, tickets: on && on.filter((t) => tickets.includes(t)), ...(off && { off }) });
  }
  return [...next, ...was.filter((q) => answered.has(q.id) && !next.some((x) => x.id === q.id)).map((q) => ({ ...q, off: true }))];
}

/** Questions (and coupons, EVENT19) with their ticked ticket types as `ids` maps them; one it doesn't have is dropped, never "every type". */
export const onTickets = <Q extends { tickets: string[] | null }>(questions: Q[], ids: Map<string, string>): Q[] =>
  questions.map((q) => ({ ...q, tickets: q.tickets && q.tickets.flatMap((t) => ids.get(t) ?? []) }));

/** The host's Answers (contract EventAnswers). ponytail: one read, no paging; a page when an event has thousands of bookings. */
export async function eventAnswers(db: Db, eventId: string, questions: Question[]): Promise<EventAnswers> {
  const rows = await db
    .select({ id: bookings.id, tier: bookings.ticketTypeId, answers: bookings.answers, name: users.name })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(and(eq(bookings.eventId, eventId), eq(bookings.status, "confirmed"), isNull(bookings.parentId)))
    .orderBy(desc(bookings.createdAt), bookings.id);
  return {
    questions: questions.map((q) => {
      const got = rows.flatMap((r) => r.answers.filter((a) => a.q === q.id).map((a) => ({ bookingId: r.id, name: r.name, answer: a.answer })));
      const missed = rows.filter((r) => questionsFor([q], r.tier).length && !r.answers.some((a) => a.q === q.id)).length;
      const base = { id: q.id, ask: q.ask, off: !isAsked(q), asked: got.length + missed, answered: got.length, answers: got };
      const all = options(q);
      if (q.kind === "text" || !all) return { ...base, kind: "text" };
      const n = new Map(all.map((o) => [o, 0]));
      for (const g of got) n.set(g.answer, (n.get(g.answer) ?? 0) + 1);
      return { ...base, kind: q.kind, counts: [...n].map(([answer, n]) => ({ answer, n })) };
    }),
  };
}

/** HQ takes a question off an event and every other date of its series, with every answer to it (events/galaxy.ts). Null
 * when this date doesn't ask it. A series' dates share a question's id; a plain copy has it too, and isn't touched.
 * The orders go first, before the dates are held (allDates): money landing holds its order, then the event. Then again
 * under them, for one made in between. A date being added holds the series' row, so it's seen here or copied without it.
 * A host's edit can take it off this date, or reword it, before the dates are held: it still goes from the others, as a
 * question worth removing should, and `ask` is the words as held, or as first read when this date has lost it.
 * Money landing on an order made in that gap, or /pay replacing it, can still deadlock with this (40P01): the route tries again once, and the
 * webhook and the poller settle money that lost. */
export async function dropQuestion(tx: Tx, eventId: string, id: string) {
  const has = (col: typeof payments.answers | typeof bookings.answers) => sql`${col} @> ${JSON.stringify([{ q: id }])}::jsonb`;
  const less = (col: typeof payments.answers | typeof bookings.answers) => sql`(select coalesce(jsonb_agg(a order by n), '[]'::jsonb) from jsonb_array_elements(${col}) with ordinality x(a, n) where a ->> 'q' <> ${id})`;
  const [e] = await tx.select().from(events).where(eq(events.id, eventId));
  const read = e?.questions.find((x) => x.id === id);
  if (!e || !read) return null;
  const orders = (ids: SQLWrapper | string[]) => tx.update(payments).set({ answers: less(payments.answers) }).where(and(inArray(payments.eventId, ids), has(payments.answers)));
  await orders(tx.select({ id: events.id }).from(events).where(e.seriesId ? eq(events.seriesId, e.seriesId) : eq(events.id, e.id)));
  const dates = await allDates(tx, e);
  const asking = dates.filter((d) => d.questions.some((x) => x.id === id));
  if (!asking.length) return null; // no date asks it any more: another remove got here first
  const ids = dates.map((d) => d.id);
  await orders(ids);
  await tx.update(bookings).set({ answers: less(bookings.answers) }).where(and(inArray(bookings.eventId, ids), has(bookings.answers)));
  for (const d of asking) await tx.update(events).set({ questions: d.questions.filter((x) => x.id !== id) }).where(eq(events.id, d.id));
  const held = dates.find((d) => d.id === e.id)!;
  return { questions: held.questions.filter((x) => x.id !== id), ask: (held.questions.find((x) => x.id === id) ?? read).ask, dates: asking.length, seriesId: held.seriesId };
}
