import { test } from "node:test";
import assert from "node:assert/strict";
import { categories } from "./categories.ts";
import { AFTER_KEYS, AskVenue, detailsFor, venueUnits, EditAfter, EditEvent, EditEventDetails, EditTicketType, EventDetails, EventLanguages, formatLines, languagesLine, readLanguages, toggleLanguage, parseLines, EventCategory, EventRow, EventSlug, HostEvents, NewEvent, NewTicketType, Place, dayWindow, span, TeamEvent, TicketTypeFields } from "./events.ts";
import { TeamName } from "./bookings.ts";
import { DecideReport, NewReport, PHOTO_REPORT_REASONS, REPORT_REASON_LABELS, REPORT_REASONS, ReportReason } from "./reports.ts";

type S = { safeParse: (v: unknown) => { success: boolean } };
const ok = (s: S, v: unknown) => assert.equal(s.safeParse(v).success, true, JSON.stringify(v));
const bad = (s: S, v: unknown) => assert.equal(s.safeParse(v).success, false, JSON.stringify(v));

test("EventSlug takes lowercase words joined by single hyphens", () => {
  for (const s of ["abc", "stand-up-night-hyderabad-k3f9", "a".repeat(110)]) ok(EventSlug, s);
  for (const s of ["ab", "-abc", "abc-", "a--b", "Abc", "a_b", "a".repeat(111)]) bad(EventSlug, s);
});

test("EventCategory is every category slug and nothing else", () => {
  for (const c of categories) ok(EventCategory, c.slug);
  bad(EventCategory, "nightlife");
});

const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };

test("Place stays inside India and on the city list", () => {
  ok(Place, place);
  ok(Place, { ...place, placeId: "ChIJxyz" });
  ok(Place, { ...place, placeId: null });
  bad(Place, { ...place, placeId: "" });
  for (const p of [{ lat: 5.9 }, { lat: 37.6 }, { lng: 67.9 }, { lng: 97.6 }, { city: "Atlantis" }, { venue: "  " }]) bad(Place, { ...place, ...p });
  bad(Place, { ...place, lat: 78.4, lng: 17.4 }); // swapped
  bad(Place, { ...place, lat: 0, lng: 0 });
  // Typed by hand: no coordinates, or both, never one.
  ok(Place, { ...place, lat: null, lng: null });
  const { lat: _a, lng: _b, ...typed } = place;
  assert.deepEqual(Place.parse(typed), { ...typed, lat: null, lng: null });
  bad(Place, { ...place, lat: null });
});

test("NewEvent is a trimmed name", () => {
  assert.deepEqual(NewEvent.parse({ title: " Open mic " }), { title: "Open mic" });
  bad(NewEvent, { title: "   " });
  ok(NewEvent, { title: "x".repeat(120) });
  bad(NewEvent, { title: "x".repeat(121) });
  assert.deepEqual(NewEvent.parse({ title: "Open mic", category: "comedy" }), { title: "Open mic", category: "comedy" });
  bad(NewEvent, { title: "Open mic", category: "not-a-category" });
});

const t1 = "2026-12-01T18:00:00+05:30";
const t2 = "2026-12-01T21:00:00+05:30";

test("EditEvent refuses an empty change and an event that ends before it starts", () => {
  bad(EditEvent, {});
  assert.deepEqual(EditEvent.parse({ title: " Open mic " }), { title: "Open mic" });
  ok(EditEvent, { startsAt: t1 });
  ok(EditEvent, { endsAt: t2 });
  ok(EditEvent, { startsAt: t1, endsAt: t2 });
  bad(EditEvent, { startsAt: t2, endsAt: t1 });
  bad(EditEvent, { startsAt: t1, endsAt: t1 });
  // The same instant in two offsets is equal, so refused; a minute later is fine.
  bad(EditEvent, { startsAt: "2026-12-01T12:30:00Z", endsAt: "2026-12-01T18:00:00+05:30" });
  ok(EditEvent, { startsAt: "2026-12-01T12:30:00Z", endsAt: "2026-12-01T18:01:00+05:30" });
  bad(EditEvent, { startsAt: "2026-12-01T18:00:00" }); // no offset
  bad(EditEvent, { startsAt: "2026-12-01 18:00" });
  ok(EditEvent, { place: null, about: null });
  bad(EditEvent, { about: "x".repeat(5001) });
});

