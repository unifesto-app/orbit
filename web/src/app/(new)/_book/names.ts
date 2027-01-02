import { type Answer, Names, PayRequest, type Question, TeamName, YES_NO } from "@orbit/contract";
import { isId } from "../../../session.ts";

// The names of a fest group (APP18): everyone but the booker, asked for only where the event says `askNames`; and a
// hackathon team's (APP23). And the answers to the host's questions (EVENT18), one set a booking. Pure, so book.test.ts runs it on Node.

/** How many names a pick of `n` tickets needs. */
export const others = (askNames: boolean, n: number) => (askNames ? Math.max(0, n - 1) : 0);

/** What a ticket for `n` does at the door. */
export const letsIn = (n: number) => (n === 1 ? "One QR gets you in" : n === 2 ? "One QR lets both of you in" : `One QR lets all ${n} of you in`);

const clean = (typed = "") => typed.replace(/\p{Cc}/gu, " ").trim();
/** The team's name typed, as it's sent; null while it isn't one the API takes. */
export const teamNameOf = (typed: string): string | null => TeamName.safeParse(clean(typed)).data ?? null;

/** The first `count` names typed, as they're sent; null while one is empty or isn't a name (the API's rule). */
export function namesOf(typed: readonly (string | undefined)[], count: number): string[] | null {
  const names = Array.from({ length: count }, (_, i) => clean(typed[i]));
  return Names.safeParse(names).success ? names : null;
}

/** A question as the public event gives it. */
export type Asked = Omit<Question, "off">;
/** What can be picked, as it's sent, or null for a short answer. */
export const choicesOf = (q: Asked): readonly string[] | null => (q.kind === "text" ? null : q.kind === "yesno" ? YES_NO : (q.choices ?? []));

/** What's typed or picked for a question; "" once the host changed its words or took that choice away. */
export function answerTo(q: Asked, typed: readonly Answer[]): string {
  const answer = typed.find((a) => a.q === q.id && a.ask === q.ask)?.answer ?? "";
  return choicesOf(q)?.includes(answer) === false ? "" : answer;
}
/** Everything typed so far with this one's answer in it; "" clears it. */
export const withAnswer = (typed: readonly Answer[], q: Asked, answer: string): Answer[] => [...typed.filter((a) => a.q !== q.id), { q: q.id, ask: q.ask, answer }];

// What the API won't take in an answer: whatever hides or reorders text (the contract's UNSEEN, text.ts, which isn't exported).
const UNSEEN = /[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/gu;
/** The answers as they're sent, in the questions' order: one line, trimmed, a blank one left out. */
export const answersOf = (asked: readonly Asked[], typed: readonly Answer[]): Answer[] =>
  asked.map((q) => ({ q: q.id, ask: q.ask, answer: answerTo(q, typed).replace(UNSEEN, " ").trim() })).filter((a) => a.answer);
/** The first question that needs an answer and has none. */
export const unanswered = (asked: readonly Asked[], typed: readonly Answer[]): Asked | undefined => {
  const sent = answersOf(asked, typed);
  return asked.find((q) => q.must && !sent.some((a) => a.q === q.id));
};

/** What a browser sent to book, checked by the API's own rules, or null. */
export const seatsOf = (eventId: unknown, ticketTypeId: unknown, quantity: unknown, names: unknown, teamName?: unknown, answers?: unknown, coupon?: unknown) =>
  isId(eventId) ? (PayRequest.safeParse({ ticketTypeId, quantity, names, ...(teamName !== undefined && { teamName }), ...(answers !== undefined && { answers }), ...(coupon !== undefined && { coupon }) }).data ?? null) : null;
