// The letter's blanks and what it says about them. No import from the contract, as the letter runs in the browser and
// its schemas needn't.

import { curly } from "../../words.ts";

export const BLANKS = ["name", "email", "phone", "resume", "linkedin", "link", "note", "agree"] as const;
export type Blank = (typeof BLANKS)[number];

/** What's wrong with a blank: under it, and again beside Send. */
export const SAYS: Record<Blank, { under: string; send: string }> = {
  name: { under: "Enter your name.", send: "Check your name." },
  email: { under: "Enter a valid email address.", send: "Check your email." },
  phone: { under: "Enter your phone number, digits only.", send: "Check your phone number." },
  resume: { under: "Attach your résumé as a PDF.", send: "Check your résumé." },
  linkedin: { under: "Check your LinkedIn link.", send: "Check your LinkedIn link." },
  link: { under: "Check the link to your work.", send: "Check the link to your work." },
  note: { under: "Keep it under 2,000 characters.", send: "Check your note." },
  agree: { under: "Tick the box to agree to the Privacy Policy.", send: "Tick the box first." },
};
export const TOO_BIG = "That file is over 5 MB. Attach a smaller PDF.";
/** The API's cap (contract RESUME_MAX_BYTES, held equal by careers-rules.test.ts). The page checks it too: past 6 MB Next
 * refuses the send before the action runs, which would read as "can't reach Orbit". */
export const MAX_BYTES = 5 * 1024 * 1024;
/** A phone number as the API takes one (contract Apply, held equal by the same test), for the browser to check first. */
export const PHONE = "\\+?\\d[\\d\\s\\-]{6,18}";

export const TYPED = "What you typed is still here.";
export const AWAY = `Can’t reach Orbit right now. Try again in a minute. ${TYPED}`;

/** What came of a send: a blank to fix, a refusal, a role that closed meanwhile, or it's in. */
export type Sent = { bad?: { blank: Blank; says?: string }; why?: string; closed?: true; done?: { name: string; email: string } };

/** What the API's refusal is to the letter (api/src/careers.ts). No code: no answer, or none of ours. */
export function refused({ code, error }: { code?: string; error: string }): Sent {
  if (code === "notFound") return { closed: true };
  if (code === "notPdf") return { bad: { blank: "resume" } };
  if (code === "tooBig") return { bad: { blank: "resume", says: TOO_BIG } };
  if (code) return { why: curly(error) };
  return { why: error.startsWith("Can't reach") ? AWAY : `${curly(error)} ${TYPED}` };
}

/** The first blank the browser can tell is wrong, in the letter's own order. `of` reads one from the form. */
export function firstWrong(of: (blank: Blank) => { ok: boolean; size?: number }): Sent["bad"] {
  for (const blank of BLANKS) {
    const { ok, size } = of(blank);
    if (!ok) return { blank };
    if (size !== undefined && size > MAX_BYTES) return { blank, says: TOO_BIG };
  }
}