test("EditEvent keeps its text clean and its dates in range", () => {
  bad(EditEvent, { title: "a\u0000b" });
  bad(EditEvent, { faq: [{ q: "a\u0000b", a: "y" }] });
  bad(EditEvent, { terms: ["a\u0000b"] });
  bad(EditEvent, { about: "   " });
  ok(EditEvent, { about: null });
  for (const y of ["0000", "1999", "2101"]) bad(EditEvent, { startsAt: `${y}-06-01T10:00:00Z` });
  ok(EditEvent, { startsAt: "2026-06-01T10:00:00Z" });
  bad(EditEvent, { agenda: [{ at: "0000-06-01T10:00:00Z", item: "Doors" }] });
});

test("EditEvent can empty a draft, and checks zone, link, visibility and slug", () => {
  ok(EditEvent, { startsAt: null });
  ok(EditEvent, { endsAt: null, startsAt: t1 });
  ok(EditEvent, { category: null });
  ok(EditEvent, { timezone: "Asia/Kolkata" });
  bad(EditEvent, { timezone: "Mars/Olympus" });
  bad(EditEvent, { timezone: null });
  ok(EditEvent, { visibility: "link" });
  bad(EditEvent, { visibility: "private" });
  ok(EditEvent, { onlineLink: "https://meet.example.com/abc" });
  ok(EditEvent, { onlineLink: null, online: true });
  bad(EditEvent, { onlineLink: "http://meet.example.com/abc" });
  bad(EditEvent, { onlineLink: "https://meet.example.com/a\u0000b" });
  ok(EditEvent, { slug: "open-mic-k3f9ab" });
  bad(EditEvent, { slug: "Open Mic" });
});

test("EditEvent caps agenda, faq and terms", () => {
  const a = { at: t1, item: "Doors" };
  const f = { q: "Parking?", a: "Yes" };
  ok(EditEvent, { agenda: Array(30).fill(a) });
  bad(EditEvent, { agenda: Array(31).fill(a) });
  bad(EditEvent, { agenda: [{ at: "6pm", item: "Doors" }] });
  ok(EditEvent, { faq: Array(20).fill(f) });
  bad(EditEvent, { faq: Array(21).fill(f) });
  bad(EditEvent, { faq: [{ q: "x".repeat(201), a: "y" }] });
  ok(EditEvent, { terms: Array(20).fill("No refunds") });
  bad(EditEvent, { terms: Array(21).fill("x") });
  bad(EditEvent, { terms: ["x".repeat(501)] });
  bad(EditEvent, { terms: [""] });
});

const ticket = { name: "General", pricePaise: 49900, quantity: 100, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, team: false };

test("TicketTypeFields prices in whole paise: free, or Rs 1 up to the sanity cap", () => {
  for (const p of [0, 100, 100_000_000]) ok(TicketTypeFields, { ...ticket, pricePaise: p });
  for (const p of [50, 99.5, -100, 100_000_001]) bad(TicketTypeFields, { ...ticket, pricePaise: p });
  // The rules survive .partial() on an edit.
  for (const p of [50, 150.5]) bad(EditTicketType, { pricePaise: p });
  ok(EditTicketType, { pricePaise: 150 });
});

test("TicketTypeFields text, quantity, limit and sales window", () => {
  bad(TicketTypeFields, { ...ticket, name: "a\u0000b" });
  bad(TicketTypeFields, { ...ticket, note: "   " });
  ok(TicketTypeFields, { ...ticket, quantity: null });
  for (const q of [0, 1.5, 100_001]) bad(TicketTypeFields, { ...ticket, quantity: q });
  for (const l of [0, 11, 2.5]) bad(TicketTypeFields, { ...ticket, perPersonLimit: l });
  ok(NewTicketType, { ...ticket, salesStartAt: t1, salesEndAt: t2 });
  ok(NewTicketType, { ...ticket, salesEndAt: t2 });
  bad(NewTicketType, { ...ticket, salesStartAt: t2, salesEndAt: t1 });
  bad(NewTicketType, { ...ticket, salesStartAt: t1, salesEndAt: t1 });
  bad(NewTicketType, { ...ticket, salesEndAt: "2101-01-01T00:00:00Z" });
  bad(NewTicketType, { ...ticket, salesEndAt: "0000-01-01T00:00:00Z" });
  bad(EditTicketType, {});
  ok(EditTicketType, { note: "One ticket covers four people" });
  bad(EditTicketType, { salesStartAt: t2, salesEndAt: t1 });
});

