// The Console for someone on no host yet, and the request to host (WEB24, plan F42 B47; docs/context/web24-console-no-host.md,
// boards NoHost.dc.html, NoHostChecking, NoHostChanges, HostRequest). Event Partner's rules and words where the board is
// silent (host/src/launch/request.ts), the contract's schemas for what may be sent. Pure, so it's tested without a browser.
import { type ApiError, categories, type EventRequest, fromBox, HOST_KINDS, indiaDay, NewEventRequest, toBox } from "@orbit/contract";
import { clock, istDay, when } from "./home.ts";

// ---------- /start ----------
// null, withdrawn or approved: Host on Orbit. open: Checking. changes and declined show Orbit's note.
export type View = "start" | "checking" | "changes" | "declined";
export const viewOf = (r: Pick<EventRequest, "status"> | null): View =>
  !r || r.status === "withdrawn" || r.status === "approved" ? "start" : r.status === "open" ? "checking" : r.status;

// The request's heading, the dot and word beside its name, the pill that opens it (beside Orbit's note at changes) and
// whether it can be withdrawn. None for start.
export type Dot = "ring" | "warn" | "grey";
export type Card = { title: string; word: string; dot: Dot; open: { label: string; href: string }; withdraw: boolean };
export function cardOf(view: View): Card | null {
  const edit = "/start/request";
  if (view === "checking") return { title: "Your request", word: "Checking", dot: "ring", open: { label: "See request", href: edit }, withdraw: true };
  if (view === "changes") return { title: "Your request", word: "Changes asked", dot: "warn", open: { label: "Edit request", href: edit }, withdraw: true };
  if (view === "declined") return { title: "Your last request", word: "Not approved", dot: "grey", open: { label: "Start a new request", href: edit }, withdraw: false };
  return null;
}

const KIND_LABEL: Record<string, string> = HOST_KINDS;
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;

// "today, 11:05 AM", or "Thu 10 Dec, 11:05 AM" on an earlier India day.
const at = (iso: string, now: number) => (istDay(Date.parse(iso)) === istDay(now) ? `today, ${clock(iso)}` : when(iso));
export const sentLabel = (iso: string, now: number) => `Sent ${at(iso, now)}`;
export const noteTime = (iso: string, now: number) => `Orbit, ${at(iso, now)}`;

// "College club · Freshers Open Mic, Sat 16 Jan · Sent today, 11:05 AM". While Checking, its last send (a re-send moves
// updatedAt); after Orbit's answer, when it was first sent.
export function requestLine(r: Pick<EventRequest, "status" | "host" | "event" | "createdAt" | "updatedAt">, now: number) {
  const sent = sentLabel(r.status === "open" ? r.updatedAt : r.createdAt, now);
  const event = r.event ? `${r.event.title}, ${indiaDay(r.event.startsAt)}` : null;
  return [kindLabel(r.host.kind), event, sent].filter(Boolean).join(" · ");
}

// "Hi, Kabir": the first word of the name.
export const greeting = (name: string | null | undefined) => {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first ? `Hi, ${first}` : "Hi";
};

// ---------- The request ----------
// What the form holds, as typed. `skip`: a Venue or Performer chose "Skip, no event yet". Day and time are the boxes'
// own values (YYYY-MM-DD, HH:MM), India time.
export type Draft = {
  name: string;
  kind: string;
  city: string;
  about: string;
  skip: boolean;
  title: string;
  category: string;
  day: string;
  time: string;
  venue: string;
  paid: boolean;
  size: string;
};

export const KINDS = Object.entries(HOST_KINDS);
export const CATEGORIES = categories.map((c) => [c.slug, c.label] as const);

// A request Orbit asked changes on, back in the form; anything else starts blank (City empty, Free, no category).
export function draftOf(r: Pick<EventRequest, "host" | "event"> | null): Draft {
  const box = toBox(r?.event?.startsAt);
  return {
    name: r?.host.name ?? "",
    kind: r?.host.kind ?? "",
    city: r?.host.city ?? "",
    about: r?.host.about ?? "",
    skip: !!r && r.event === null,
    title: r?.event?.title ?? "",
    category: r?.event?.category ?? "",
    day: box.slice(0, 10),
    time: box.slice(11, 16),
    venue: r?.event?.venue ?? "",
    paid: r?.event?.paid ?? false,
    size: r?.event?.expectedSize ? String(r.event.expectedSize) : "",
  };
}

