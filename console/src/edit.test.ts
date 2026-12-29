import { EditQuestions, type EventRow, type EventStats, type HostCard, Repeat, type RestPreview, type Series, type TeamAct, type TeamCoupon, type TeamEvent, type TeamQuestion, type VenueAsk } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actsBody, addedLine, applyQuestion, askedCount, bodyOf, canAddDates, canCancel, cancelledEarnings, cancelledLine, cancelRows, changeOf, checklist, codeOf, copyWhen, couponLater, couponNo, couponRow, cutoffLine, detailsOf, editKeys,
  formOf, laterDates, listedQuestions, picksTickets, questionBody, questionChange, questionDraft, questionRow, leadProblem, moveStep, NEEDS_DATE, ONE_DATE, openCoupon, pickable, placeHalf, publishedLine, reasonOk, repeatBody, repeatDirty, repeatOf,
  repeatPreview, restBefore, restMoveStep, restRows, restSaw, saveProblem, seriesMade, startsOf, ticketRow,
} from "./edit.ts";
import { paiseOf, ticketBody, ticketDraft } from "./event.ts";

// India time, as an instant. Now is Wed 23 Dec, noon.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-23T12:00");

const ev = (o: Partial<TeamEvent> = {}): TeamEvent => ({
  id: "e1", hostId: "h1", slug: "sunday-jam", status: "draft", visibility: "public", title: "Sunday Jam", category: "jams",
  startsAt: iso("2026-12-27T18:00"), endsAt: iso("2026-12-27T21:00"), movedFrom: null, timezone: "Asia/Kolkata",
  place: { venue: "Blue Door Café", address: "Road 36", area: "Jubilee Hills", city: "Hyderabad", lat: null, lng: null, placeId: null },
  online: false, onlineLink: null, about: null, agenda: [], faq: [], terms: [], vibes: [], details: {}, inRoom: false, minAge: null, languages: [],
  poster: "/media/p.webp", wide: null, wideEdge: null, tone: null, publishedAt: null, cancelledAt: null, cancelReason: null, saved: null,
  venueAsk: null, series: null, createdAt: iso("2026-12-20T10:00"), updatedAt: iso("2026-12-20T10:00"), ...o,
});
const ask = (o: Partial<VenueAsk> = {}): VenueAsk => ({
  id: "a1", venueHostId: "v1", venueName: "Kickoff Arena", address: "Road 1", units: [{ id: "s1:1", name: "Pitch 1" }, { id: "s1:2", name: "Pitch 2" }],
  startsAt: iso("2026-12-27T06:00"), endsAt: iso("2026-12-27T08:00"), note: null, status: "asked", askedAt: iso("2026-12-23T10:00"), answeredAt: null, ...o,
});
const tickets = [{ name: "General", pricePaise: 19_900 }, { name: "Student", pricePaise: 0 }];

test("checklist: none missing is five done and Ready; each value turns its own row", () => {
  const all = checklist(ev(), [], tickets, NOW);
  assert.equal(all.head, "Ready to go out");
  assert.deepEqual(all.rows.map((r) => [r.label, r.done, r.note]), [
    ["Category", true, "Jams"],
    ["When", true, "Sun 27 Dec, 6 to 9 PM"],
    ["Where", true, "Blue Door Café, Jubilee Hills"],
    ["Poster", true, "Added"],
    ["Tickets", true, "General · ₹199, Student · Free"],
  ]);
  const byKey = { category: "Category", when: "When", where: "Where", poster: "Poster", tickets: "Tickets" } as const;
  for (const [m, label] of Object.entries(byKey)) {
    const c = checklist(ev(), [m as keyof typeof byKey], tickets, NOW);
    assert.equal(c.head, "Before it can go out");
    assert.deepEqual(c.rows.filter((r) => !r.done).map((r) => r.label), [label], m);
  }
  const notes = checklist(ev(), ["category", "when", "where", "poster", "tickets"], [], NOW).rows.map((r) => r.note);
  assert.deepEqual(notes, ["Pick a category.", "Pick a day and time.", "Add a place.", "Add a 3:4 poster.", "Add at least one ticket type."]);
  // The rows go by `missing`, not by the event: a poster on the event but in `missing` is still needed.
  assert.equal(checklist(ev(), ["poster"], tickets, NOW).rows[3].done, false);
  assert.equal(checklist(ev({ poster: null }), [], tickets, NOW).rows[3].done, true);
});

test("checklist: venue turns Where by the ask; a date gone says so", () => {
  const where = (a: VenueAsk) => checklist(ev({ venueAsk: a }), ["venue"], tickets, NOW).rows[2];
  assert.deepEqual([where(ask()).done, where(ask()).note], [false, "Waiting for Kickoff Arena"]);
  assert.equal(where(ask({ status: "declined" })).note, "Kickoff Arena said no");
  assert.equal(where(ask({ status: "withdrawn" })).note, "Ask Kickoff Arena to hold it.");
  const held = checklist(ev({ venueAsk: ask({ status: "held" }), place: { ...ev().place!, venue: "Kickoff Arena" } }), [], tickets, NOW).rows[2];
  assert.deepEqual([held.done, held.note], [true, "Kickoff Arena, holding pitch 1 and pitch 2"]);
  const gone = ev({ startsAt: iso("2026-12-01T18:00"), endsAt: iso("2026-12-01T21:00") });
  assert.equal(checklist(gone, ["when"], tickets, NOW).rows[1].note, "The date has passed. Pick a new one.");
});

test("bodyOf: only what changed", () => {
  const e = ev();
  const was = formOf(e);
  assert.deepEqual(was.day, "2026-12-27");
  assert.deepEqual(was.time, "18:00");
  assert.equal(was.minutes, 180);
  assert.deepEqual(bodyOf(was, was), {});
  assert.deepEqual(bodyOf({ ...was, title: "Sunday Jam Live " }, was), { title: "Sunday Jam Live" });
  // A new day moves the end with it.
  assert.deepEqual(bodyOf({ ...was, day: "2026-12-28" }, was), { startsAt: "2026-12-28T18:00:00+05:30", endsAt: iso("2026-12-28T21:00") });
  // The same instant written +05:30 isn't a change.
  assert.deepEqual(bodyOf({ ...was, day: "2026-12-27", time: "18:00" }, { ...was }), {});
  // Half a place: placeHalf, and Save says so.
  const half = { ...was, address: "" };
  assert.ok(placeHalf(half));
  assert.equal(saveProblem(half, was), "Add the venue, address, area and city, or none of them.");
  assert.deepEqual(bodyOf({ ...was, venue: "", address: "", area: "", city: "" }, was), { place: null });
  // A 90-minute event keeps its end unless a pill is picked or the start moves.
  const ninety = formOf(ev({ endsAt: iso("2026-12-27T19:30") }));
  assert.equal(ninety.minutes, 90);
  assert.deepEqual(bodyOf({ ...ninety, about: "Bring a guitar" }, ninety), { about: "Bring a guitar" });
  assert.deepEqual(bodyOf({ ...ninety, minutes: 120 }, ninety), { endsAt: iso("2026-12-27T20:00") });
  // How long picked with no day: nothing to end, nothing sent.
  const none = formOf(ev({ startsAt: null, endsAt: null }));
  assert.deepEqual(bodyOf({ ...none, minutes: 120 }, none), {});
});

