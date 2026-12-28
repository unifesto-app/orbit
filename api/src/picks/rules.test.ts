import { test } from "node:test";
import assert from "node:assert/strict";
import { categories, MAX_PICKS } from "@orbit/contract";
import { bucketOf, budgetOf, type Candidate, fade, forPush, type Profile, rank, scorer } from "./rules.ts";

const DAY = 86_400_000, HOUR = 3_600_000;
const NOW = Date.parse("2026-12-28T06:30:00Z"); // Monday noon in India
const FRIDAY = Date.parse("2027-01-01T13:30:00Z"); // 7 PM
const none: Profile = { bookings: [], saves: [], loves: [], follows: [], interests: [], notForMe: [], co: [] };
let n = 0;
// Nothing to say for itself: a week off, 25 km away, so it scores 0.
const ev = (over: Partial<Candidate> = {}): Candidate => ({ id: `e${String(++n).padStart(3, "0")}`, hostId: `h${n}`, hostName: `Host ${n}`, category: "jams", startsAt: NOW + 7 * DAY, km: 25, pricePaise: 100, soldOut: false, acts: [], people: [], ...over });
const bk = (over: Partial<Profile["bookings"][number]> = {}) => ({ hostId: "hx", category: "comedy", at: NOW, startsAt: NOW - 10 * DAY, pricePaise: null, claimed: false, ...over });
const says = (p: Partial<Profile>, c: Partial<Candidate>) => {
  const { points, why } = scorer({ ...none, ...p }, NOW)(ev(c));
  return [Math.round(points * 100) / 100, why];
};

test("an action counts whole for 90 days, then fades to nothing at a year", () => {
  assert.deepEqual([0, 90, 227.5, 365, 900].map((d) => fade(d * DAY)), [1, 1, 0.5, 0, 0]);
});

test("love: the strongest one only, with its own true reason", () => {
  const old = NOW - 227.5 * DAY; // worth half
  assert.deepEqual(says({}, {}), [0, null]);
  assert.deepEqual(says({ follows: ["a"] }, { hostId: "a", hostName: "Ann" }), [35, "You follow Ann"]);
  assert.deepEqual(says({ follows: ["a"] }, { acts: [{ id: "a", name: "Ann" }] }), [35, "You follow Ann"]);
  const love = { hostId: "a", category: "fests", at: old, acts: ["b"], people: ["p"] };
  assert.deepEqual(says({ loves: [love] }, { hostId: "a", hostName: "Ann" }), [17.5, "You loved Ann’s event"]);
  assert.deepEqual(says({ loves: [love] }, { acts: [{ id: "a", name: "Ann" }] }), [17.5, "You loved Ann’s event"]);
  assert.deepEqual(says({ loves: [love] }, { acts: [{ id: "b", name: "Bo" }] }), [17.5, "You loved an event with Bo"]);
  assert.deepEqual(says({ loves: [love] }, { hostId: "b", hostName: "Bo" }), [17.5, "You loved an event with Bo"]);
  assert.deepEqual(says({ loves: [love] }, { people: [{ id: "p", name: "Pia" }] }), [17.5, "You loved an event with Pia"]);
  // Not added up: a booked host 25, its category 15.
  assert.deepEqual(says({ bookings: [bk({ hostId: "a", category: "jams" })] }, { hostId: "a", hostName: "Ann" }), [25, "You’ve booked with Ann"]);
  assert.deepEqual(says({ bookings: [bk({ hostId: "a", at: old })] }, { hostId: "a", hostName: "Ann" }), [12.5, "You’ve booked with Ann"]);
  assert.deepEqual(says({ bookings: [bk({ hostId: "a", at: old }), bk({ hostId: "a", at: old })] }, { hostId: "a", hostName: "Ann" }), [25, "You’ve booked with Ann"]);
});

test("a category: go to only when they booked in it; the catch-all kind gives no reason", () => {
  assert.deepEqual(says({ bookings: [bk({ category: "jams" })] }, {}), [15, "You go to jams"]);
  assert.deepEqual(says({ saves: [{ category: "jams", at: NOW }] }, {}), [15, "You like jams"]);
  assert.deepEqual(says({ loves: [{ hostId: "z", category: "run-clubs", at: NOW, acts: [], people: [] }] }, { category: "run-clubs" }), [15, "You like run clubs"]);
  assert.deepEqual(says({ interests: ["jams"] }, {}), [15, "You like jams"]);
  assert.deepEqual(says({ saves: [{ category: "events", at: NOW }] }, { category: "events" }), [15, null]);
  assert.deepEqual(says({ saves: [{ category: "events", at: NOW }] }, { category: "events", km: 5 }), [31, "5 km from you"]); // falls through
  // A friend's seat says what they go to, never that they booked with the host.
  assert.deepEqual(says({ bookings: [bk({ hostId: "a", category: "jams", claimed: true })] }, { hostId: "a" }), [15, "You go to jams"]);
});

