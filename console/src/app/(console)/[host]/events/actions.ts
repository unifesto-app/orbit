"use server";

import {
  AskVenue, CancelEvent, CancelRest, EditCoupon, EditEvent, EditQuestions, EditRest, type EventRow, type EventStats, type HostCard, NewCoupon, NewEvent, type PublicSlots, Repeat, type RestPreview, SetEventActs,
  type TeamAct, type TeamCoupon, type TeamEvent,
} from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { call } from "../../../../api";
import { applyQuestion, couponNo, editKeys, questionChange } from "../../../../edit";
import { isUuid } from "../../../../home";
import { pictureProblem } from "../../../../hostpage";
import type { Result } from "../../../../session";

// New event, Edit and Cancel's writes (WEB19). Ticket types are WEB17's ([id]/actions.ts). Public endpoints: every id
// is checked as a UUID and every body against the contract's own schema before the API is called. A refusal is the
// API's own line. Each answer re-reads the event's pages and Events (a refusal too: what's in the way may have changed).
export type Said = { ok: true } | { ok: false; message: string; error?: string };
const FAIL = "Couldn't save. Try again.";
const TYPED = "Check what you typed and try again.";

const again = (host: string, id: string) => {
  revalidatePath(`/${host}/events/${id}`, "layout");
  revalidatePath(`/${host}/events`);
};
const answer = (host: string, id: string, r: Result<unknown>): Said => {
  again(host, id);
  return r.ok ? { ok: true } : { ok: false, message: r.error.message, error: r.error.error };
};

// A new draft from its name alone, then its Edit. 409 tooManyDrafts and hostClosed come back in the API's words.
export async function makeDraft(host: unknown, title: unknown): Promise<Said> {
  const b = NewEvent.safeParse({ title: typeof title === "string" ? title.trim() : title });
  if (!isUuid(host)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: "Give it a name." };
  const r = await call<TeamEvent>("POST", `/hosts/${host}/events`, { title: b.data.title });
  if (!r.ok) return { ok: false, message: r.error.message, error: r.error.error };
  revalidatePath(`/${host}/events`);
  redirect(`/${host}/events/${r.data.id}/edit`);
}

// A copy: the page, pictures, tickets and acts, no date. Then its Edit.
export async function copyEvent(host: unknown, id: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  const r = await call<TeamEvent>("POST", `/events/${id}/copy`);
  if (!r.ok) return { ok: false, message: r.error.message, error: r.error.error };
  revalidatePath(`/${host}/events`);
  redirect(`/${host}/events/${r.data.id}/edit`);
}

// Only what changed, and only this page's keys (edit.ts editKeys, bodyOf).
export async function saveEvent(host: unknown, id: unknown, changes: unknown): Promise<Said> {
  const keys = editKeys(changes);
  const b = keys && EditEvent.safeParse(keys);
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b?.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("PATCH", `/events/${id}`, b.data));
}

// The 3:4 poster or the 4:3, as multipart (field `image`). The API checks the bytes and the shape, never crops.
export async function uploadEventPicture(host: unknown, id: unknown, which: unknown, form: unknown): Promise<Said> {
  const file = form instanceof FormData ? form.get("image") : null;
  if (!isUuid(host) || !isUuid(id) || (which !== "poster" && which !== "wide") || !(file instanceof File)) return { ok: false, message: "Couldn't upload. Try again." };
  const problem = pictureProblem(file.size, file.type);
  if (problem) return { ok: false, message: problem };
  const body = new FormData();
  body.set("image", file);
  return answer(host, id, await call("PUT", `/events/${id}/${which}`, body));
}

export async function removeWide(host: unknown, id: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  return answer(host, id, await call("DELETE", `/events/${id}/wide`));
}

// The whole list each time; `shown` is the list as loaded (409 stale when it changed since).
export async function setActs(host: unknown, id: unknown, body: unknown): Promise<Said> {
  const b = SetEventActs.safeParse(body);
  if (!isUuid(host) || !isUuid(id) || !b.success) return { ok: false, message: FAIL };
  return answer(host, id, await call<TeamAct[]>("PUT", `/events/${id}/acts`, b.data));
}