test("startsOf: a five-digit year or a broken box is no start, and Save says so", () => {
  const was = formOf(ev());
  assert.equal(startsOf({ day: "20261-12-27", time: "18:00" }), null);
  assert.equal(startsOf({ day: "2026-12-27", time: "1800" }), null);
  assert.equal(startsOf({ day: "2026-13-45", time: "18:00" }), null);
  assert.equal(startsOf({ day: "2026-12-27", time: "18:00" }), "2026-12-27T18:00:00+05:30");
  // bodyOf runs on every render: it mustn't throw.
  assert.doesNotThrow(() => bodyOf({ ...was, day: "20261-12-27" }, was));
  assert.equal(saveProblem({ ...was, day: "20261-12-27" }, was), "Pick a date between 2000 and 2100.");
  assert.equal(saveProblem({ ...was, day: "2101-01-01" }, was), "Pick a date between 2000 and 2100.");
});

test("bodyOf: the place compared trimmed; the stored coordinates go while venue and address stay", () => {
  const geo = { lat: 17.43, lng: 78.41, placeId: "ChIJ" };
  const e = ev({ place: { ...ev().place!, ...geo } });
  const was = formOf(e);
  assert.deepEqual(bodyOf({ ...was, venue: "Blue Door Café ", city: " Hyderabad" }, was), {});
  assert.deepEqual(bodyOf({ ...was, area: "Banjara Hills" }, was), {
    place: { venue: "Blue Door Café", address: "Road 36", area: "Banjara Hills", city: "Hyderabad", ...geo },
  });
  // A new venue or address: typed by hand, no coordinates.
  assert.deepEqual(bodyOf({ ...was, address: "Road 45" }, was), { place: { venue: "Blue Door Café", address: "Road 45", area: "Jubilee Hills", city: "Hyderabad" } });
  assert.equal(saveProblem({ ...was, area: "Banjara Hills" }, was), null);
});

test("saveProblem: the form's own words", () => {
  const was = formOf(ev());
  assert.equal(saveProblem({ ...was, title: " " }, was), "Add a name.");
  assert.equal(saveProblem({ ...was, time: "" }, was), "Pick a day and a time.");
  assert.equal(saveProblem({ ...was, city: "Gotham" }, was), "Pick a city from the list.");
  const none = formOf(ev({ startsAt: null, endsAt: null }));
  assert.equal(saveProblem({ ...none, day: "2026-12-30", time: "19:00" }, none), "Pick how long it lasts.");
  assert.equal(saveProblem({ ...none, day: "2026-12-30", time: "19:00", minutes: 120 }, none), null);
});

test("detailsOf: the category's own keys only; the contract's line for weights", () => {
  const f = { ...formOf(ev()), style: "Acoustic", bring: "A guitar", onSite: "A cajon", seating: "Floor" };
  assert.deepEqual(detailsOf(f), { style: "Acoustic", bring: "A guitar", onSite: "A cajon" });
  assert.deepEqual(detailsOf({ ...f, category: "meetups" }), {});
  const hack = { ...formOf(ev({ category: "hackathons" })), criteria: "Idea | 40\nBuild | 50" };
  assert.equal(saveProblem(hack, formOf(ev({ category: "hackathons" }))), "The weights must add up to 100");
});

test("languages: added, No words and cleared are sent on any category; unchanged, or an older API without them, sends nothing", () => {
  const none = formOf(ev({ languages: undefined }));
  assert.deepEqual(none.languages, []);
  assert.deepEqual(bodyOf(none, none), {});
  const two = formOf(ev({ languages: ["telugu", "english"] }));
  assert.deepEqual(bodyOf({ ...two, languages: ["telugu", "english"] }, two), {});
  assert.deepEqual(bodyOf({ ...none, languages: ["urdu"] }, none), { languages: ["urdu"] });
  assert.deepEqual(bodyOf({ ...two, languages: ["none"] }, two), { languages: ["none"] });
  assert.deepEqual(bodyOf({ ...two, languages: [] }, two), { languages: [] });
  assert.equal(saveProblem({ ...two, languages: [] }, two), null);
});

test("Tickets reuse event.ts: paiseOf, ticketBody; the row's words", () => {
  assert.equal(paiseOf("0"), 0);
  assert.equal(paiseOf("199"), 19_900);
  assert.equal(paiseOf("abc"), null);
  assert.equal(paiseOf("10000001"), null);
  assert.deepEqual(ticketBody({ ...ticketDraft(), name: "General", price: "", per: "10" }), { why: "Say a price, or 0 for free." });
  assert.deepEqual(ticketRow({ name: "General", pricePaise: 19_900, quantity: 60, perPersonLimit: 10 }), { title: "General · ₹199", line: "60 tickets · up to 10 a booking" });
  assert.equal(ticketRow({ name: "Free", pricePaise: 0, quantity: null, perPersonLimit: 4 }).line, "No limit · up to 4 a booking");
  const team = { name: "Team", pricePaise: 20_000, quantity: 40, perPersonLimit: 10, team: true };
  assert.equal(ticketRow(team, { min: 2, max: 4 }).line, "40 tickets · Team of 2 to 4");
  assert.equal(ticketRow(team, null).line, "40 tickets · up to 10 a booking"); // no longer a hackathon
});

// 18 General tickets at ₹199 on 5% + 0%: ₹9.95 fee each, ₹208.95 a ticket; earned 18 × ₹199.
const paid = (o: Partial<EventStats["paid"]> = {}): EventStats["paid"] => ({
  tickets: 18, pricesPaise: 358_200, buyerFeesPaise: 17_910, backPaise: 376_110, earningsPaise: 358_200, chargePaise: 17_910, earningsAfterPaise: -17_910, ...o,
});
const paise = (v: string) => (v.startsWith("−") ? -1 : 1) * Math.round(Number(v.replace(/[−₹,]/g, "")) * 100);

