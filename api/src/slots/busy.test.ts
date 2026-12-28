import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { VenueBusy, type Week } from "@orbit/contract";
import { stationClaims, stations, venues } from "../db/schema.ts";
import { testApp } from "../testkit.ts";
import { busyOf } from "./busy.ts";
import { HOUR, MIN, indiaMidnight, mondayOf } from "./rules.ts";

const DAY = 24 * HOUR;
const every = (h: [number, number] | null) => Array(7).fill(h) as Week;
const cafe = every([11, 26]); // 11 AM to 2 AM
const mon = Date.parse("2026-11-23T00:00:00+05:30"); // today, a Monday
const now = mon + 18 * HOUR;
const claim = (start: number, hrs: number, count = 1) => ({ start, end: start + hrs * HOUR, count, made: start - DAY });
/** The cells that aren't 0, as "row:hour": n. */
const cells = (b: VenueBusy) => Object.fromEntries(b.minutes.flatMap((r, i) => r.flatMap((n, h) => (n ? [[`${i}:${h}`, n]] : []))));
const busy = (claims: ReturnType<typeof claim>[], week = cafe, at = now) => {
  const b = busyOf(claims, week, at);
  return [cells(b), b.claims];
};

test("an empty grid is 7 rows of 24", () => {
  assert.deepEqual(VenueBusy.parse(busyOf([], cafe, now)), { minutes: Array(7).fill(Array(24).fill(0)), claims: 0 });
});

test("rows are Monday first", () => {
  for (let i = 0; i < 7; i++) assert.deepEqual(busy([claim(mon - (7 - i) * DAY + 15 * HOUR, 1)]), [{ [`${i}:15`]: 60 }, 1]);
});

test("the minutes played in each clock hour, times the count; claims add up", () => {
  const sun = mon - DAY;
  const a = claim(sun + 18.5 * HOUR, 2, 2);
  assert.deepEqual(busy([a]), [{ "6:18": 60, "6:19": 120, "6:20": 60 }, 1]);
  assert.deepEqual(busy([a, claim(sun + 20 * HOUR, 1, 3)]), [{ "6:18": 60, "6:19": 120, "6:20": 240 }, 2]);
  // A walk-in freed 10 minutes in.
  assert.deepEqual(busy([{ start: sun + 18 * HOUR, end: sun + 18 * HOUR + 10 * MIN, count: 1, made: sun + 18 * HOUR }]), [{ "6:18": 10 }, 1]);
  // One PC, played back to back from half past: never more than the hour has.
  assert.deepEqual(busy([claim(sun + 18.5 * HOUR, 1), claim(sun + 19.5 * HOUR, 1)]), [{ "6:18": 30, "6:19": 60, "6:20": 30 }, 2]);
  // A walk-in tapped at 6:45 is recorded from 6: undone 5 seconds later it was a mistake, freed at 7 it was played.
  const tapped = { start: sun + 18 * HOUR, count: 1, made: sun + 18.75 * HOUR };
  assert.deepEqual(busy([{ ...tapped, end: tapped.made + 5000 }]), [{}, 0]);
  assert.deepEqual(busy([{ ...tapped, end: sun + 19 * HOUR }]), [{ "6:18": 60 }, 1]);
});

test("past midnight stays on the opening's own weekday", () => {
  const sat = mon - 2 * DAY;
  assert.deepEqual(busy([claim(sat + 23.5 * HOUR, 2)]), [{ "5:23": 30, "5:0": 60, "5:1": 30 }, 1]);
  assert.deepEqual(busy([claim(sat + 25 * HOUR, 1)]), [{ "5:1": 60 }, 1]);
  // The same time at a place that shuts at midnight is Sunday's own.
  assert.deepEqual(busy([claim(sat + 25 * HOUR, 1)], every([0, 24])), [{ "6:1": 60 }, 1]);
});

test("28 openings, today's left out", () => {
  const first = mon - 28 * DAY;
  assert.deepEqual(busy([claim(first + 11 * HOUR, 1)]), [{ "0:11": 60 }, 1]);
  assert.deepEqual(busy([claim(first + HOUR, 1)]), [{}, 0]); // 1 AM: the opening before the first
  assert.deepEqual(busy([claim(mon + 11 * HOUR, 1), claim(mon + DAY + HOUR, 1)]), [{}, 0]); // today, and its late hours
  assert.deepEqual(busy([claim(mon + HOUR, 1)]), [{ "6:1": 60 }, 1]); // this morning's 1 AM: last night's
  // At 1 AM on Monday it's still Sunday's opening, so Sunday is out and the window starts a day earlier.
  const night = mon + HOUR;
  assert.deepEqual(busy([claim(mon - DAY + 15 * HOUR, 1)], cafe, night), [{}, 0]);
  assert.deepEqual(busy([claim(first - DAY + 15 * HOUR, 1)], cafe, night), [{ "6:15": 60 }, 1]);
});