test("NewTicketType needs only a name and a price", () => {
  assert.deepEqual(NewTicketType.parse({ name: "General", pricePaise: 0 }), {
    name: "General",
    pricePaise: 0,
    quantity: null,
    salesStartAt: null,
    salesEndAt: null,
    note: null,
    perPersonLimit: 10, team: false,
  });
  bad(NewTicketType, { name: "General" });
  bad(NewTicketType, { pricePaise: 0 });
  // An edit never fills in what it didn't mention.
  assert.deepEqual(EditTicketType.parse({ note: "Hi" }), { note: "Hi" });
});

const id = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";
const iso = "2026-12-01T12:00:00.000Z";
const eventRow = { id, slug: "night-k3f9ab", status: "draft", visibility: "public", title: "Night", category: null, startsAt: null, endsAt: null, timezone: "Asia/Kolkata", area: null, city: null, online: false, sold: 0, checkedIn: 0, capacity: null, refundsOpen: 0,
  picture: null, venue: null, publishedAt: null, updatedAt: iso, pricePaise: null, salesStartAt: null, salesEndAt: null, missing: ["poster", "when"] };
const teamEvent = {
  ...eventRow, hostId: id, place: null, onlineLink: null, about: null, agenda: [], faq: [], terms: [], vibes: [], details: {}, inRoom: false, minAge: null,
  poster: null, wide: null, wideEdge: null, tone: null, publishedAt: null, cancelledAt: null, cancelReason: null, saved: null, createdAt: iso, updatedAt: iso,
};

test("TeamEvent, EventRow and HostEvents are what the API answers", () => {
  ok(TeamEvent, teamEvent);
  ok(TeamEvent, { ...teamEvent, place: { ...place, placeId: null }, agenda: [{ at: iso, item: "Doors" }], startsAt: iso });
  bad(TeamEvent, { ...teamEvent, status: "live" });
  bad(TeamEvent, { ...teamEvent, title: undefined });
  assert.equal(TeamEvent.parse(teamEvent).venueAsk, null); // older responses parse without it
  const ask = { id, venueHostId: id, venueName: "Kickoff Arena", address: "Plot 9", units: [{ id: `${id}:1`, name: "Pitch 1" }], startsAt: iso, endsAt: iso, note: null, status: "held", askedAt: iso, answeredAt: iso };
  ok(TeamEvent, { ...teamEvent, venueAsk: ask });
  bad(TeamEvent, { ...teamEvent, venueAsk: { ...ask, status: "maybe" } });
  ok(EventRow, eventRow);
  assert.deepEqual(EventRow.parse(eventRow).soldDays, []); // older responses parse without it
  ok(EventRow, { ...eventRow, soldDays: [0, 0, 0, 0, 0, 0, 0, 0, 1, 2] });
  bad(EventRow, { ...eventRow, soldDays: ["1"] });
  ok(EventRow, { ...eventRow, capacity: 40 });
  bad(EventRow, { ...eventRow, capacity: undefined });
  bad(EventRow, { ...eventRow, capacity: "40" });
  bad(EventRow, { ...eventRow, visibility: "secret" });
  bad(EventRow, { ...eventRow, missing: ["price"] });
  bad(EventRow, { ...eventRow, picture: undefined });
  ok(HostEvents, { drafts: [eventRow], upcoming: [], past: [] });
  bad(HostEvents, { drafts: [], upcoming: [] });
});

test("span: today, week and the weekend in India time", () => {
  const ist = (s: string) => Date.parse(`${s}+05:30`);
  const day = 86_400_000;
  const sat0 = ist("2026-12-05T00:00:00"), sun10 = ist("2026-12-06T10:00:00"), mon0 = ist("2026-12-07T00:00:00");
  // A Thursday: the weekend is Saturday and Sunday whole.
  assert.deepEqual(span("weekend", ist("2026-12-03T12:00:00")), [sat0, mon0]);
  // Saturday 00:00 exactly: from that moment to Monday 00:00.
  assert.deepEqual(span("weekend", sat0), [sat0, mon0]);
  // Sunday: what's left of it.
  assert.deepEqual(span("weekend", sun10), [sun10, mon0]);
  // Just before India's midnight it is still Friday, so the weekend is ahead.
  assert.deepEqual(span("weekend", sat0 - 1), [sat0, mon0]);
  assert.deepEqual(span("today", ist("2026-12-03T12:00:00")), [ist("2026-12-03T12:00:00"), ist("2026-12-04T00:00:00")]);
  assert.deepEqual(span("week", sun10), [sun10, sun10 + 7 * day]);
});

