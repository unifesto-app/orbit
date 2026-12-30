import type { HostShow } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { eventsView, shown } from "./events.ts";
import { LEAVE_FAIL, leavePath, leaveSaid, leaveWords, orNone, showsView, tabOf, toldLine } from "./shows.ts";

const NOW = Date.parse("2026-12-30T20:00:00+05:30");
const show = (o: Partial<HostShow> = {}): HostShow => ({
  eventId: "e1", slug: "late-show", title: "The Late Show", startsAt: "2027-01-09T21:00:00+05:30", endsAt: "2027-01-09T23:00:00+05:30", timezone: "Asia/Kolkata",
  venue: "The Moonshine Room", area: "Jubilee Hills", city: "Hyderabad", online: false, host: { name: "Punchline", slug: "punchline" }, status: "published", canLeave: true, later: 0, ...o,
});
const running = { startsAt: "2026-12-30T19:30:00+05:30", endsAt: "2026-12-30T22:00:00+05:30", canLeave: false };
const past = show({ eventId: "p1", title: "Winter Laughs", startsAt: "2026-12-20T20:00:00+05:30", endsAt: "2026-12-20T22:00:00+05:30", canLeave: false });

test("showsView: a row's words, and Leave only where it can be left", () => {
  const row = (o: Partial<HostShow>) => showsView({ upcoming: [show(o)], past: [] }, NOW)!.rows[0];
  assert.deepEqual(row({ later: 4 }), {
    id: "e1", title: "The Late Show", sub: "The Moonshine Room", href: "https://heyorbit.in/event/late-show", when: "Sat 9 Jan, 9 PM", host: "Punchline", status: "", can: true, later: 4,
  });
  assert.deepEqual([row(running).when, row(running).status, row(running).can], ["Today, 7:30 PM", "On now", false]);
  assert.deepEqual([row({ ...running, status: "cancelled" }).status, row({ status: "cancelled", canLeave: false }).can], ["Cancelled", false]);
  assert.deepEqual([row({ ...running, canLeave: true }).can, row({ canLeave: false }).status], [false, ""]); // started since the read; its own host suspended
  assert.deepEqual([row({ slug: null }).href, row({ venue: null, online: true }).sub, row({ venue: null }).sub], [null, "Online", "Jubilee Hills"]);
});

test("the tab: none without shows; the past ones wait behind Show older, and a search finds them", () => {
  assert.equal(showsView({ upcoming: [], past: [] }, NOW), null);
  const v = showsView({ upcoming: [show()], past: [past] }, NOW)!;
  assert.equal(v.upcoming, 1);
  assert.equal(v.rows[1].status, "Ended");
  const list = (q: string, open: boolean, view = v) => {
    const s = shown(view.rows, "shows", q, open, view.upcoming);
    return [s.rows.map((r) => r.id), s.older, s.line];
  };
  assert.deepEqual(list("", false), [["e1"], 1, null]);
  assert.deepEqual(list("", true), [["e1", "p1"], 0, null]);
  assert.deepEqual(list("winter", false), [["p1"], 0, null]);
  assert.deepEqual(list("", false, showsView({ upcoming: [], past: [past] }, NOW)!), [[], 1, "Nothing coming up yet"]);
});

test("leaving's words", () => {
  assert.equal(toldLine("Punchline"), "Punchline is told, and can’t add you again.");
  assert.deepEqual(leaveWords(4), { one: "Leave this date", rest: "Leave this and 4 later" });
  assert.deepEqual(leaveWords(0), { one: "Leave", rest: null });
});

test("orNone: 404 is no shows; any other failure stays one", () => {
  const no = (status: number) => ({ ok: false as const, status, error: { error: "x", message: "No." } });
  assert.deepEqual(orNone(no(404)), { ok: true, data: { upcoming: [], past: [] } });
  assert.deepEqual(orNone(no(500)), no(500));
  assert.deepEqual(orNone(no(0)), no(0));
});

test("tabOf: the shows for a host with nothing of its own, Upcoming once the last is left", () => {
  const none = eventsView({ upcoming: [], drafts: [], past: [] }, { events: [], payouts: [] } as never, NOW);
  const own = { ...none, rows: { ...none.rows, drafts: [{} as never] } };
  const shows = showsView({ upcoming: [show()], past: [] }, NOW);
  assert.equal(tabOf(null, none, shows), "shows");
  assert.equal(tabOf(null, own, shows), "upcoming");
  assert.equal(tabOf("shows", own, shows), "shows");
  assert.equal(tabOf("past", none, shows), "past");
  for (const picked of [null, "shows"] as const) for (const gone of [null, "failed"] as const) assert.equal(tabOf(picked, none, gone), "upcoming");
});

test("leaving: ids checked, ?rest=1 only for true, 404 is left, a refusal in the API's words", () => {
  const [h, e] = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
  assert.equal(leavePath(h, e, false), `/hosts/${h}/shows/${e}`);
  assert.equal(leavePath(h, e, true), `/hosts/${h}/shows/${e}?rest=1`);
  assert.equal(leavePath(h, e, "true"), `/hosts/${h}/shows/${e}`);
  for (const [a, b] of [["x", e], [h, "../me"], [h, undefined], [{}, e]]) assert.equal(leavePath(a, b, true), null);
  assert.deepEqual(leaveSaid({ ok: true, data: null }), { ok: true });
  assert.deepEqual(leaveSaid({ ok: false, status: 404, error: { error: "notFound", message: "Nothing." } }), { ok: true });
  assert.deepEqual(leaveSaid({ ok: false, status: 409, error: { error: "started", message: "It started." } }), { ok: false, message: "It started.", error: "started" });
  assert.equal(LEAVE_FAIL, "Couldn’t leave. Try again.");
});