test("Not for me takes one off its host and its category, never below nothing, never a follow", () => {
  const no = { hostId: "a", category: "jams" };
  assert.deepEqual(says({ bookings: [bk({ hostId: "a", category: "jams" })], notForMe: [no] }, { hostId: "a" }), [0, null]);
  assert.deepEqual(says({ bookings: [bk({ hostId: "b", category: "jams" })], notForMe: [no, no] }, { hostId: "b", hostName: "Bo" }), [25, "You’ve booked with Bo"]);
  assert.deepEqual(says({ follows: ["a"], notForMe: [no, no] }, { hostId: "a", hostName: "Ann" }), [35, "You follow Ann"]);
  assert.deepEqual(says({ interests: ["jams"], notForMe: [no] }, { hostId: "a" }), [15, "You like jams"]);
});

test("area: 20 at the door to 0 at 25 km, 10 with no distance", () => {
  assert.deepEqual([0, 0.9, 2.4, 9.4, 10, 12.5, 25, 26].map((km) => says({}, { km })), [
    [20, "Under 1 km from you"], [19.28, "Under 1 km from you"], [18.08, "2 km from you"], [12.48, "9 km from you"], [12, null], [10, null], [0, null], [0, null],
  ]);
  assert.deepEqual(says({}, { km: null }), [10, null]);
});

test("people like them: the host's match, else the category's; named only by a kind they booked", () => {
  const p = { bookings: [bk({ hostId: "a", category: "comedy" })] };
  assert.deepEqual(says({ ...p, co: [{ from: "c:comedy", to: "h:b", share: 0.2 }] }, { hostId: "b" }), [6, "Popular with people who go to comedy"]);
  assert.deepEqual(says({ ...p, co: [{ from: "c:comedy", to: "h:b", share: 0.9 }] }, { hostId: "b" }), [15, "Popular with people who go to comedy"]);
  assert.deepEqual(says({ ...p, co: [{ from: "h:a", to: "h:b", share: 0.4 }, { from: "c:comedy", to: "c:jams", share: 0.5 }] }, { hostId: "b" }), [12, null]);
  assert.deepEqual(says({ ...p, co: [{ from: "c:comedy", to: "c:jams", share: 0.1 }] }, {}), [3, "Popular with people who go to comedy"]);
  assert.deepEqual(says({ ...p, co: [{ from: "c:sports", to: "h:b", share: 0.9 }] }, { hostId: "b" }), [0, null]); // not something they booked
  assert.deepEqual(says({ bookings: [bk({ category: "events" })], co: [{ from: "c:events", to: "h:b", share: 0.5 }] }, { hostId: "b" }), [15, null]);
});

test("time: from 3 bookings, by India's weekday and part of the day", () => {
  assert.deepEqual([0, 6.4, 6.6, 11.4, 11.6, 18.4].map((h) => bucketOf(Date.parse("2027-01-01T00:00:00Z") + h * HOUR)), ["Friday morning", "Friday morning", "Friday afternoon", "Friday afternoon", "Friday evening", "Friday evening"]);
  assert.equal(bucketOf(Date.parse("2027-01-01T18:40:00Z")), "Saturday morning");
  const at = (startsAt: number) => bk({ startsAt });
  const soon = 5 * (1 - (FRIDAY - NOW) / (7 * DAY));
  const fri = (...starts: number[]) => {
    const [points, why] = says({ bookings: starts.map(at) }, { startsAt: FRIDAY });
    return [Math.round(Math.abs((points as number) - soon)), why];
  };
  const last = FRIDAY - 7 * DAY, other = FRIDAY - 9 * DAY;
  assert.deepEqual(fri(last, last), [0, null]);
  assert.deepEqual(fri(last, other, other), [10, null]); // one Friday isn't a habit
  assert.deepEqual(fri(last, last, other), [15, "Fits your Friday evenings"]);
});