test("cancelRows: each group's rows sum to its total; the fee group from earnings", () => {
  const r = cancelRows(paid(), 18, "5+0");
  assert.deepEqual(r.buyers.map((l) => [l.label, l.value, l.note]), [
    ["Tickets cancelled", "18", ""],
    ["Ticket prices back", "₹3,582", "18 tickets"],
    ["Buyer fee back", "₹179.10", "Paid on top"],
    ["Buyers get back", "₹3,761.10", "Every ticket in full"],
  ]);
  const [, ...money] = r.buyers;
  assert.equal(paise(money[0].value) + paise(money[1].value), paise(money[2].value));
  assert.deepEqual(r.earnings!.map((l) => [l.label, l.value, l.note]), [
    ["Earned from it", "₹3,582", ""],
    ["Ticket prices back", "−₹3,582", ""],
    ["Buyer fee", "−₹179.10", "5% · from your earnings"],
    ["Your earnings from it", "−₹179.10", "Taken from your next payouts"],
  ]);
  const e = r.earnings!;
  assert.equal(e.slice(0, -1).reduce((n, l) => n + paise(l.value), 0), paise(e.at(-1)!.value));
  // On 3% + 2% the host's commission came off its earnings already: the rows still add up to the API's total.
  const two = cancelRows(paid({ buyerFeesPaise: 10_746, backPaise: 368_946, earningsPaise: 351_036, earningsAfterPaise: -17_910 }), 18, "3+2");
  assert.equal(two.earnings![2].note, "3% · from your earnings");
  assert.equal(two.earnings!.slice(0, -1).reduce((n, l) => n + paise(l.value), 0), paise(two.earnings!.at(-1)!.value));
  // Never a row about Orbit paying the fee.
  assert.ok(![...r.buyers, ...e].some((l) => /orbit/i.test(`${l.label} ${l.note}`)));
});

test("cancelRows: no fee row at fee 0, a free event, an older API, and figures that don't add up", () => {
  const included = cancelRows(paid({ buyerFeesPaise: 0, backPaise: 358_200, earningsPaise: 340_290, earningsAfterPaise: -17_910 }), 18, "5+0");
  assert.ok(!included.buyers.some((l) => l.label === "Buyer fee back"));
  assert.ok(!included.earnings!.some((l) => l.label === "Buyer fee"));
  const free = cancelRows({ tickets: 0, pricesPaise: 0, buyerFeesPaise: 0, backPaise: 0, earningsPaise: 0, chargePaise: 0, earningsAfterPaise: 0 }, 40, "5+0");
  assert.deepEqual(free.buyers.map((l) => l.label), ["Tickets cancelled"]);
  assert.equal(free.earnings, null);
  assert.equal(free.nothing, "Nothing was paid, so nothing goes back.");
  assert.equal(cancelRows({ tickets: 18, pricesPaise: 358_200, buyerFeesPaise: 17_910, backPaise: 376_110 }, 18, "5+0").earnings, null);
  // A total the rows can't reach: the API's total alone, no row that makes the sum wrong.
  const odd = cancelRows(paid({ earningsAfterPaise: -20_000 }), 18, "5+0");
  assert.deepEqual(odd.earnings!.map((l) => [l.label, l.value]), [["Your earnings from it", "−₹200"]]);
});

test("cancelRows: the fee's percentage only when the sale's fee is the plan's", () => {
  // Sold on 5% + 0% (₹179.10 on ₹3,582), the plan now 3% + 2%: no percentage.
  assert.equal(cancelRows(paid(), 18, "3+2").earnings![2].note, "From your earnings");
  // A paise a ticket of rounding is still the plan's.
  assert.equal(cancelRows(paid({ buyerFeesPaise: 17_928, backPaise: 376_128, earningsAfterPaise: -17_928 }), 18, "5+0").earnings![2].note, "5% · from your earnings");
  assert.equal(cancelRows(paid({ buyerFeesPaise: 17_929, backPaise: 376_129, earningsAfterPaise: -17_929 }), 18, "5+0").earnings![2].note, "From your earnings");
  assert.equal(cancelRows(paid(), 18, null).earnings![2].note, "From your earnings");
});

test("Cancel: a reason is needed; canCancel only on a published event not ended", () => {
  assert.equal(reasonOk(""), false);
  assert.equal(reasonOk("   "), false);
  assert.equal(reasonOk("The venue closed"), true);
  assert.equal(canCancel(ev(), NOW), false);
  assert.equal(canCancel(ev({ status: "cancelled" }), NOW), false);
  assert.equal(canCancel(ev({ status: "published", endsAt: iso("2026-12-20T21:00") }), NOW), false);
  assert.equal(canCancel(ev({ status: "published" }), NOW), true);
});

test("cancelledLine: with the figures kept from before; without them, the day and time alone", () => {
  const at = iso("2026-12-23T16:20");
  assert.deepEqual(cancelledLine(at, { sold: 18, tickets: 18, backPaise: 376_110 }, NOW), {
    head: "Cancelled today, 4:20 PM",
    money: "₹3,761.10 is going back to the buyers of 18 tickets.",
  });
  assert.equal(cancelledLine(at, { sold: 18, tickets: 0, backPaise: 0 }, NOW).money, "18 tickets cancelled.");
  assert.deepEqual(cancelledLine(iso("2026-12-13T16:20"), null, NOW), { head: "Cancelled Sun 13 Dec, 4:20 PM", money: null });
  assert.deepEqual(cancelledEarnings({ earningsPaise: -17_910, chargePaise: 17_910 }), { value: "−₹179.10", owes: true });
  assert.equal(cancelledEarnings({ earningsPaise: 0, chargePaise: 0 }), null);
  assert.equal(cancelledEarnings(undefined), null);
});

test("changeOf: the API's rule (EVENT17) over the event and Save's body", () => {
  const H = 3600_000;
  const spot = { venue: "Hall", address: "1 Road", area: "Jubilee Hills", city: "Hyderabad", lat: null, lng: null, placeId: "p" };
  const cur = ev({ status: "published", place: spot });
  const by = (ms: number) => new Date(Date.parse(cur.startsAt!) + ms).toISOString();
  assert.deepEqual(changeOf(cur, { startsAt: by(2 * H) }), { told: true, refund: false }); // exactly 2 hours: no
  assert.deepEqual(changeOf(cur, { startsAt: by(-2 * H) }), { told: true, refund: false });
  assert.deepEqual(changeOf(cur, { startsAt: by(2 * H + 60_000) }), { told: true, refund: true });
  assert.deepEqual(changeOf(cur, { startsAt: by(-2 * H - 60_000) }), { told: true, refund: true });
  assert.deepEqual(changeOf(cur, { startsAt: cur.startsAt!.replace("Z", "+00:00") }), { told: false, refund: false }); // the same instant
  assert.deepEqual(changeOf(cur, { endsAt: by(6 * H) }), { told: true, refund: false }); // end only
  const place = (o: object) => ({ place: { ...spot, ...o } });
  assert.deepEqual(changeOf(cur, place({ city: "Bengaluru" })), { told: true, refund: true }); // same venue, another city
  assert.deepEqual(changeOf(cur, place({ venue: "  hall ", placeId: undefined })), { told: true, refund: false }); // case and spaces
  assert.deepEqual(changeOf(cur, place({ address: "1 Road, Jubilee Hills" })), { told: true, refund: false }); // address, same placeId
  assert.deepEqual(changeOf(cur, place({ venue: "Other Hall", placeId: undefined })), { told: true, refund: true });
  assert.deepEqual(changeOf(cur, { place: null }), { told: true, refund: true });
  assert.deepEqual(changeOf(ev({ place: spot }), place({ city: "Bengaluru" })), { told: false, refund: false }); // a draft
  // Small moves add up from movedFrom, the start before them, as the API counts them.
  const nudged = ev({ status: "published", place: spot, movedFrom: by(-1.5 * H) });
  assert.deepEqual(changeOf(nudged, { startsAt: by(1.5 * H) }), { told: true, refund: true }); // 3 hours from movedFrom
  assert.deepEqual(changeOf(nudged, { startsAt: by(-H) }), { told: true, refund: false }); // back toward it, within 2 hours
  assert.deepEqual(changeOf(nudged, { startsAt: by(-2.5 * H) }), { told: true, refund: true }); // 1 hour from movedFrom, 2.5 from the start now
  assert.deepEqual(changeOf(nudged, { startsAt: by(0.5 * H) }), { told: true, refund: false }); // exactly 2 hours from movedFrom: no
  assert.deepEqual(changeOf(nudged, { startsAt: by(0.5 * H + 60_000) }), { told: true, refund: true });
  assert.deepEqual(changeOf(cur, { startsAt: by(1.5 * H) }), { told: true, refund: false }); // movedFrom null: from the start only
});

