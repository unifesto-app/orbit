import { z } from "zod";
import { Line } from "./text.ts";

// What a host asks when someone books (EVENT18): set once on the event, ticked per ticket type, answered once a booking
// (NewBooking.answers in bookings.ts). Seen by the host's Admins and the event's lead only.

export const QUESTION_KINDS = ["text", "choice", "yesno"] as const; // Short answer, Pick one, Yes or no
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export const MAX_QUESTIONS = 5; // asked at once
export const QUESTIONS_KEPT = 50; // with the ones a host stopped asking, whose answers are still kept
export const ASK_MAX = 120;
export const CHOICE_MAX = 60;
export const ANSWER_MAX = 200;
export const YES_NO = ["yes", "no"] as const; // a Yes or no's answers, as sent and kept

/** A question as the host's team reads it, and as the event keeps it (less `answered`). `tickets`: the ticket types it's
 * asked for, null for every one; an empty list asks nobody. `off`: the host stopped asking. `answered`: a booking or an
 * order has an answer, so its words, kind and choices are fixed (a choice can be added); on one event's own read and writes only. */
export const TeamQuestion = z.object({
  id: z.string(),
  kind: z.enum(QUESTION_KINDS),
  ask: z.string(),
  choices: z.array(z.string()).optional(), // Pick one only
  must: z.boolean(),
  tickets: z.array(z.string()).nullable(),
  off: z.boolean().optional(),
  answered: z.boolean().optional(),
});
export type TeamQuestion = z.infer<typeof TeamQuestion>;
export type Question = Omit<TeamQuestion, "answered">;

export const isAsked = (q: Pick<Question, "off" | "tickets">) => !q.off && q.tickets?.length !== 0;
/** The ones asked of someone booking this ticket type, in order. */
export const questionsFor = <Q extends Pick<Question, "off" | "tickets">>(questions: readonly Q[], ticketTypeId: string): Q[] =>
  questions.filter((q) => isAsked(q) && (!q.tickets || q.tickets.includes(ticketTypeId)));

const once = (l: string[]) => new Set(l.map((s) => s.toLowerCase())).size === l.length;
/** EditEvent.questions: the whole list, in order. `id` is left out on a new one. One left out goes, or, once answered, is
 * kept with `off`. */
export const EditQuestions = z
  .array(
    z
      .object({
        id: z.uuid().optional(),
        kind: z.enum(QUESTION_KINDS),
        ask: Line(1, ASK_MAX),
        choices: z.array(Line(1, CHOICE_MAX)).min(2).max(10).refine(once, "Each choice goes in once").optional(),
        must: z.boolean().default(false),
        tickets: z.array(z.uuid()).max(20).nullable().default(null),
        off: z.boolean().optional(),
      })
      .refine((q) => (q.kind === "choice") === !!q.choices, { message: "Only Pick one has choices", path: ["choices"] }),
  )
  .max(QUESTIONS_KEPT)
  .refine((l) => l.filter(isAsked).length <= MAX_QUESTIONS, `Ask up to ${MAX_QUESTIONS} questions`)
  .refine((l) => once(l.flatMap((q) => q.id ?? [])), "Each question goes in once");
export type EditQuestions = z.infer<typeof EditQuestions>;

/** GET /events/:id/answers, for the host's Admins and the event's lead: every question in order, over the event's
 * confirmed bookings. `asked`: how many it was asked of, one an older app never showed it to among them ("54 of 58
 * bookings"); one stopped counts only who answered. Seats claimed off a booking aren't asked. `answers`: newest booking first, its id the guest
 * list's, so a CSV can give each question a column; `counts`: each choice in order, 0 included. */
export type EventAnswers = {
  questions: ({ id: string; ask: string; off: boolean; asked: number; answered: number; answers: { bookingId: string; name: string | null; answer: string }[] } & (
    | { kind: "text" }
    | { kind: "choice" | "yesno"; counts: { answer: string; n: number }[] }
  ))[];
};
