// Booking questions in Event Partner (EVENT18, plan docs/context/event18-booking-questions-plan.md): Edit event's rows and
// the Question sheet, and what buyers answered. Pure, for node:test; the sheet is editSheets.tsx, the pages app/edit.tsx,
// app/event/[id].tsx and app/answers.tsx.
// The rules and words are the Console's, copied (console/src/edit.ts: questionDraft, questionBody, applyQuestion,
// picksTickets; its saveQuestion's words; console/src/event.ts: shownQuestions, answerRows), as host/ can't import from
// it: change both. Here a choice is a row, not a line of a box.
import { CHOICE_MAX, EditQuestions, type EventAnswers, isAsked, type Question, type QuestionKind, type TeamQuestion, type TicketType } from '@orbit/contract';
import { plural, whole } from '@orbit/mobile/format';

export const KIND_LABELS: Record<QuestionKind, string> = { text: 'Short answer', choice: 'Pick one', yesno: 'Yes or no' };
export const MAX_CHOICES = 10; // the contract's
type Types = readonly Pick<TicketType, 'id' | 'name'>[];
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// The sheet as it is. `choices`: a row each, blank ones dropped; once answered, only the ones to add. `skip`: the ticket
// types unticked.
export type QuestionDraft = { ask: string; kind: QuestionKind; choices: string[]; must: boolean; skip: string[] };

// The types ticked, as sent: null for all of them.
const ticked = (types: Types, on: (id: string) => boolean) => {
  const ids = types.filter((x) => on(x.id)).map((x) => x.id);
  return ids.length === types.length ? null : ids;
};
const ticketsOf = (types: Types, q: Pick<Question, 'tickets'>) => ticked(types, (id) => !q.tickets || q.tickets.includes(id));

export const questionDraft = (types: Types, q?: TeamQuestion): QuestionDraft => ({
  ask: q?.ask ?? '',
  kind: q?.kind ?? 'text',
  choices: q?.answered ? [] : (q?.choices ?? ['', '']),
  must: q?.must ?? false,
  skip: q?.tickets ? types.filter((x) => !q.tickets!.includes(x.id)).map((x) => x.id) : [],
});

/** What the sheet's draft was made from: it starts over when `question` changes, and only its ticks when `types` does. No
 * `answered` is not answered: a venue ask's answer leaves it out. */
export const sheetKeys = (types: Types, q?: TeamQuestion) => {
  const { answered, ...rest } = q ?? {};
  return { question: JSON.stringify([rest, !!answered]), types: types.map((x) => x.id).join() };
};

/** Whether the sheet has Asked with: with two ticket types or more, or where the one left is unticked (the question's own
 * type was removed), so asking it again is the host's to pick. */
export const picksTickets = (types: Types, skip: readonly string[], q?: Pick<Question, 'tickets'>) => types.length > 1 || q?.tickets?.length === 0 || types.some((x) => skip.includes(x.id));
/** Asked with's value: "Every ticket", or the ticked ones' names. */
export const askedWith = (types: Types, skip: readonly string[]) => {
  const on = types.filter((x) => !skip.includes(x.id));
  return !on.length ? 'Pick a ticket' : on.length === types.length ? 'Every ticket' : on.map((x) => x.name).join(', ');
};

/** Edit's questions: those the host stopped asking aren't listed. One whose only ticket type was removed is, as "No ticket". */
export const listedQuestions = (qs: readonly TeamQuestion[]) => qs.filter((q) => !q.off);
export const askedCount = (qs: readonly TeamQuestion[]) => qs.filter(isAsked).length;
export const questionValue = (q: TeamQuestion) => (q.tickets?.length === 0 ? 'No ticket' : q.must ? 'Must answer' : 'Optional');

// One change to the list. `set`: the keys that changed (a new one's, all); kind and choices go together. `more`: choices
// added to an answered one.
export type QuestionChange = { id: string; act: 'add' | 'edit' | 'stop' | 'remove'; set?: Partial<Omit<Question, 'id' | 'off'>>; more?: string[] };