test("moveStep: the step's words, with or without the count", () => {
  const cur = ev({ status: "published" });
  const far = { startsAt: iso("2026-12-28T18:00"), endsAt: iso("2026-12-28T21:00") };
  const near = { startsAt: iso("2026-12-27T19:00"), endsAt: iso("2026-12-27T22:00") };
  assert.equal(moveStep(cur, far, 18), "18 tickets are sold. Holders are told, and can take a full refund until it starts, for up to 7 days; Orbit’s fee on those refunds comes from your earnings.");
  assert.equal(moveStep(cur, near, 1), "1 ticket is sold. Holders are told.");
  assert.equal(moveStep(cur, near, 0), null);
  assert.equal(moveStep(cur, { about: "New words" }, 18), null);
  // Stats that didn't load: taken as sold, the words without the count.
  assert.equal(moveStep(cur, near, null), "Ticket holders are told.");
  assert.equal(moveStep(ev(), far, null), null); // a draft has no holders
});

test("acts: shown is the loaded list, lowercase; pickable drops the own host and one already on", () => {
  const loaded: TeamAct[] = [{ hostId: "AA", shown: true, name: "Band", slug: "band" }, { hostId: "bb", shown: false }];
  assert.deepEqual(actsBody(loaded, [{ hostId: "bb" }]), { shown: ["aa", "bb"], hostIds: ["bb"] });
  const card = (id: string): HostCard => ({ id, slug: id, name: id, kind: "performer", city: null, verified: false, logo: null });
  assert.deepEqual(pickable([card("aa"), card("h1"), card("cc")], loaded, "H1").map((h) => h.id), ["cc"]);
});

test("Edit's keys: only this page's", () => {
  assert.deepEqual(editKeys({ title: "A", slug: "x", onlineLink: "https://x", minAge: 18, languages: ["urdu"] }), { title: "A", minAge: 18, languages: ["urdu"] });
  assert.equal(editKeys("nope"), null);
});

test("published line and Or copy one's day", () => {
  assert.equal(publishedLine([{ id: "t", name: "G", sold: 18, quantity: 60 }]), "Published · 18 of 60 sold");
  assert.equal(publishedLine([{ id: "t", name: "G", sold: 18, quantity: null }]), "Published · 18 sold");
  assert.equal(copyWhen(iso("2026-12-04T19:00"), NOW), "Fri 4 Dec");
  assert.equal(copyWhen(iso("2026-12-23T19:00"), NOW), "Tonight");
  assert.equal(copyWhen(iso("2026-12-23T13:00"), NOW), "Today");
  assert.equal(copyWhen(null, NOW), "");
});

test("leadProblem: a published event's day and hours, or a new place, are an Admin's", () => {
  const pub = ev({ status: "published" });
  const DAYS = "This event is on sale, so an Admin changes its day and hours.";
  const PLACE = "A new place lets holders take a full refund, so an Admin changes it.";
  assert.equal(leadProblem(ev(), { startsAt: iso("2026-12-28T18:00"), endsAt: iso("2026-12-28T21:00") }), null); // a draft's new day
  assert.equal(leadProblem(pub, { startsAt: iso("2026-12-27T18:30"), endsAt: iso("2026-12-27T21:30") }), DAYS);
  assert.equal(leadProblem(pub, { endsAt: iso("2026-12-27T22:00") }), DAYS);
  assert.equal(leadProblem(pub, { place: { ...pub.place!, area: "Banjara Hills" } }), PLACE);
  assert.equal(leadProblem(pub, { place: { ...pub.place!, venue: "Red Door" } }), PLACE);
  assert.equal(leadProblem(pub, { place: { ...pub.place!, address: "Road 36, near the park" } }), null); // a fuller address
  assert.equal(leadProblem(pub, { about: "Bring a friend." }), null);
  assert.equal(leadProblem(pub, {}), null);
  // A cleared start: the API answers 400 needed before the lead's 403, so these aren't the API's words; Save is off either way.
  assert.equal(leadProblem(pub, { startsAt: null }), DAYS);
  assert.equal(leadProblem(pub, { startsAt: "2026-12-27T18:00:00+05:30", endsAt: "2026-12-27T21:00:00+05:30" }), null); // the same instants
});

test("leadProblem: a live ask to an Orbit venue keeps the day, hours and place an Admin's", () => {
  const ask = { venueName: "Kickoff Arena", status: "asked" } as VenueAsk;
  const ASK = "An Admin asked Kickoff Arena to hold this event's hours, so an Admin changes its day, hours and place.";
  const draft = ev({ venueAsk: ask });
  const later = { startsAt: iso("2026-12-28T18:00"), endsAt: iso("2026-12-28T21:00") };
  assert.equal(leadProblem(draft, later), ASK);
  assert.equal(leadProblem(ev({ venueAsk: { ...ask, status: "held" } }), { place: { ...draft.place!, address: "Road 36, near the park" } }), ASK);
  assert.equal(leadProblem(draft, { about: "Bring a friend." }), null);
  // A declined or withdrawn ask is over: the move is theirs.
  assert.equal(leadProblem(ev({ venueAsk: { ...ask, status: "declined" } }), later), null);
  assert.equal(leadProblem(ev({ venueAsk: { ...ask, status: "withdrawn" } }), later), null);
  assert.equal(leadProblem(ev({ venueAsk: null }), later), null);
  // lat, lng and placeId are the place too: dropping them is a move.
  const pinned = { venue: "Blue Door Café", address: "Road 36", area: "Jubilee Hills", city: "Hyderabad", lat: 17.43, lng: 78.41, placeId: "p1" };
  assert.equal(leadProblem(ev({ venueAsk: ask, place: pinned }), { place: { venue: pinned.venue, address: pinned.address, area: pinned.area, city: pinned.city } }), ASK);
  // On sale with a live ask, a new day is refused for being on sale first (the API's leadDates before leadAsk).
  assert.equal(leadProblem(ev({ status: "published", venueAsk: ask }), later), "This event is on sale, so an Admin changes its day and hours.");
});