test("budget: from 3 bookings, the most they've paid; free always fits", () => {
  const p = (...prices: (number | null)[]) => ({ ...none, bookings: prices.map((pricePaise) => bk({ pricePaise })) });
  assert.deepEqual([budgetOf(p(100, 200), NOW), budgetOf(p(100, 500, 0), NOW), budgetOf(p(0, 0, 0), NOW), budgetOf(p(null, null, null), NOW)], [null, 500, 0, null]);
  const pts = (pricePaise: number) => says(p(100, 500, 0), { pricePaise })[0];
  assert.deepEqual([pts(0), pts(500), pts(1000)], [10, 10, 5]);
  assert.equal(says(p(100, 500), { pricePaise: 0 })[0], 0);
});

test("how soon: 5 now to 0 in a week", () => {
  assert.deepEqual([says({}, { startsAt: NOW }), says({}, { startsAt: NOW + 3.5 * DAY })], [[5, null], [2.5, null]]);
});

const order = (list: Candidate[], p: Partial<Profile> = {}, point = true) => rank(list, { ...none, ...p }, NOW, point);

test("ties go to the sooner, then the id", () => {
  const a = ev({ startsAt: NOW + 7 * DAY }), b = ev({ startsAt: NOW + 7 * DAY }), c = ev({ startsAt: NOW + 6 * DAY });
  assert.deepEqual(order([b, a, c]).map((x) => x.id), [c.id, a.id, b.id]);
});

test("the first 10 hold 2 a host and 3 a category, until nothing else is left", () => {
  const kinds = ["comedy", "meetups", "fests", "gaming", "sports"];
  const one = Array.from({ length: 5 }, () => ev({ hostId: "a", km: 11 }));
  const jams = Array.from({ length: 5 }, () => ev({ km: 12 }));
  const rest = kinds.map((category) => ev({ category, km: 20 }));
  const got = order([...one, ...jams, ...rest]).map((x) => x.id);
  const top = got.slice(0, 10);
  assert.deepEqual(top.slice(0, 3), [one[0]!.id, one[1]!.id, jams[0]!.id]);
  assert.deepEqual(top.slice(3, 8).sort(), rest.map((e) => e.id).sort());
  assert.equal(got.length, 15); // the ninth on: nothing else was left
});

test("every fifth is the soonest of a kind they haven't booked, near, in budget and with seats", () => {
  const p = { bookings: [bk({ category: "jams", pricePaise: 500 }), bk({ category: "jams", pricePaise: 0 }), bk({ category: "jams", pricePaise: 0 })] };
  const known = Array.from({ length: 6 }, () => ev({ km: 1 }));
  const far = ev({ category: "comedy", km: 11, startsAt: NOW + DAY }), dear = ev({ category: "comedy", km: 9, pricePaise: 900, startsAt: NOW + DAY });
  const gone = ev({ category: "comedy", km: 9, soldOut: true, startsAt: NOW + DAY }), online = ev({ category: "comedy", km: null, pricePaise: 0, startsAt: NOW + DAY });
  const good = ev({ category: "fests", km: 9, pricePaise: 500, startsAt: NOW + 5 * DAY }), later = ev({ category: "fests", km: 9, startsAt: NOW + 6 * DAY });
  const list = [...known, far, dear, gone, online, good, later];
  const got = order(list, p);
  assert.deepEqual(got[4], { id: good.id, why: "New to you", kind: "new", fresh: true });
  assert.equal(got.at(-1)!.id, gone.id);
  assert.equal(order(list, p, false)[4]!.id, online.id); // only a city known: distance is no bar
  assert.equal(order(known, p)[4]!.fresh, false); // nothing new: an ordinary card
});

test("a kind counts as tried for a year; with all of them tried, a host they never booked", () => {
  const five = (hostId?: string) => ["jams", "comedy", "fests", "gaming", "sports"].map((category, i) => ev({ category, km: 1 + i, ...(hostId && { hostId: `${hostId}${i}` }) }));
  const booked = (at: number) => categories.map((k, i) => bk({ category: k.slug, hostId: `old${i}`, at }));
  assert.equal(order(five(), { bookings: booked(NOW - 366 * DAY) })[4]!.fresh, true);
  assert.equal(order(five("old"), { bookings: booked(NOW) })[4]!.fresh, false);
  const list = five("old"), other = ev({ category: "meetups", km: 9.5 });
  assert.deepEqual(order([...list, other], { bookings: booked(NOW) })[4], { id: other.id, why: "New to you", kind: "new", fresh: true });
  assert.equal(order([...list, other], { bookings: [...booked(NOW), bk({ hostId: other.hostId, at: NOW - 800 * DAY })] })[4]!.fresh, false); // never means never
});

