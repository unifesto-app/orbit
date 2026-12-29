import type { Question } from "@orbit/contract";

/** What a question (EVENT18) takes: its choices, or its kind in words. Pure, so questions.test.ts runs it on Node. */
export const takes = (q: Pick<Question, "kind" | "choices">) => (q.kind === "choice" ? (q.choices ?? []).join(", ") : q.kind === "yesno" ? "Yes or no" : "Short answer");