// Takes this host off another host's event (EVENT25), `rest`: and the later dates of its series. 404: it's off already.
export async function leaveShow(host: unknown, id: unknown, rest: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: "Couldn't leave. Try again." };
  const r = await call("DELETE", `/hosts/${host}/shows/${id}${rest === true ? "?rest=1" : ""}`);
  revalidatePath(`/${host}/events`);
  return r.ok || r.status === 404 ? { ok: true } : { ok: false, message: r.error.message, error: r.error.error };
}

// With's search: hosts whose name, city or about has every word; 2 to 100 letters.
export async function findHosts(q: unknown): Promise<{ ok: true; hosts: HostCard[] } | { ok: false }> {
  const text = typeof q === "string" ? q.trim() : "";
  if (text.length < 2 || text.length > 100) return { ok: false };
  const r = await call<{ hosts: HostCard[] }>("GET", `/public/search?q=${encodeURIComponent(text)}`);
  return r.ok ? { ok: true, hosts: r.data.hosts } : { ok: false };
}

// A venue's stations and, for a day in its next 14, what's free at each step. Past that (400 badDay) or with no day, the
// stations alone (`dated` false): no free line, the ask still checks.
export async function venueUnits(venueHostId: unknown, day: unknown): Promise<{ ok: true; slots: PublicSlots; dated: boolean } | { ok: false }> {
  if (!isUuid(venueHostId)) return { ok: false };
  const path = `/public/venues/${venueHostId}/slots`;
  if (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const r = await call<PublicSlots>("GET", `${path}?day=${day}`);
    if (r.ok) return { ok: true, slots: r.data, dated: true };
    if (r.status !== 400) return { ok: false };
  }
  const r = await call<PublicSlots>("GET", path);
  return r.ok ? { ok: true, slots: r.data, dated: false } : { ok: false };
}

// Asks the venue to hold the event's saved hours; the API fills the place from it.
export async function askVenue(host: unknown, id: unknown, body: unknown): Promise<Said> {
  const b = AskVenue.safeParse(body);
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("PUT", `/events/${id}/venue-ask`, b.data));
}

export async function withdrawAsk(host: unknown, id: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  return answer(host, id, await call("DELETE", `/events/${id}/venue-ask`));
}

// 409 notReady carries what's missing, for the checklist to redraw.
export async function publishEvent(host: unknown, id: unknown): Promise<Said & { missing?: string[] }> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  const r = await call("POST", `/events/${id}/publish`, {});
  const said = answer(host, id, r);
  const missing = !r.ok ? (r.error as { missing?: unknown }).missing : undefined;
  return Array.isArray(missing) ? { ...said, missing: missing.filter((m): m is string => typeof m === "string") } : said;
}

// Every booking cancelled, every paid ticket back in full, every holder told the reason. `saw`: the amounts the confirm
// showed (stats paid.backPaise, chargePaise; API27). 409 changed: a sale or refund landed since, nothing was cancelled;
// the stats as they are now come back, for the confirm to redraw.
export async function cancelEvent(host: unknown, id: unknown, reason: unknown, saw: unknown): Promise<Said & { stats?: EventStats }> {
  const s = saw && typeof saw === "object" ? (saw as Record<string, unknown>) : {};
  const b = CancelEvent.safeParse({ reason: typeof reason === "string" ? reason.trim() : reason, backPaise: s.backPaise, chargePaise: s.chargePaise });
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: "Say why, in 500 characters at most." };
  const said = answer(host, id, await call("POST", `/events/${id}/cancel`, b.data));
  if (said.ok || said.error !== "changed") return said;
  const now = await call<EventStats>("GET", `/events/${id}/stats`);
  return now.ok ? { ...said, stats: now.data } : said;
}

// ---------- A series (WEB26, EVENT16) ----------
// The rest, cancel-rest and Add dates write other dates too: every event page under the host is re-read.
const all = (host: string) => revalidatePath(`/${host}/events`, "layout");