test("EventDetails: team sizes in order, weights adding to 100, lists capped", () => {
  ok(EventDetails, {});
  ok(EventDetails, { teamMin: 2, teamMax: 4 });
  ok(EventDetails, { teamMin: 3, teamMax: 3 });
  bad(EventDetails, { teamMin: 5, teamMax: 4 });
  for (const n of [0, 11, 2.5]) bad(EventDetails, { teamMin: n });
  ok(EventDetails, { criteria: [{ name: "Idea", weight: 60 }, { name: "Build", weight: 40 }] });
  bad(EventDetails, { criteria: [{ name: "Idea", weight: 60 }, { name: "Build", weight: 30 }] });
  ok(EventDetails, { criteria: [] });
  bad(EventDetails, { rounds: [1, 2, 3, 4].map((i) => ({ name: `R${i}`, when: "Day 1" })) });
  bad(EventDetails, { highlights: Array(7).fill("x") });
  bad(EventDetails, { festType: "Rave" });
  ok(EventDetails, { festType: "Music festival", highlights: ["Bands"] });
  ok(EventDetails, { festType: "Festival night" });
  ok(EditEvent, { inRoom: true, minAge: 18, details: { language: "Hindi" } });
  bad(EditEvent, { minAge: 16 });
  ok(EditEventDetails, { minAge: null });
  bad(EditEventDetails, {});
});

test("detailsFor keeps only the category's keys", () => {
  const all: EventDetails = { language: "Hindi", style: "Blues", teamMin: 1, festType: "Food festival", highlights: ["Food"] };
  assert.deepEqual(detailsFor("comedy", { ...all, seating: "Floor" }), { seating: "Floor" });
  assert.deepEqual(detailsFor("fests", all), { festType: "Food festival", highlights: ["Food"] });
  assert.deepEqual(detailsFor("meetups", all), {});
  assert.deepEqual(detailsFor(null, all), {});
});

test("parseLines and formatLines go both ways", () => {
  const rows: [string, string][] = [["AI", "Build with models"], ["Open", "Anything | at all"]];
  assert.deepEqual(parseLines(formatLines(rows)), rows);
  assert.deepEqual(parseLines("  Idea |40 \n\n Build\n"), [["Idea", "40"], ["Build", ""]]);
});

test("a venue ask names units as `<stationId>:<n>`", () => {
  const sid = "6f1c2a4e-1b2c-4d5e-8f90-1a2b3c4d5e6f";
  assert.deepEqual(venueUnits({ id: sid, name: "5-a-side football", unit: "pitch", count: 2 }).map((u) => u.name), ["Pitch 1", "Pitch 2"]);
  assert.deepEqual(venueUnits({ id: sid, name: "Box cricket", unit: "box", count: 1 }), [{ id: `${sid}:1`, name: "Box cricket" }]);
  ok(AskVenue, { venueHostId: sid, unitIds: [`${sid}:1`, `${sid}:2`], note: "Gates at 5:45" });
  bad(AskVenue, { venueHostId: sid, unitIds: [] });
  bad(AskVenue, { venueHostId: sid, unitIds: [`${sid}:0`] });
  bad(AskVenue, { venueHostId: sid, unitIds: [sid] });
});

test("languages: each once and in order, No words alone, a line, a tap, and what an older app typed", () => {
  assert.deepEqual(EventLanguages.parse(["english", "telugu", "telugu"]), ["telugu", "english"]);
  assert.deepEqual(EventLanguages.parse([]), []);
  for (const b of [["none", "hindi"], ["tamil"], "hindi"]) assert.equal(EventLanguages.safeParse(b).success, false);
  assert.deepEqual([["telugu"], ["telugu", "english"], ["telugu", "hindi", "english"], ["none"], []].map((l) => languagesLine(l as never)), ["Telugu", "Telugu and English", "Telugu, Hindi and English", "No words", ""]);
  assert.deepEqual([toggleLanguage(["hindi"], "telugu"), toggleLanguage(["hindi"], "none"), toggleLanguage(["none"], "urdu"), toggleLanguage(["urdu"], "urdu")], [["telugu", "hindi"], ["none"], ["urdu"], []]);
  assert.deepEqual([readLanguages("Hindi and english"), readLanguages("Tamil"), readLanguages("Hinglish")], [["hindi", "english"], [], []]);
});