// ---------- A series (WEB26) ----------
const ser = (o: Partial<Series> = {}): Series => ({ id: "s1", every: "week", until: null, count: 12, index: 0, ...o });
const sun = { day: "2026-12-13", time: "18:00", minutes: 180 };

test("repeatOf and repeatBody round-trip a count series and an until series", () => {
  assert.deepEqual(repeatOf(null), { every: "none", ends: "count", n: 12, until: "" });
  assert.equal(repeatBody(repeatOf(null)), null);
  const counted = repeatOf(ser({ count: 4 }));
  assert.deepEqual(repeatBody(counted), { every: "week", count: 4 });
  // The API keeps until as 23:59:59.999 IST: it comes back as its day and goes out as the same instant.
  const end = new Date(ist("2027-03-01T00:00") - 1).toISOString();
  const until = repeatOf(ser({ every: "month", count: null, until: end }));
  assert.deepEqual(until, { every: "month", ends: "date", n: 12, until: "2027-02-28" });
  const body = repeatBody(until)!;
  assert.equal(Date.parse(body.until!), Date.parse(end));
  for (const b of [repeatBody(counted), body]) assert.ok(Repeat.safeParse(b).success, JSON.stringify(b));
  // "On a date" with no day picked: no body.
  assert.equal(repeatBody({ every: "week", ends: "date", n: 12, until: "" }), null);
  assert.equal(repeatDirty(until, until), false);
  assert.equal(repeatDirty(counted, repeatOf(ser({ count: 4 }))), false);
  assert.equal(repeatDirty({ ...counted, n: 5 }, counted), true);
  assert.equal(repeatDirty(repeatOf(null), counted), true);
});

test("repeatPreview: the line, the first 12 days and the note; the API's lines when it can't repeat", () => {
  const twelve = repeatPreview(sun, { every: "week", ends: "count", n: 12, until: "" });
  assert.deepEqual(twelve, {
    line: "12 dates, Sun 13 Dec to Sun 28 Feb",
    dates: "13 Dec, 20 Dec, 27 Dec, 3 Jan, 10 Jan, 17 Jan, 24 Jan, 31 Jan, 7 Feb, 14 Feb, 21 Feb, 28 Feb",
    note: "Each date is its own event, with its own tickets.",
    total: 12,
  });
  const twenty = repeatPreview(sun, { every: "week", ends: "count", n: 20, until: "" });
  assert.ok(twenty && "dates" in twenty);
  assert.ok(twenty.dates.endsWith("28 Feb, …"));
  assert.equal(twenty.note, "The first 12 go out when you publish. Add more as they pass: 12 are coming up at a time.");
  // Monthly from the 31st lands on each month's last day.
  const ends = repeatPreview({ ...sun, day: "2027-01-31" }, { every: "month", ends: "count", n: 4, until: "" });
  assert.ok(ends && "dates" in ends);
  assert.equal(ends.dates, "31 Jan, 28 Feb, 31 Mar, 30 Apr");
  // An until on the first date's own day: one date, the API's oneDate line.
  assert.deepEqual(repeatPreview(sun, { every: "week", ends: "date", n: 12, until: "2026-12-13" }), { problem: ONE_DATE });
  // An until that is the last date's own day includes it.
  const last = repeatPreview(sun, { every: "week", ends: "date", n: 12, until: "2026-12-27" });
  assert.ok(last && "line" in last);
  assert.equal(last.line, "3 dates, Sun 13 Dec to Sun 27 Dec");
  assert.deepEqual(repeatPreview({ ...sun, day: "" }, { every: "week", ends: "count", n: 12, until: "" }), { problem: NEEDS_DATE });
  // "On a date" with no last date: a problem, so Save never sends a DELETE that wipes a saved series.
  assert.deepEqual(repeatPreview(sun, { every: "week", ends: "date", n: 12, until: "" }), { problem: "Pick an end date or a number of dates." });
  // A last date past the contract's years: refused before the PATCH goes.
  assert.deepEqual(repeatPreview(sun, { every: "week", ends: "date", n: 12, until: "2101-01-05" }), { problem: "Pick a date between 2000 and 2100." });
  assert.deepEqual(repeatPreview({ ...sun, minutes: null }, { every: "week", ends: "count", n: 12, until: "" }), { problem: NEEDS_DATE });
  assert.equal(repeatPreview(sun, repeatOf(null)), null);
  // Past 104 dates the line stops counting.
  const far = repeatPreview(sun, { every: "week", ends: "date", n: 12, until: "2030-12-31" });
  assert.ok(far && "line" in far);
  assert.equal(far.line, "Over 104 dates, from Sun 13 Dec");
});

test("seriesMade: the rule's first 12; checklist's When with a series", () => {
  const at = { startsAt: iso("2026-12-27T18:00"), endsAt: iso("2026-12-27T21:00") };
  assert.equal(seriesMade({ ...at, series: ser({ count: 4 }) }), 4);
  assert.equal(seriesMade({ ...at, series: ser({ count: 52 }) }), 12);
  assert.equal(seriesMade({ ...at, series: null }), null);
  const e = ev({ series: ser() });
  assert.equal(checklist(e, [], tickets, NOW).rows[1].note, "Every Sunday, 6 to 9 PM · 12 dates");
  // Under 2 dates (the start moved past the until): no "· 1 dates", the plain When.
  const one = ev({ series: ser({ count: null, until: iso("2026-12-28T23:59") }) });
  assert.equal(seriesMade(one), 1);
  assert.equal(checklist(one, [], tickets, NOW).rows[1].note, "Sun 27 Dec, 6 to 9 PM");
  const needed = checklist(e, ["when"], tickets, NOW).rows[1];
  assert.deepEqual([needed.done, needed.note], [false, "Pick a day and time."]);
});

const row = (o: Partial<EventRow> & { at: string; index: number }): EventRow => {
  const { at, index, ...rest } = o;
  return {
    id: `e${index}`, slug: "s", status: "published", visibility: "public", title: "Sunday Jam", category: "jams", startsAt: iso(`${at}T18:00`), endsAt: iso(`${at}T21:00`),
    timezone: "Asia/Kolkata", area: null, city: null, online: false, sold: 0, checkedIn: 0, capacity: null, refundsOpen: 0, soldDays: [], picture: null, venue: null,
    publishedAt: iso("2026-12-01T10:00"), updatedAt: iso("2026-12-01T10:00"), pricePaise: null, salesStartAt: null, salesEndAt: null, missing: [],
    series: ser({ index }), ...rest,
  };
};