// A draft's repeat, with Save draft: a rule (PUT), or null to remove it (DELETE).
export async function setRepeat(host: unknown, id: unknown, rule: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (rule === null) return answer(host, id, await call("DELETE", `/events/${id}/repeat`));
  const b = Repeat.safeParse(rule);
  if (!b.success) return { ok: false, message: TYPED };
  return answer(host, id, await call("PUT", `/events/${id}/repeat`, b.data));
}

// This date and every later one take the edit (EditRest: no slug). All or nothing: a date that refuses names its day, and
// its id comes back for "Open that date". A lead with no seat on a later date gets the API's 404: said in words here.
export async function saveRest(host: unknown, id: unknown, changes: unknown, lead: unknown): Promise<Said & { dates?: number; eventId?: string }> {
  const keys = editKeys(changes);
  const b = keys && EditRest.safeParse(keys);
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  if (!b?.success) return { ok: false, message: TYPED };
  return patchRest(host, id, b.data, lead);
}
async function patchRest(host: string, id: string, body: EditEvent, lead: unknown): Promise<Said & { dates?: number; eventId?: string }> {
  const r = await call<TeamEvent[]>("PATCH", `/events/${id}/rest`, body);
  all(host);
  if (r.ok) return { ok: true, dates: r.data.length };
  if (r.status === 404 && lead === true) return { ok: false, message: "You lead this date only. Save this date.", error: r.error.error };
  const on = (r.error as { eventId?: unknown }).eventId;
  return { ok: false, message: r.error.message, error: r.error.error, ...(isUuid(on) ? { eventId: on } : {}) };
}

// One change to the questions (EVENT18), for this date or, `rest`, every later one too. The API takes the whole list and
// stops asking what's left out, so the event is read again and only this change made to it (edit.ts applyQuestion).
// ponytail: someone else's save in the moment between that read and this write still loses; the API would need a `shown`.
export async function saveQuestion(host: unknown, id: unknown, change: unknown, rest: unknown, lead: unknown): Promise<Said & { dates?: number; eventId?: string }> {
  const c = questionChange(change);
  if (!isUuid(host) || !isUuid(id) || !c) return { ok: false, message: FAIL };
  const now = await call<TeamEvent>("GET", `/events/${id}`);
  if (!now.ok) return answer(host, id, now);
  if (!now.data.questions) {
    again(host, id);
    return { ok: false, message: "Questions can't be changed yet.", error: "questionsOff" }; // the API's words
  }
  const next = applyQuestion(now.data.questions, c);
  if (!next) {
    again(host, id);
    return { ok: false, message: "This question isn't asked any more, so nothing was saved." };
  }
  const b = EditQuestions.safeParse(next);
  if (!b.success) {
    again(host, id); // a sixth question, with someone else's
    return { ok: false, message: b.error.issues[0]?.code === "custom" ? `${b.error.issues[0].message}.` : TYPED };
  }
  if (rest === true) return patchRest(host, id, { questions: b.data }, lead);
  return answer(host, id, await call("PATCH", `/events/${id}`, { questions: b.data }));
}

// ---------- Coupons (EVENT19) ----------
// `later`: the later dates were written too. A refusal is worded by edit.ts's couponNo.
async function couponSaid(host: string, id: string, r: Result<unknown>, o: { kid: string | null; lead: unknown; later: boolean; stop: boolean }): Promise<Said> {
  if (o.later) all(host);
  const said = answer(host, id, r);
  if (r.ok || said.ok) return said;
  const message = await couponNo(r, { id: o.kid, lead: o.lead === true, later: o.later, stop: o.stop }, () => call<TeamCoupon[]>("GET", `/events/${id}/coupons`));
  return { ...said, message };
}

