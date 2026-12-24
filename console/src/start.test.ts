import type { EventRequest } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { canSend, canSkip, cardOf, type Draft, draftOf, errorText, greeting, noteTime, requestBody, requestLine, sentLabel, viewOf, whyOff } from "./start.ts";

// Thu 24 Dec 2026, 4:20 PM in India.
const NOW = Date.parse("2026-12-24T16:20:00+05:30");

const req = (o: Partial<EventRequest> = {}): EventRequest => ({
  id: "r1",
  status: "open",
  note: null,
  host: { name: "Footlights", kind: "college-club", city: "Hyderabad", about: null },
  event: { title: "Freshers Open Mic", category: "comedy", startsAt: "2027-01-16T18:00:00+05:30", venue: null, paid: false, expectedSize: null },
  hostId: null,
  eventId: null,
  createdAt: "2026-12-20T09:00:00+05:30",
  updatedAt: "2026-12-24T11:05:00+05:30",
  decidedAt: null,
  ...o,
});

const draft = (o: Partial<Draft> = {}): Draft => ({
  name: "Footlights",
  kind: "college-club",
  city: "Hyderabad",
  about: "",
  skip: false,
  title: "Freshers Open Mic",
  category: "comedy",
  day: "2027-01-16",
  time: "18:00",
  venue: "",
  paid: false,
  size: "",
  ...o,
});

test("viewOf: each state picks its view", () => {
  assert.equal(viewOf(null), "start");
  assert.equal(viewOf(req({ status: "withdrawn" })), "start");
  assert.equal(viewOf(req({ status: "approved" })), "start");
  assert.equal(viewOf(req({ status: "open" })), "checking");
  assert.equal(viewOf(req({ status: "changes" })), "changes");
  assert.equal(viewOf(req({ status: "declined" })), "declined");
});

test("cardOf: a request hides Host on Orbit; its pills by view", () => {
  assert.equal(cardOf("start"), null); // Host on Orbit shows
  assert.equal(cardOf(viewOf(req({ status: "withdrawn" }))), null);
  const pills = (v: Parameters<typeof cardOf>[0]) => {
    const c = cardOf(v)!;
    return [c.open.label, ...(c.withdraw ? ["Withdraw"] : [])];
  };
  assert.deepEqual(pills("checking"), ["See request", "Withdraw"]);
  assert.deepEqual(pills("changes"), ["Edit request", "Withdraw"]);
  assert.deepEqual(pills("declined"), ["Start a new request"]);
  assert.equal(cardOf("declined")!.title, "Your last request");
  assert.deepEqual([cardOf("checking")!.word, cardOf("changes")!.word, cardOf("declined")!.word], ["Checking", "Changes asked", "Not approved"]);
});

test("requestLine: with and without an event, updatedAt while checking, createdAt after", () => {
  assert.equal(requestLine(req(), NOW), "College club · Freshers Open Mic, Sat 16 Jan · Sent today, 11:05 AM");
  assert.equal(requestLine(req({ event: null, host: { ...req().host, kind: "venue" } }), NOW), "Venue · Sent today, 11:05 AM");
  assert.equal(requestLine(req({ status: "changes" }), NOW), "College club · Freshers Open Mic, Sat 16 Jan · Sent Sun 20 Dec, 9 AM");
});

test("sentLabel and noteTime: today against an earlier day, across the India midnight", () => {
  const midnight = Date.parse("2026-12-24T00:10:00+05:30");
  assert.equal(sentLabel("2026-12-23T18:35:00Z", midnight), "Sent today, 12:05 AM"); // 00:05 on the 24th in India
  assert.equal(sentLabel("2026-12-23T18:25:00Z", midnight), "Sent Wed 23 Dec, 11:55 PM");
  assert.equal(noteTime("2026-12-24T14:40:00+05:30", NOW), "Orbit, today, 2:40 PM");
});

test("requestBody: every field the form has reaches the body", () => {
  assert.deepEqual(requestBody(draft({ about: "Open mics every month", venue: "Main hall", paid: true, size: "150" })), {
    host: { name: "Footlights", kind: "college-club", city: "Hyderabad", about: "Open mics every month" },
    event: { title: "Freshers Open Mic", category: "comedy", startsAt: "2027-01-16T18:00:00+05:30", venue: "Main hall", paid: true, expectedSize: 150 },
  });
});