test("a closed day: the late night before it is that night's, and play from before it was closed is on its own row", () => {
  const week = cafe.map((h, i) => (i === 0 ? null : h)) as Week; // Sundays off
  const sun = mon - DAY;
  assert.deepEqual(busy([claim(sun + HOUR, 1)], week), [{ "5:1": 60 }, 1]);
  assert.deepEqual(busy([claim(sun + 15 * HOUR, 1)], week), [{ "6:15": 60 }, 1]);
  assert.deepEqual(busy([claim(mon + HOUR, 1)], week), [{}, 0]); // no Sunday opening to be in, so it's today's
});

test("GET /venues/:hostId/busy: the Admin's alone, and only what was sold there", async () => {
  const t = await testApp();
  try {
    const device = { name: "iPhone", client: "app" as const };
    let n = 0;
    const join = async () => {
      const p = `8${String(7_000_000 + ++n * 13).padStart(9, "0")}`;
      t.tick(30_000);
      await t.call("POST", "/auth/code", { to: p });
      const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
      const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Asha Rao", dob: "2000-05-01", device });
      return { p, access: s.body.access as string };
    };
    const admin = await join(), desk = await join(), stranger = await join();
    const host = async (name: string, kind: string) => {
      const r = await t.call("POST", "/hosts", { name, kind, city: "Hyderabad" }, admin.access);
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.id as string;
    };
    const A = await host("Pixel Lounge", "venue"), B = await host("Turf Park", "venue"), C = await host("Plain Club", "other");
    const inv = await t.call("POST", `/hosts/${A}/team`, { to: desk.p, role: "desk" }, admin.access);
    assert.equal((await t.call("POST", `/invites/${inv.body.id}/accept`, undefined, desk.access)).status, 200);
    const get = (h: string, u = admin) => t.call("GET", `/venues/${h}/busy`, undefined, u.access);

    const unset = await get(A);
    assert.deepEqual([unset.status, unset.body.error], [404, "noVenue"]);
    const station = async (h: string) => {
      const venue = { address: "1 Road", area: "Madhapur", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week: cafe };
      assert.equal((await t.call("PUT", `/venues/${h}`, venue, admin.access)).status, 201);
      const r = await t.call("POST", `/venues/${h}/stations`, { name: "Gaming PC", unit: "PC", count: 12, pricePaise: 10000, tile: "gaming" }, admin.access);
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.id as string;
    };
    const a = await station(A), b = await station(B), old = randomUUID();
    const [like] = await t.db.select().from(stations).where(eq(stations.id, a));
    await t.db.insert(stations).values({ ...like!, id: old, name: "Old PC", archivedAt: new Date(t.now()) });

    // Each claim in its own hour, 7 days before today's opening, so a cell says which one counted.
    const now = t.now();
    const midnight = indiaMidnight(now);
    const today = now < midnight + 2 * HOUR ? midnight - DAY : midnight;
    const day = today - 7 * DAY;
    const row = (day - mondayOf(day)) / DAY;
    type New = typeof stationClaims.$inferInsert;
    const put = (h: number, kind: New["kind"], status: New["status"], more: Partial<New> = {}, on = day): New => ({
      stationId: a, kind, status, count: 1, startsAt: new Date(on + h * HOUR), endsAt: new Date(on + (h + 1) * HOUR),
      createdAt: new Date(on + h * HOUR), holdEndsAt: status === "held" ? new Date(now + HOUR) : null, ...more,
    });
    await t.db.insert(stationClaims).values([
      put(11, "booking", "paid", { count: 2 }), put(12, "booking", "checked_in"), put(13, "walkin", "checked_in"), put(14, "walkin", "freed"),
      put(15, "booking", "paid", { stationId: old }),
      put(16, "booking", "held"), put(17, "booking", "refunded"), put(18, "booking", "released"),
      put(19, "block", "paid"), put(20, "block", "ended"),
      put(21, "booking", "paid", { stationId: b }),
      // Yesterday's opening, past midnight, is read; today's own and the 29th back aren't counted.
      put(1, "booking", "paid", {}, today), put(11, "booking", "paid", {}, today), put(11, "booking", "paid", {}, today - 29 * DAY),
    ]);

    // Set up less than 4 weeks ago: too little to read, however busy.
    const young = await get(A);
    assert.deepEqual([young.status, cells(young.body), young.body.claims], [200, {}, 0]);
    await t.db.update(venues).set({ createdAt: new Date(today - 28 * DAY) });

    const r = await get(A);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    VenueBusy.strict().parse(r.body); // the grid and the count, nothing else
    assert.equal(r.body.claims, 5); // not the archived station's
    assert.deepEqual(cells(r.body), { [`${row}:11`]: 120, [`${row}:12`]: 60, [`${row}:13`]: 60, [`${row}:14`]: 60, [`${(row + 6) % 7}:1`]: 60 });
    const other = (await get(B)).body;
    assert.deepEqual([cells(other), other.claims], [{ [`${row}:21`]: 60 }, 1]);

    for (const x of [await get(A, desk), await get(A, stranger), await get(C), await get(randomUUID()), await get("nope")])
      assert.deepEqual([x.status, x.body.error], [404, "notFound"]);
    assert.equal((await t.call("GET", `/venues/${A}/busy`)).status, 401);
  } finally {
    await t.close();
  }
});