test("laterDates: later published dates of the series, not ended", () => {
  const rows = [
    row({ at: "2026-12-20", index: 0 }), // ended
    row({ at: "2026-12-27", index: 1 }), // this one
    row({ at: "2027-01-03", index: 2 }),
    row({ at: "2027-01-10", index: 3, status: "cancelled" }),
    row({ at: "2027-01-17", index: 4 }),
    row({ at: "2027-01-24", index: 5, series: ser({ id: "s2", index: 5 }) }), // another series
  ];
  const me = { id: "e1", startsAt: iso("2026-12-27T18:00"), series: ser({ index: 1 }) };
  assert.equal(laterDates(rows, me, NOW), 2);
  assert.equal(laterDates(rows, { ...me, id: "e4", startsAt: iso("2027-01-17T18:00") }, NOW), 0);
  assert.equal(laterDates(null, me, NOW), null);
  assert.equal(laterDates(rows, { ...me, series: null }, NOW), 0); // a lone event
  // Same start: the id decides, as the API's (startsAt, id).
  assert.equal(laterDates([row({ at: "2026-12-27", index: 9, id: "e9" })], me, NOW), 1);
  assert.equal(laterDates([row({ at: "2026-12-27", index: 0, id: "e0" })], me, NOW), 0);
});

test("canAddDates: under 12 coming up, and the rule has a date after the last", () => {
  const weeks = (n: number, from = 0) => Array.from({ length: n }, (_, i) => row({ at: new Date(ist("2026-12-27T12:00") + (from + i) * 7 * 86_400_000 + 19_800_000).toISOString().slice(0, 10), index: from + i }));
  assert.equal(canAddDates(ser({ count: 52 }), weeks(12), NOW), false);
  assert.equal(canAddDates(ser({ count: 52 }), weeks(11), NOW), true);
  assert.equal(canAddDates(ser({ count: 4 }), weeks(4), NOW), false);
  // An until isn't weighed here: under 12 coming up shows the pill, and the API's noMore answers.
  assert.equal(canAddDates(ser({ count: null, until: iso("2027-03-13T23:59") }), weeks(11), NOW), true);
  assert.equal(canAddDates(ser({ count: null, until: iso("2027-03-13T23:59") }), weeks(12), NOW), false);
  // No rows: the pill shows.
  assert.equal(canAddDates(ser({ count: 4 }), [], NOW), true);
  // A cancelled tail still counts its index: 4 of count 4 are made, one cancelled.
  const tail = weeks(4);
  tail[3] = { ...tail[3], status: "cancelled" };
  assert.equal(canAddDates(ser({ count: 4 }), tail, NOW), false);
  assert.equal(canAddDates(ser({ count: 5 }), tail, NOW), true);
});

const preview = (o: Partial<RestPreview> = {}): RestPreview => ({
  dates: [
    { id: "e1", startsAt: iso("2026-12-27T18:00"), tickets: 18, backPaise: 376_110, chargePaise: 17_910 },
    { id: "e2", startsAt: iso("2027-01-03T18:00"), tickets: 0, backPaise: 0, chargePaise: 0 },
    { id: "e3", startsAt: iso("2027-01-10T18:00"), tickets: 2, backPaise: 41_790, chargePaise: 1_990 },
  ],
  tickets: 20, backPaise: 417_900, chargePaise: 19_900, ...o,
});

test("restRows: each date's amount sums to the API's total; the charge is the API's; restSaw sends what's shown and its dates", () => {
  const p = preview();
  const r = restRows(p);
  assert.deepEqual(r.dates.map((l) => [l.label, l.note, l.value]), [
    ["Sun 27 Dec", "18 paid tickets", "₹3,761.10"],
    ["Sun 3 Jan", "Nothing paid", "₹0"],
    ["Sun 10 Jan", "2 paid tickets", "₹417.90"],
  ]);
  assert.deepEqual(r.totals.map((l) => [l.label, l.note, l.value]), [
    ["Buyers get back", "20 paid tickets on 3 dates", "₹4,179"],
    ["Fee on these refunds", "From your earnings", "−₹199"],
  ]);
  assert.equal(r.dates.reduce((n, l) => n + paise(l.value), 0), paise(r.totals[0].value));
  assert.equal(-paise(r.totals[1].value), p.chargePaise);
  // What goes is exactly the two shown, and the dates listed (API30).
  assert.deepEqual(restSaw(p), { backPaise: paise(r.totals[0].value), chargePaise: -paise(r.totals[1].value), dateIds: ["e1", "e2", "e3"] });
  assert.equal(r.question("Sunday Jam"), "Cancel Sunday Jam on 3 dates, from Sun 27 Dec?");
  assert.equal(r.go, "Cancel 3 dates");
  assert.equal(r.nothing, null);
});

test("restRows: rows that don't add up, nothing paid, no charge", () => {
  const odd = restRows(preview({ backPaise: 420_000 }));
  assert.ok(odd.dates.every((l) => l.value === ""));
  assert.equal(odd.totals[0].value, "₹4,200");
  const none = restRows(preview({ dates: preview().dates.map((d) => ({ ...d, tickets: 0, backPaise: 0, chargePaise: 0 })), tickets: 0, backPaise: 0, chargePaise: 0 }));
  assert.equal(none.nothing, "Nothing was paid, so nothing goes back.");
  assert.deepEqual(none.totals, []);
  assert.ok(none.dates.every((l) => l.value === "" && l.note === "Nothing paid"));
  const free = restRows(preview({ chargePaise: 0 }));
  assert.deepEqual(free.totals.map((l) => l.label), ["Buyers get back"]);
  assert.equal(restRows(preview({ dates: [preview().dates[0]], tickets: 1, backPaise: 376_110 })).dates[0].note, "18 paid tickets");
  assert.equal(restRows(preview({ dates: [{ ...preview().dates[0], tickets: 1 }] })).dates[0].note, "1 paid ticket");
});

test("restBefore and cancelledLine: on how many dates", () => {
  const at = iso("2026-12-23T16:20");
  assert.equal(cancelledLine(at, restBefore(preview()), NOW).money, "₹4,179 is going back to the buyers of 20 tickets, on 3 dates.");
  const free = { id: "e", startsAt: iso("2027-01-03T18:00"), tickets: 0, backPaise: 0, chargePaise: 0 };
  const none = preview({ dates: [free, free, free, free], tickets: 0, backPaise: 0, chargePaise: 0 });
  assert.equal(cancelledLine(at, restBefore(none), NOW).money, "4 dates cancelled.");
});

test("restBefore: the dates the API cancelled, against those listed", () => {
  const at = iso("2026-12-23T16:20");
  assert.equal(
    cancelledLine(at, restBefore(preview(), 5), NOW).money,
    "₹4,179 is going back to the buyers of 20 tickets, on 5 dates, 2 more than listed: dates were added meanwhile.",
  );
  assert.equal(cancelledLine(at, restBefore(preview(), 3), NOW).money, "₹4,179 is going back to the buyers of 20 tickets, on 3 dates.");
  const free = preview({ backPaise: 0, chargePaise: 0, tickets: 0 });
  assert.equal(cancelledLine(at, restBefore(free, 6), NOW).money, "6 dates cancelled, 3 more than listed: dates were added meanwhile.");
});