// Only kinds the contract lets come without an event (Venue and Performer).
export const canSkip = (kind: string) => NewEventRequest.safeParse({ host: { name: "x", kind, city: "Hyderabad" }, event: null }).success;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const orNull = (v: unknown) => str(v) || null;
// People expected as typed: blank is none; anything but plain digits fails the contract.
const sizeOf = (v: unknown) => (!str(v) ? null : /^\d+$/.test(str(v)) ? Number(str(v)) : NaN);
const startOf = (d: Record<string, unknown>) => (str(d.day) && str(d.time) ? fromBox(`${str(d.day)}T${str(d.time)}`) : undefined);

// POST /event-requests or PATCH /me/event-request, from a draft (or whatever the browser sent): trimmed, blanks as none,
// the day and time as India time, then the contract's own schema. Null when it wouldn't pass.
export function requestBody(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const d = input as Record<string, unknown>;
  const kind = str(d.kind);
  const event =
    d.skip === true && canSkip(kind)
      ? null
      : { title: str(d.title), category: str(d.category), startsAt: startOf(d), venue: orNull(d.venue), paid: d.paid === true, expectedSize: sizeOf(d.size) };
  const b = NewEventRequest.safeParse({ host: { name: str(d.name), kind, city: str(d.city), about: orNull(d.about) }, event });
  return b.success ? b.data : null;
}

export const SIZE = "People expected is a number, like 150.";
export const PAST = "That time has passed. Pick a time that's still ahead.";
export const CITY = "Pick a city from the list";

// Why Send request is off, when a typed answer is wrong rather than missing.
export function whyOff(d: Draft, now: number): string | null {
  if (d.skip && canSkip(d.kind)) return null;
  const n = sizeOf(d.size);
  if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 1_000_000)) return SIZE;
  const start = startOf(d);
  if (start && Date.parse(start) <= now) return PAST;
  return null;
}

// Send request goes once the contract takes it and the start is still ahead (the API refuses a past one).
export function canSend(d: Draft, now: number) {
  const b = requestBody(d);
  return !!b && (!b.event || Date.parse(b.event.startsAt) > now);
}

// The Day box's earliest: today in India.
export const todayIst = (now: number) => toBox(new Date(now).toISOString()).slice(0, 10);

// A request Orbit is checking, as rows (See request is read-only: PATCH takes it only at changes).
export function rowsOf(r: Pick<EventRequest, "host" | "event">): [string, string][] {
  const rows: [string, string][] = [
    ["Name", r.host.name],
    ["Kind", kindLabel(r.host.kind)],
    ["City", r.host.city],
  ];
  if (r.host.about) rows.push(["About", r.host.about]);
  const e = r.event;
  if (!e) return [...rows, ["First event", "None yet"]];
  rows.push(["Event", e.title], ["Category", categories.find((c) => c.slug === e.category)?.label ?? e.category], ["Starts", when(e.startsAt)]);
  if (e.venue) rows.push(["Where", e.venue]);
  rows.push(["Tickets", e.paid ? "Paid" : "Free"]);
  if (e.expectedSize) rows.push(["People expected", e.expectedSize.toLocaleString("en-IN")]);
  return rows;
}

// The API's refusals in Event Partner's words.
export function errorText(e: Pick<ApiError, "error" | "message">) {
  if (e.error === "invalid") return "Check what you typed and try again.";
  if (e.error === "past") return PAST;
  if (e.error === "requestOpen") return "You already have a request with Orbit. One at a time: edit or withdraw that one first.";
  if (e.error === "notChanges") return "Orbit is already checking this request, so it can't be edited now.";
  if (e.error === "tooMany") return "You can send five requests a day. Try again tomorrow.";
  return e.message;
}