test("TeamName: a letter or a number in it, 40 characters at most, nothing that hides or turns text round", () => {
  for (const n of ["Nova", " 404 ", "నోవా", "Team 7-B", "x".repeat(40)]) ok(TeamName, n);
  for (const n of ["", "  ", "!!!", "x".repeat(41), "No\u202eva", "No\nva", 5]) bad(TeamName, n);
  assert.equal(TeamName.parse(" Nova "), "Nova");
  assert.equal(TeamName.parse("Cafe\u0301  \u00a0X"), "Caf\u00e9 X"); // looks the same, is the same
});

test("After the show: which kinds take what, and the limits on it", () => {
  assert.deepEqual(categories.filter((c) => AFTER_KEYS[c.slug]).map((c) => [c.slug, AFTER_KEYS[c.slug]]), [
    ["jams", ["setlist"]], ["fests", ["setlist", "winners"]], ["gaming", ["winners"]], ["sports", ["winners"]], ["run-clubs", ["winners"]], ["events", ["setlist"]],
  ]);
  const win = { place: "1st", name: "Nova" };
  for (const b of [{ setlist: [] }, { setlist: Array(40).fill("x".repeat(120)) }, { winners: Array(10).fill({ place: "p".repeat(30), name: "n".repeat(60) }) }, { nextEventId: null }]) ok(EditAfter, b);
  for (const b of [{}, { setlist: Array(41).fill("x") }, { setlist: ["x".repeat(121)] }, { setlist: [" "] }, { winners: Array(11).fill(win) }, { winners: [{ ...win, place: "" }] }, { winners: [{ ...win, name: "n".repeat(61) }] }, { nextEventId: "x" }]) bad(EditAfter, b);
  assert.deepEqual(EditAfter.parse({ winners: [{ ...win, project: "typed", link: "https://x" }] }).winners, [win]); // EVENT31's alone
});

test("a photo's report: from its event only, and two reasons of its own; every reason has a label", () => {
  const eventId = "0b8f6f0e-1111-4111-8111-111111111111", photoId = "0b8f6f0e-2222-4222-8222-222222222222";
  for (const reason of PHOTO_REPORT_REASONS) ok(NewReport, { eventId, photoId, reason });
  for (const reason of REPORT_REASONS) ok(NewReport, { eventId, reason });
  for (const reason of ["inPhoto", "under18"]) bad(NewReport, { eventId, reason });
  for (const b of [{ photoId }, { hostId: eventId, photoId }, { eventId, photoId, memberId: photoId }]) bad(NewReport, { ...b, reason: "spam" });
  for (const b of [{}, { photo: "remove" }, { photo: "keep", seen: [...PHOTO_REPORT_REASONS] }]) ok(DecideReport, b);
  for (const b of [{ photo: "hide" }, { photo: "keep", seen: ["boring"] }]) bad(DecideReport, b);
  assert.equal(REPORT_REASONS.length, 6); // the pickers for events, hosts and people
  assert.deepEqual(Object.keys(REPORT_REASON_LABELS).sort(), [...ReportReason.options].sort());
});

test("dayWindow: one India day, what's left of it, and only real dates", () => {
  const ist = (s: string) => Date.parse(`${s}+05:30`);
  const sat = [ist("2027-01-02T00:00:00"), ist("2027-01-03T00:00:00")];
  // 1 am on Saturday in India is still Friday in UTC: Saturday has begun all the same.
  const early = ist("2027-01-02T01:00:00");
  assert.deepEqual(dayWindow("2027-01-02", early), [early, sat[1]]);
  assert.deepEqual(dayWindow("2027-01-02", ist("2027-01-01T18:00:00")), sat);
  const [from, to] = dayWindow("2027-01-01", early)!;
  assert.ok(from >= to); // gone by
  for (const bad of ["2027-02-30", "2027-13-01", "2027-1-2", "2027-01-02T00:00", "+010000-01-01", "+010000-01", "-000001-01", "tomorrow", ""]) assert.equal(dayWindow(bad, early), null, bad);
  assert.ok(dayWindow("2028-02-29", early));
});