/** What the sheet sends, or why it can't. `changed` false: nothing to save. */
export function questionBody(d: QuestionDraft, types: Types, q?: TeamQuestion): (Pick<QuestionChange, 'set' | 'more'> & { changed: boolean }) | { why: string } {
  const ask = d.ask.trim();
  const typed = d.choices.map((c) => c.trim()).filter(Boolean);
  const choices = d.kind === 'choice' ? [...(q?.answered ? (q.choices ?? []) : []), ...typed] : undefined;
  const tickets = ticked(types, (id) => !d.skip.includes(id));
  if (!ask) return { why: 'Write the question.' };
  if (choices) {
    const twice = choices.find((c, i) => choices.findIndex((x) => same(x, c)) < i);
    if (twice) return { why: `“${twice}” is there twice.` };
    if (choices.length < 2) return { why: 'Add at least 2 choices.' };
    if (choices.length > MAX_CHOICES) return { why: `${MAX_CHOICES} choices at most.` };
    if (choices.some((c) => c.length > CHOICE_MAX)) return { why: `Keep each choice to ${CHOICE_MAX} characters.` };
  }
  if (tickets?.length === 0) return { why: 'Pick at least one ticket.' };
  const all = { ask, kind: d.kind, choices, must: d.must, tickets };
  const i = EditQuestions.safeParse([all]).error?.issues[0];
  if (i) return { why: i.code === 'custom' ? i.message : 'Check what you typed.' };
  if (!q) return { set: all, changed: true };
  const set: NonNullable<QuestionChange['set']> = {};
  if (d.must !== q.must) set.must = d.must;
  if (JSON.stringify(tickets) !== JSON.stringify(ticketsOf(types, q))) set.tickets = tickets;
  if (!q.answered) {
    if (ask !== q.ask) set.ask = ask;
    if (d.kind !== q.kind || choices?.join('\n') !== q.choices?.join('\n')) Object.assign(set, { kind: d.kind, choices });
  }
  const more = q.answered && d.kind === 'choice' && typed.length ? typed : undefined;
  return { set, ...(more && { more }), changed: !!more || Object.keys(set).length > 0 };
}

/** The whole list to send: the event's as it is now with this one change, so what someone else added or edited since the
 * page loaded stays. null: an edit of one that's gone or no longer asked. An add sent again finds its own id and replaces it. */
export function applyQuestion(now: readonly TeamQuestion[], { id, act, set, more }: QuestionChange): unknown[] | null {
  const old = now.find((q) => q.id === id);
  if (act === 'remove') return now.filter((q) => q.id !== id);
  if (act === 'edit' && (!old || old.off)) return null;
  const add = more?.filter((c) => !old?.choices?.some((x) => same(x, c)));
  const kept = act === 'edit' && old ? { ...old, ...(set?.kind && set.kind !== 'choice' && { choices: undefined }) } : {};
  const next = act === 'stop' ? { ...old, off: true } : { ...kept, ...set, ...(add && { choices: [...(old?.choices ?? []), ...add] }), id };
  return old || act === 'stop' ? now.map((q) => (q.id === id ? next : q)) : [...now, next];
}

/** PATCH's `questions` from the list just read (`now`; none: an API with questions off), or why not, in words. */
export function questionsToSend(now: readonly TeamQuestion[] | undefined, change: QuestionChange): { questions: EditQuestions } | { why: string } {
  if (!now) return { why: 'Questions can’t be changed yet.' }; // the API's words
  const next = applyQuestion(now, change);
  if (!next) return { why: 'This question isn’t asked any more, so nothing was saved.' };
  const b = EditQuestions.safeParse(next);
  if (b.success) return { questions: b.data };
  const i = b.error.issues[0]; // a sixth question, with someone else's
  return { why: i?.code === 'custom' ? `${i.message}.` : 'Check what you typed.' };
}

// ---------- Answers ----------
export const SAID = 5; // typed answers before Show all
/** What there is to show: every question asked now, and a stopped one while answers to it are kept. */
const shownQuestions = (a: EventAnswers) => a.questions.filter((q) => !q.off || q.answered > 0);
export const hasAnswers = (a: EventAnswers) => a.questions.some((q) => q.answered > 0);
const answerWord = (kind: QuestionKind, answer: string) => (kind !== 'yesno' ? answer : answer === 'yes' ? 'Yes' : 'No');

/** The event page's line, "54 bookings answered"; '' with none, and no row. */
export const answersLine = (a: EventAnswers) => {
  const n = new Set(a.questions.flatMap((q) => q.answers.map((x) => x.bookingId))).size;
  return n ? `${whole(n)} ${plural(n, 'booking')} answered` : '';
};

export type AnswerRow = {
  id: string;
  ask: string;
  line: string; // "54 of 58 bookings"
  counts: { label: string; n: string; pct: number }[] | null; // Pick one and Yes or no
  said: { id: string; text: string; name: string }[] | null; // Short answer, newest booking first
};
/** A stopped question counts only who answered, so it says "12 bookings · No longer asked". */
export const answerRows = (a: EventAnswers): AnswerRow[] =>
  shownQuestions(a).map((q) => ({
    id: q.id,
    ask: q.ask,
    line: `${q.off ? '' : `${whole(q.answered)} of `}${whole(q.asked)} ${plural(q.asked, 'booking')}${q.off ? ' · No longer asked' : ''}`,
    counts: q.kind === 'text' ? null : q.counts.map((c) => ({ label: answerWord(q.kind, c.answer), n: whole(c.n), pct: q.answered ? Math.round((c.n / q.answered) * 100) : 0 })),
    said: q.kind === 'text' ? q.answers.map((x) => ({ id: x.bookingId, text: x.answer, name: x.name?.trim() || 'Guest' })) : null,
  }));