test("restMoveStep: each date weighed on its own, so a told-only move here may refund elsewhere", () => {
  const cur = ev({ status: "published" });
  const near = { startsAt: iso("2026-12-27T19:00"), endsAt: iso("2026-12-27T22:00") };
  const far = { startsAt: iso("2026-12-28T18:00"), endsAt: iso("2026-12-28T21:00") };
  assert.equal(
    restMoveStep(cur, near),
    "Ticket holders on each date are told. Where a date ends up more than 2 hours from where it was, or at another place, they can take a full refund until it starts, for up to 7 days; Orbit’s fee on those refunds comes from your earnings.",
  );
  assert.equal(restMoveStep(cur, far), "Ticket holders on each date are told, and can take a full refund until it starts, for up to 7 days; Orbit’s fee on those refunds comes from your earnings.");
  assert.equal(restMoveStep(cur, { about: "New words" }), null);
});

test("addedLine: one date, several", () => {
  assert.equal(addedLine([{ startsAt: iso("2027-03-07T18:00") }]), "Added 1 date, Sun 7 Mar.");
  assert.equal(addedLine([{ startsAt: iso("2027-03-07T18:00") }, { startsAt: iso("2027-03-14T18:00") }, { startsAt: iso("2027-03-21T18:00") }]), "Added 3 dates, Sun 7 Mar to Sun 21 Mar.");
});

test("the refund cut-off: sent only when changed, and through the page's keys; an older API's event has none", () => {
  const was = formOf(ev({ refundCutoffHours: 24 }));
  assert.deepEqual(bodyOf(was, was), {});
  const b = bodyOf({ ...was, refundCutoffHours: 168 }, was);
  assert.deepEqual([b, editKeys(b), saveProblem({ ...was, refundCutoffHours: 168 }, was)], [{ refundCutoffHours: 168 }, { refundCutoffHours: 168 }, null]);
  assert.equal(formOf(ev()).refundCutoffHours, null);
});

test("cutoffLine: locked first, then a pick whose time has gone by, else what it does", () => {
  const start = "2026-12-24T12:00:00+05:30"; // a day from NOW
  const GONE = "That time has passed, so Orbit decides every refund.", OPEN = "Buyers see this before they pay. Once a ticket sells, it can’t change.";
  assert.deepEqual([cutoffLine(start, 24, false, NOW - 1), cutoffLine(start, 24, false, NOW), cutoffLine(start, 12, false, NOW), cutoffLine(null, 168, false, NOW)], [OPEN, GONE, OPEN, OPEN]);
  assert.equal(cutoffLine(start, 48, true, NOW), "Someone has paid or is paying, so this stays as they saw it.");
});

// ---------- Questions (EVENT18) ----------
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const TYPES = [{ id: id(1), name: "General" }, { id: id(2), name: "Front row" }];
const q = (o: Partial<TeamQuestion> = {}): TeamQuestion => ({ id: id(5), kind: "choice", ask: "Veg or non-veg?", choices: ["Veg", "Non-veg"], must: true, tickets: null, answered: false, ...o });
const body = (d: Partial<ReturnType<typeof questionDraft>>, was?: TeamQuestion, types = TYPES) => questionBody({ ...questionDraft(types, was), ...d }, types, was);

test("questionBody: a new one's checks in words, and all ticked goes as null", () => {
  const why = (d: Parameters<typeof body>[0]) => (body({ ask: "Food?", kind: "choice", choices: "A\nB", ...d }) as { why?: string }).why;
  assert.equal(why({ ask: "  " }), "Write the question.");
  assert.equal(why({ choices: "Veg\n\n  \n" }), "Add at least 2 choices.");
  assert.equal(why({ choices: "Veg\nJain\n veg " }), "“veg” is there twice.");
  assert.equal(why({ choices: Array.from({ length: 11 }, (_, i) => `C${i}`).join("\n") }), "10 choices at most.");
  assert.equal(why({ choices: `A\n${"b".repeat(61)}` }), "Keep each choice to 60 characters.");
  assert.equal(why({ skip: [id(1), id(2)] }), "Pick at least one ticket.");
  assert.deepEqual(body({ ask: " Food? ", kind: "choice", choices: "A\n\n B " }), { set: { ask: "Food?", kind: "choice", choices: ["A", "B"], must: false, tickets: null }, changed: true });
  assert.deepEqual((body({ ask: "Food?", skip: [id(1)] }) as { set: object }).set, { ask: "Food?", kind: "text", choices: undefined, must: false, tickets: [id(2)] });
});

test("questionBody: an edit sends only what changed; an answered one only its new choices, Must answer and tickets", () => {
  assert.deepEqual(body({}, q()), { set: {}, changed: false });
  assert.deepEqual(body({}, q({ tickets: [id(2), id(1)] })), { set: {}, changed: false }); // every one ticked is every ticket
  assert.deepEqual(body({ must: false }, q()), { set: { must: false }, changed: true });
  assert.deepEqual(body({ kind: "yesno" }, q()), { set: { kind: "yesno", choices: undefined }, changed: true });
  const was = q({ answered: true });
  assert.equal(questionDraft(TYPES, was).choices, "");
  assert.deepEqual(body({ choices: "Jain", ask: "Changed" }, was), { set: {}, more: ["Jain"], changed: true });
  assert.deepEqual(body({ choices: "veg" }, was), { why: "“veg” is there twice." });
  // Its only ticket type was removed: the one left has a box, unticked, and the host picks it.
  const none = q({ tickets: [] }), one = [TYPES[0]];
  assert.deepEqual(questionDraft(one, none).skip, [id(1)]);
  assert.deepEqual(body({ must: false }, none, one), { why: "Pick at least one ticket." });
  assert.deepEqual(body({ skip: [] }, none, one), { set: { tickets: null }, changed: true });
  assert.deepEqual(body({ must: false }, none, []), { set: { must: false }, changed: true }); // no types loaded: its tickets stay as they are
  assert.deepEqual([picksTickets(one, [], none), picksTickets(one, [], q()), picksTickets(one, [id(1)]), picksTickets(TYPES, [])], [true, false, true, true]);
});