test("nothing they already like is new: a saved, loved or picked kind, or a host they follow", () => {
  const some = Array.from({ length: 6 }, (_, i) => ev({ category: i % 2 ? "jams" : "fests", km: 1 })), other = ev({ category: "comedy", km: 9 });
  const b = { bookings: [bk({ category: "jams" }), bk({ category: "fests" })] };
  assert.equal(order([...some, other], b)[4]!.fresh, true);
  assert.equal(order([...some, other], { ...b, interests: ["comedy"] }).some((x) => x.fresh), false);
  assert.equal(order([...some, other], { ...b, saves: [{ category: "comedy", at: NOW }] }).some((x) => x.fresh), false);
  assert.equal(order([...some, other], { ...b, follows: [other.hostId] }).some((x) => x.fresh), false);
});

test("sold out goes under everything with seats, and 20 is the most", () => {
  const gone = ev({ km: 0, soldOut: true, hostId: "f" });
  const some = Array.from({ length: 4 }, () => ev());
  assert.equal(order([gone, ...some], { follows: ["f"] }).at(-1)!.id, gone.id);
  assert.equal(order(Array.from({ length: 30 }, () => ev())).length, MAX_PICKS);
});

test("the near-you push: in their top 5, something they like, and one that may be sent", () => {
  const push = (list: Candidate[], p: Partial<Profile>, may = list) => forPush(list, { ...none, ...p }, NOW, new Set(may.map((c) => c.id)))?.id ?? null;
  const bookedA = { bookings: [bk({ hostId: "a", category: "fests" })] };
  const hit = ev({ hostId: "a" }), near = ev({ km: 0, startsAt: NOW });
  assert.equal(push([near, hit], bookedA), hit.id); // near and soon alone never qualify, whatever they score
  assert.equal(push([near], bookedA), null);
  // Three bookings on Friday evenings, all free: time and budget count, and still don't qualify.
  const fridays = [1, 2, 3].map(() => bk({ category: "fests", startsAt: FRIDAY - 14 * DAY, pricePaise: 0 }));
  const friday = ev({ startsAt: FRIDAY, pricePaise: 0 });
  assert.ok(scorer({ ...none, bookings: fridays }, NOW)(friday).points > 20);
  assert.equal(push([friday], { bookings: fridays }), null);
  // Each that does.
  const love = { hostId: "a", category: "fests", at: NOW, acts: ["b"], people: ["p"] };
  assert.equal(push([hit], { loves: [love] }), hit.id);
  for (const c of [ev({ acts: [{ id: "b", name: "Bo" }] }), ev({ people: [{ id: "p", name: "Pia" }] })]) assert.equal(push([c], { loves: [love] }), c.id);
  const jam = ev();
  assert.equal(push([jam], { interests: ["jams"] }), jam.id);
  assert.equal(push([jam], { bookings: [bk()], co: [{ from: "c:comedy", to: "c:jams", share: 0.3 }] }), jam.id);
  // A follow has its own push; a love that has faded away is none.
  assert.equal(push([hit], { follows: ["a"] }), null);
  assert.equal(push([hit], { loves: [{ ...love, at: NOW - 366 * DAY }] }), null);
  // Sixth of the list: no push. Sold out ones go last, so they never crowd it out, and are never sent.
  const five = [1, 2, 3, 4, 5].map(() => ev({ hostId: "a", km: 0 }));
  assert.equal(push([...five, jam], { ...bookedA, interests: ["jams"] }, [jam]), null);
  assert.equal(push([...five.slice(1), jam], { ...bookedA, interests: ["jams"] }, [jam]), jam.id);
  assert.equal(push([...five.map((c) => ({ ...c, soldOut: true })), jam], { ...bookedA, interests: ["jams"] }, [jam]), jam.id);
  assert.equal(push([{ ...hit, soldOut: true }], bookedA), null);
  // The best of those that may be sent, the sooner on a tie.
  const later = ev({ hostId: "a", startsAt: NOW + 9 * DAY }), sooner = ev({ hostId: "a", startsAt: NOW + 8 * DAY });
  assert.equal(push([later, sooner, hit], bookedA, [later, sooner]), sooner.id);
});
