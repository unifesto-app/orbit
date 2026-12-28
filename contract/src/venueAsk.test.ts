import assert from "node:assert/strict";
import { test } from "node:test";
import type { VenueAsk } from "./events.ts";
import type { PublicSlots } from "./slots.ts";
import { askView, freeLine, unitsLine, venueMatch } from "./venueAsk.ts";

// India time, as an instant, and as the line writes it ("7 AM").
const iso = (s: string) => new Date(`${s}:00+05:30`).toISOString();
const clock = (at: string) => `${new Date(Date.parse(at) + 330 * 60_000).getUTCHours()} AM`;
const ev = (venueAsk: VenueAsk | null = null) => ({ venueAsk });
const ask = (status: VenueAsk["status"]) => ({ status }) as VenueAsk;

test("the venue: match, ask view, units and the free line", () => {
  const place = { id: "v1", slug: "k", name: "Kickoff Arena", kind: "venue", city: "Hyderabad", verified: true, logo: null, tile: "sports" as const, area: "Gachibowli", stations: "", banner: null, distanceKm: null };
  assert.equal(venueMatch([place], " kickoff arena ")?.id, "v1");
  assert.equal(venueMatch([place], ""), null);
  assert.equal(venueMatch([place, { ...place, id: "v2" }], "Kickoff Arena"), null); // two of one name: neither
  assert.equal(askView(ev()), "form");
  for (const s of ["asked", "held", "declined"] as const) assert.equal(askView(ev(ask(s))), s);
  assert.equal(askView(ev(ask("withdrawn"))), "form");
  assert.equal(askView(ev(ask("ended"))), "form");

  const st = (id: string, name: string, unit: string, n: number, free: number[]) => ({
    id, name, unit, count: n, tile: "sports" as const, whole: false, step: 60 as const, archived: false, charges: true, pricePaise: 100, coopPaise: null, offPeak: null, games: null,
    free: free.map((f, i) => ({ at: iso(`2026-12-27T0${6 + i}:00`), free: f })),
  });
  const slots: PublicSlots = { day: "2026-12-27", opening: { opens: iso("2026-12-27T06:00"), closes: iso("2026-12-28T00:00") }, stations: [st("s1", "5-a-side", "pitch", 2, [2, 2, 2]), st("s2", "Box cricket", "box", 1, [1, 0, 1])] };
  const all = slots.stations.flatMap((s) => (s.count === 1 ? [{ id: `${s.id}:1`, name: s.name }] : [{ id: `${s.id}:1`, name: "Pitch 1" }, { id: `${s.id}:2`, name: "Pitch 2" }]));
  assert.equal(unitsLine([all[0]!], all), "pitch 1");
  assert.equal(unitsLine([all[0]!, all[1]!], all), "both pitches");
  assert.equal(unitsLine([all[0]!, all[2]!], all), "pitch 1 and box cricket");
  assert.equal(unitsLine([all[0]!, all[1]!]), "pitch 1 and pitch 2");
  const [s, e] = [iso("2026-12-27T06:00"), iso("2026-12-27T08:00")];
  assert.deepEqual(freeLine(slots, ["s1:1", "s1:2"], s, e, clock), { text: "Both pitches are free then.", warn: false });
  assert.deepEqual(freeLine(slots, ["s2:1"], s, e, clock), { text: "Box cricket is booked from 7 AM then.", warn: true });
  assert.deepEqual(freeLine(slots, [], s, e, clock), { text: "Pick what you need.", warn: false });
  // A day past the next 14: the slots read says nothing (null), so no free line.
  assert.equal(freeLine(null, ["s1:1"], s, e, clock), null);
});