test("applyQuestion: one change to the list as it is now, never the list the page had", () => {
  const mine = q(), theirs = q({ id: id(6), ask: "Added since", kind: "text", choices: undefined });
  const now = [{ ...mine, ask: "Reworded since" }, theirs];
  assert.deepEqual(applyQuestion(now, { id: id(5), act: "edit", set: { must: false } }), [{ ...now[0], must: false }, theirs]);
  assert.deepEqual(applyQuestion(now, { id: id(5), act: "remove" }), [theirs]);
  assert.deepEqual(applyQuestion(now, { id: id(5), act: "stop" }), [{ ...now[0], off: true }, theirs]);
  // Choices added go after what's there now, one someone else added too only once.
  const more = applyQuestion([q({ choices: ["Veg", "Non-veg", "Jain"] })], { id: id(5), act: "edit", set: {}, more: ["jain", "Vegan"] }) as TeamQuestion[];
  assert.deepEqual(more[0].choices, ["Veg", "Non-veg", "Jain", "Vegan"]);
  // Gone or stopped since: an edit never brings it back.
  assert.equal(applyQuestion([theirs], { id: id(5), act: "edit", set: { must: false } }), null);
  assert.equal(applyQuestion([q({ off: true })], { id: id(5), act: "edit", set: { must: false } }), null);
  // An add sent again is the same question once.
  const add = { id: id(7), act: "add" as const, set: { ask: "New", kind: "text" as const, must: false, tickets: null } };
  const once = applyQuestion(now, add) as TeamQuestion[];
  assert.equal(once.length, 3);
  assert.deepEqual(applyQuestion(once, add), once);
  assert.deepEqual(EditQuestions.parse(once).map((x) => ("answered" in x ? "sent" : x.id)), [id(5), id(6), id(7)]);
});

test("applyQuestion: Pick one turned into another kind loses its choices, as the change arrives (no undefined keys)", () => {
  for (const kind of ["text", "yesno"] as const) {
    const made = body({ kind }, q()) as { set: object };
    const sent = questionChange(JSON.parse(JSON.stringify({ id: id(5), act: "edit", set: made.set })))!;
    assert.equal("choices" in sent.set!, false);
    const [out] = EditQuestions.parse(applyQuestion([q()], sent));
    assert.deepEqual([out.kind, out.choices], [kind, undefined]);
  }
  const [still] = EditQuestions.parse(applyQuestion([q()], { id: id(5), act: "edit", set: { ask: "Food?" } }));
  assert.deepEqual(still.choices, ["Veg", "Non-veg"]);
});

test("questionChange: only a change's own shape comes in", () => {
  assert.equal(questionChange(null), null);
  assert.equal(questionChange({ id: "x", act: "stop" }), null);
  assert.equal(questionChange({ id: id(5), act: "wipe" }), null);
  assert.equal(questionChange({ id: id(5), act: "edit", more: [1] }), null);
  assert.equal(questionChange({ id: id(5), act: "stop", x: 1 })?.act, "stop");
});

test("Edit's rows: stopped ones aren't listed; the tickets show with two types or more", () => {
  const list = [q(), q({ off: true }), q({ tickets: [] })];
  assert.deepEqual([listedQuestions(list).length, askedCount(list)], [2, 1]);
  assert.deepEqual(questionRow(q(), TYPES), { title: "Veg or non-veg?", line: "Pick one · Must answer · Every ticket" });
  assert.equal(questionRow(q({ kind: "text", must: false, tickets: [id(2)] }), TYPES).line, "Short answer · Optional · Front row");
  assert.equal(questionRow(q({ kind: "yesno" }), [TYPES[0]]).line, "Yes or no · Must answer");
  assert.equal(questionRow(q({ tickets: [] }), TYPES).line, "Pick one · Must answer · No ticket");
});

// ---------- Coupons (EVENT19) ----------
const coupon = (o: Partial<TeamCoupon> = {}): TeamCoupon => ({
  id: "00000000-0000-4000-8000-000000000009", code: "ROAST20", percent: 20, offPaise: null, uses: 50, endsAt: null, tickets: null, stopped: false, used: 0, tookOffPaise: 0, locked: false, createdAt: iso("2026-12-01T10:00"), ...o,
});

test("couponRow: what it takes off, how many used and what that took off, after Stopped or Ended", () => {
  const now = Date.parse(iso("2026-12-20T10:00"));
  const line = (o: Partial<TeamCoupon>) => couponRow(coupon(o), now).line;
  assert.deepEqual(couponRow(coupon({ used: 12, tookOffPaise: 95_760 }), now), { title: "ROAST20", line: "20% off · 12 of 50 used · ₹957.60 taken off" });
  assert.equal(line({}), "20% off");
  assert.equal(line({ percent: null, offPaise: 10_000, uses: null, used: 1_200 }), "₹100 off · 1,200 used"); // all still being paid for
  assert.equal(line({ stopped: true, endsAt: iso("2026-12-19T10:00") }), "Stopped · 20% off");
  assert.equal(line({ endsAt: iso("2026-12-20T10:00"), used: 51, tookOffPaise: 406_980 }), "Ended · 20% off · 51 of 50 used · ₹4,069.80 taken off");
});

test("couponLater: only a published date still on, and never for a lead of this date alone", () => {
  const series = { id: "s", every: "week", until: null, count: 6, index: 0 } as const;
  const e = { series, status: "published" as const }, on = { ended: false, oneSeat: false };
  assert.deepEqual([couponLater(e, 5, on), couponLater(e, null, on)], [5, null]);
  assert.deepEqual([couponLater(e, null, { ...on, oneSeat: true }), couponLater(e, 5, { ...on, ended: true }), couponLater({ ...e, status: "draft" }, 5, on), couponLater({ ...e, series: null }, null, on)], [0, 0, 0, 0]);
});

test("codeOf: capitals, letters and numbers alone", () => assert.equal(codeOf("roast 20!"), "ROAST20"));

test("openCoupon: the form that shows; a refusal of any other goes above the rows", () => {
  const ids = ["a", "b"];
  assert.deepEqual([openCoupon("a", ids, true), openCoupon("new", ids, true), openCoupon(null, ids, true)], ["a", "new", null]);
  // Deleted by someone else, the event cancelled or its coupons switched off meanwhile, or the re-read failed: a new one's too.
  assert.deepEqual([openCoupon("c", ids, true), openCoupon("a", ids, false), openCoupon("new", ids, false), openCoupon("new", null, true)], [null, null, null, null]);
});

test("couponNo: a lead's bare 404 on the later dates is said in words, once this date's coupon still reads", async () => {
  const gone = { status: 404, error: { message: "There's nothing here." } };
  let reads = 0;
  const no = (o: object, now: { ok: true; data: { id: string }[] } | { ok: false } = { ok: true, data: [{ id: "a" }] }, r = gone) =>
    couponNo(r, { id: "a", lead: true, later: true, stop: false, ...o }, async () => (reads++, now));
  assert.equal(await no({}), "You don’t lead every later date. Turn off Later dates too.");
  assert.equal(await no({ id: null }, { ok: true, data: [] }), "You don’t lead every later date. Turn off Later dates too."); // a new one
  assert.equal(await no({ stop: true }), "You don’t lead every later date. Choose Only this date.");
  assert.equal(await no({}, { ok: true, data: [] }), gone.error.message); // deleted meanwhile
  assert.equal(await no({ id: null }, { ok: false }), gone.error.message); // their seat has gone
  assert.equal(reads, 5);
  for (const o of [{ lead: false }, { later: false }]) assert.equal(await no(o), gone.error.message);
  assert.equal(await no({}, undefined, { status: 409, error: { message: "You already have ROAST20 on this event." } }), "You already have ROAST20 on this event.");
  assert.equal(reads, 5); // asked only when it could be that
});
