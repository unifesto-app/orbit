import type { EventStats, HostCard, PublicSlots, TeamAct, TeamEvent, VenueAsk } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actsBody, askView, bodyOf, canCancel, cancelledEarnings, cancelledLine, cancelRows, changeOf, checklist, copyWhen, detailsOf, editKeys, formOf, freeLine,
  leadProblem, moveStep, pickable, placeHalf, publishedLine, reasonOk, saveProblem, startsOf, ticketRow, unitsLine, venueMatch,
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
  online: false, onlineLink: null, about: null, agenda: [], faq: [], terms: [], vibes: [], details: {}, inRoom: false, minAge: null,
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
  const f = { ...formOf(ev()), style: "Acoustic", bring: "A guitar", onSite: "A cajon", language: "Hindi", seating: "Floor" };
  assert.deepEqual(detailsOf(f), { style: "Acoustic", bring: "A guitar", onSite: "A cajon" });
  assert.deepEqual(detailsOf({ ...f, category: "meetups" }), {});
  const hack = { ...formOf(ev({ category: "hackathons" })), criteria: "Idea | 40\nBuild | 50" };
  assert.equal(saveProblem(hack, formOf(ev({ category: "hackathons" }))), "The weights must add up to 100");
});

test("Tickets reuse event.ts: paiseOf, ticketBody; the row's words", () => {
  assert.equal(paiseOf("0"), 0);
  assert.equal(paiseOf("199"), 19_900);
  assert.equal(paiseOf("abc"), null);
  assert.equal(paiseOf("10000001"), null);
  assert.deepEqual(ticketBody({ ...ticketDraft(), name: "General", price: "", per: "10" }), { why: "Say a price, or 0 for free." });
  assert.deepEqual(ticketRow({ name: "General", pricePaise: 19_900, quantity: 60, perPersonLimit: 10 }), { title: "General · ₹199", line: "60 tickets · up to 10 a booking" });
  assert.equal(ticketRow({ name: "Free", pricePaise: 0, quantity: null, perPersonLimit: 4 }).line, "No limit · up to 4 a booking");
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
  assert.equal(moveStep(cur, far, 18), "18 tickets are sold. Holders are told, and can take a full refund for 7 days; Orbit’s fee on those refunds comes from your earnings.");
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
  assert.deepEqual(editKeys({ title: "A", slug: "x", onlineLink: "https://x", minAge: 18 }), { title: "A", minAge: 18 });
  assert.equal(editKeys("nope"), null);
});

test("the venue: match, ask view, units and the free line", () => {
  const place = { id: "v1", slug: "k", name: "Kickoff Arena", kind: "venue", city: "Hyderabad", verified: true, logo: null, tile: "sports" as const, area: "Gachibowli", stations: "", banner: null, distanceKm: null };
  assert.equal(venueMatch([place], " kickoff arena ")?.id, "v1");
  assert.equal(venueMatch([place], ""), null);
  assert.equal(venueMatch([place, { ...place, id: "v2" }], "Kickoff Arena"), null); // two of one name: neither
  assert.equal(askView(ev()), "form");
  for (const s of ["asked", "held", "declined"] as const) assert.equal(askView(ev({ venueAsk: ask({ status: s }) })), s);
  assert.equal(askView(ev({ venueAsk: ask({ status: "withdrawn" }) })), "form");
  assert.equal(askView(ev({ venueAsk: ask({ status: "ended" }) })), "form");

  const st = (id: string, name: string, unit: string, n: number, free: number[]) => ({
    id, name, unit, count: n, tile: "sports" as const, whole: false, step: 60 as const, archived: false, charges: true, pricePaise: 100, coopPaise: null, offPeak: null, games: null,
    free: free.map((f, i) => ({ at: iso(`2026-12-27T0${6 + i}:00`), free: f })),
  });
  const slots: PublicSlots = { day: "2026-12-27", opening: { opens: iso("2026-12-27T06:00"), closes: iso("2026-12-28T00:00") }, stations: [st("s1", "5-a-side", "pitch", 2, [2, 2, 2]), st("s2", "Box cricket", "box", 1, [1, 0, 1])] };
  const all = slots.stations.flatMap((s) => (s.count === 1 ? [{ id: `${s.id}:1`, name: s.name }] : [{ id: `${s.id}:1`, name: "Pitch 1" }, { id: `${s.id}:2`, name: "Pitch 2" }]));
  assert.equal(unitsLine([all[0]], all), "pitch 1");
  assert.equal(unitsLine([all[0], all[1]], all), "both pitches");
  assert.equal(unitsLine([all[0], all[2]], all), "pitch 1 and box cricket");
  assert.equal(unitsLine([all[0], all[1]]), "pitch 1 and pitch 2");
  const [s, e] = [iso("2026-12-27T06:00"), iso("2026-12-27T08:00")];
  assert.deepEqual(freeLine(slots, ["s1:1", "s1:2"], s, e), { text: "Both pitches are free then.", warn: false });
  assert.deepEqual(freeLine(slots, ["s2:1"], s, e), { text: "Box cricket is booked from 7 AM then.", warn: true });
  assert.deepEqual(freeLine(slots, [], s, e), { text: "Pick what you need.", warn: false });
  // A day past the next 14: the slots read says nothing (null), so no free line.
  assert.equal(freeLine(null, ["s1:1"], s, e), null);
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