// A new one whole (`kid` null; its own `later`: on the later dates too), or only what changed on one (couponBody).
export async function saveCoupon(host: unknown, id: unknown, kid: unknown, body: unknown, lead: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !(kid === null || isUuid(kid))) return { ok: false, message: FAIL };
  const b = (kid ? EditCoupon : NewCoupon).safeParse(body);
  if (!b.success) return { ok: false, message: TYPED };
  const r = await call(kid ? "PATCH" : "POST", `/events/${id}/coupons${kid ? `/${kid}` : ""}`, b.data);
  return couponSaid(host, id, r, { kid, lead, later: "later" in b.data && b.data.later === true, stop: false });
}

export async function stopCoupon(host: unknown, id: unknown, kid: unknown, later: unknown, lead: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !isUuid(kid)) return { ok: false, message: FAIL };
  const rest = later === true;
  return couponSaid(host, id, await call("POST", `/events/${id}/coupons/${kid}/stop`, { later: rest }), { kid, lead, later: rest, stop: true });
}

export async function startCoupon(host: unknown, id: unknown, kid: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !isUuid(kid)) return { ok: false, message: FAIL };
  return answer(host, id, await call("POST", `/events/${id}/coupons/${kid}/start`));
}

export async function removeCoupon(host: unknown, id: unknown, kid: unknown): Promise<Said> {
  if (!isUuid(host) || !isUuid(id) || !isUuid(kid)) return { ok: false, message: FAIL };
  return answer(host, id, await call("DELETE", `/events/${id}/coupons/${kid}`));
}

// Cancel the rest's preview: the dates it would cancel, each with what goes back, and the totals it checks.
export async function restPreview(host: unknown, id: unknown): Promise<{ ok: true; preview: RestPreview } | { ok: false; message: string }> {
  const failed = { ok: false, message: "Couldn't load what goes back." } as const;
  if (!isUuid(host) || !isUuid(id)) return failed;
  const r = await call<RestPreview>("GET", `/events/${id}/rest`);
  if (r.ok) return { ok: true, preview: r.data };
  return r.status === 409 ? { ok: false, message: r.error.message } : failed;
}

// As cancelEvent, for this date and every later one. 409 changed carries the totals and dates but not each date's
// numbers, and nothing was cancelled: the preview is read again for the confirm to redraw.
export async function cancelRest(host: unknown, id: unknown, reason: unknown, saw: unknown): Promise<Said & { dates?: number; preview?: RestPreview }> {
  const s = saw && typeof saw === "object" ? (saw as Record<string, unknown>) : {};
  const b = CancelRest.safeParse({ reason: typeof reason === "string" ? reason.trim() : reason, backPaise: s.backPaise, chargePaise: s.chargePaise, dateIds: s.dateIds });
  if (!isUuid(host) || !isUuid(id)) return { ok: false, message: FAIL };
  // Always with the totals and dates the confirm showed: without them the API cancels unchecked.
  if (!Number.isInteger(s.backPaise) || !Number.isInteger(s.chargePaise) || !Array.isArray(s.dateIds)) return { ok: false, message: FAIL };
  if (!b.success) return { ok: false, message: b.error.issues[0]?.path[0] === "reason" ? "Say why, in 500 characters at most." : FAIL };
  const r = await call<TeamEvent[]>("POST", `/events/${id}/cancel-rest`, b.data);
  all(host);
  if (r.ok) return { ok: true, dates: r.data.length };
  const said = { ok: false as const, message: r.error.message, error: r.error.error };
  if (said.error !== "changed") return said;
  const now = await call<RestPreview>("GET", `/events/${id}/rest`);
  return now.ok ? { ...said, preview: now.data } : said;
}

// Add dates: the series' next ones, up to 12 coming up.
export async function addDates(host: unknown, seriesId: unknown): Promise<Said & { added?: { startsAt: string | null }[] }> {
  if (!isUuid(host) || !isUuid(seriesId)) return { ok: false, message: FAIL };
  const r = await call<EventRow[]>("POST", `/series/${seriesId}/more`);
  all(host);
  return r.ok ? { ok: true, added: r.data.map((e) => ({ startsAt: e.startsAt })) } : { ok: false, message: r.error.message, error: r.error.error };
}