test("requestBody: trimmed, blanks as none, India time, the contract's checks", () => {
  const b = requestBody(draft({ name: "  Footlights ", about: "  ", venue: " ", size: "" }))!;
  assert.equal(b.host.name, "Footlights");
  assert.equal(b.host.about, null);
  assert.equal(b.event!.venue, null);
  assert.equal(b.event!.expectedSize, null);
  assert.equal(b.event!.startsAt, "2027-01-16T18:00:00+05:30");
  assert.equal(requestBody(draft({ size: "150" }))!.event!.expectedSize, 150);
  assert.equal(requestBody(draft({ city: "Gotham" })), null);
  assert.equal(requestBody(draft({ category: "" })), null);
  assert.equal(requestBody(draft({ size: "0" })), null);
  assert.equal(requestBody(draft({ size: "1000001" })), null);
  assert.equal(requestBody(draft({ size: "1000000" }))!.event!.expectedSize, 1_000_000);
  assert.notEqual(requestBody(draft({ kind: "college", skip: true }))!.event, null); // a College can't skip: its event goes
  assert.equal(requestBody(draft({ kind: "college", skip: true, title: "" })), null);
  assert.equal(requestBody(draft({ kind: "college", title: "", category: "", day: "", time: "" })), null);
  assert.equal(requestBody(draft({ kind: "venue", skip: true, title: "" }))!.event, null);
  assert.equal(requestBody(null), null);
  assert.equal(requestBody("x"), null);
});

test("canSkip: Venue and Performer only", () => {
  assert.equal(canSkip("venue"), true);
  assert.equal(canSkip("performer"), true);
  assert.equal(canSkip("college"), false);
  assert.equal(canSkip(""), false);
});

test("whyOff and canSend: a past start, a size that isn't a number", () => {
  assert.equal(whyOff(draft(), NOW), null);
  assert.equal(canSend(draft(), NOW), true);
  const past = draft({ day: "2026-12-24", time: "16:00" });
  assert.equal(whyOff(past, NOW), "That time has passed. Pick a time that's still ahead.");
  assert.equal(canSend(past, NOW), false);
  assert.equal(whyOff(draft({ size: "12a" }), NOW), "People expected is a number, like 150.");
  assert.equal(whyOff(draft({ size: "0" }), NOW), "People expected is a number, like 150.");
  assert.equal(canSend(draft({ size: "12a" }), NOW), false);
  assert.equal(canSend(draft({ kind: "venue", skip: true, day: "2026-01-01" }), NOW), true);
});

test("draftOf: a request back in the form, or a blank one", () => {
  assert.deepEqual(draftOf(req({ event: { ...req().event!, venue: "Main auditorium", paid: true, expectedSize: 150 } })), draft({ venue: "Main auditorium", paid: true, size: "150" }));
  assert.equal(draftOf(null).city, "");
  assert.equal(draftOf(null).category, "");
  assert.equal(draftOf(null).paid, false);
  assert.equal(draftOf(null).skip, false);
  assert.equal(draftOf(req({ event: null, host: { ...req().host, kind: "venue" } })).skip, true);
});

test("errorText: each code in the table, else the API's message", () => {
  const t = (error: string) => errorText({ error, message: "API says" });
  assert.equal(t("invalid"), "Check what you typed and try again.");
  assert.equal(t("past"), "That time has passed. Pick a time that's still ahead.");
  assert.equal(t("requestOpen"), "You already have a request with Orbit. One at a time: edit or withdraw that one first.");
  assert.equal(t("notChanges"), "Orbit is already checking this request, so it can't be edited now.");
  assert.equal(t("tooMany"), "You can send five requests a day. Try again tomorrow.");
  assert.equal(t("offline"), "API says");
  assert.equal(t("server"), "API says");
});

test("greeting: the first word of the name", () => {
  assert.equal(greeting("Kabir Sen"), "Hi, Kabir");
  assert.equal(greeting("  "), "Hi");
  assert.equal(greeting(null), "Hi");
});
