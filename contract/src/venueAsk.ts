import { type TeamEvent, venueUnits } from "./events.ts";
import type { PlaceCard, PublicSlots } from "./slots.ts";

// Asking an Orbit venue to hold an event's hours (B51), as the Console's editor and Event Partner's Where sheet both
// work it out. Pure, so venueAsk.test.ts runs it on Node.
type Unit = { id: string; name: string };

/** The Orbit venue the typed Venue names, by name (case aside); null for none, or when two venues share the name. */
export function venueMatch(places: readonly PlaceCard[], venueName: string) {
  const n = venueName.trim().toLowerCase();
  const hits = n ? places.filter((p) => p.name.trim().toLowerCase() === n) : [];
  return hits.length === 1 ? hits[0]! : null;
}
/** Which ask block shows: the form (no ask, or one withdrawn or ended), or the ask's state. */
export const askView = (e: Pick<TeamEvent, "venueAsk">): "form" | "asked" | "held" | "declined" => {
  const s = e.venueAsk?.status;
  return s === "asked" || s === "held" || s === "declined" ? s : "form";
};
/** A venue's units, in order, from its slots read. */
export const unitsOf = (slots: Pick<PublicSlots, "stations">) => slots.stations.flatMap((s) => venueUnits(s));

/** "both pitches", "pitch 1 and box cricket". "Both" only when the two are all of one kind (`all`: the venue's units). */
export function unitsLine(units: readonly Unit[], all?: readonly Unit[]) {
  const lower = (n: string) => (/^[A-Z][a-z]/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n);
  const kind = (id: string) => id.split(":")[0];
  const [a, b] = units;
  if (units.length === 2 && a && b && all && kind(a.id) === kind(b.id) && all.filter((u) => kind(u.id) === kind(a.id)).length === 2) {
    const word = lower(a.name.replace(/\s+\d+$/, ""));
    return `both ${/(s|sh|ch|x|z)$/.test(word) ? `${word}es` : `${word}s`}`;
  }
  const names = units.map((u) => lower(u.name));
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * The line under the hours: free, or booked from a step, for the picked units over the event's hours. Null when the
 * slots say nothing about that day (a day past the next 14, or a closed one): the ask itself still checks. `clock`: an
 * instant as that screen writes a time ("7 AM").
 */
export function freeLine(
  slots: Pick<PublicSlots, "stations"> | null, unitIds: readonly string[], startsAt: string, endsAt: string, clock: (at: string) => string,
): { text: string; warn: boolean } | null {
  if (!unitIds.length) return { text: "Pick what you need.", warn: false };
  if (!slots) return null;
  const s0 = Date.parse(startsAt);
  const s1 = Date.parse(endsAt);
  const all = unitsOf(slots);
  let seen = false;
  for (const st of slots.stations) {
    const need = unitIds.filter((u) => u.split(":")[0] === st.id).length;
    if (!need) continue;
    const steps = st.free.filter((f) => Date.parse(f.at) < s1 && Date.parse(f.at) + st.step * 60_000 > s0).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (steps.length) seen = true;
    const short = steps.find((f) => f.free < need);
    if (short) return { text: `${st.name} is booked from ${clock(short.at)} then.`, warn: true };
  }
  if (!seen) return null;
  const picked = all.filter((u) => unitIds.includes(u.id));
  const line = unitsLine(picked, all);
  return { text: `${line.charAt(0).toUpperCase()}${line.slice(1)} ${picked.length > 1 ? "are" : "is"} free then.`, warn: false };
}
