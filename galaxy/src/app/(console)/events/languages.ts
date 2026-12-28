import type { EventLanguage } from "@orbit/contract";

/** The Language boxes as the PATCH's `languages`, only when they changed from what the form opened on (`languagesWas`).
 * Pure, so languages.test.ts runs it on Node. */
export function languagesBody(f: FormData): { languages?: EventLanguage[] } {
  const now = f.getAll("languages").map(String);
  return now.join() === String(f.get("languagesWas") ?? "") ? {} : { languages: now as EventLanguage[] };
}
