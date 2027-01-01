import type { BigEvent, EventCard, Loved, PlaceCard, PublicSlots } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { read, settled } from "../../(home)/data";
import { rotate, stationLine } from "../../(home)/slots";
import { bigOrder, evening, lanes, mixedCities, saturday, week, wholeDay } from "./rules";

// The new Home's reads, kept and refreshed as homeData's are (see (home)/data.ts): cached in this server for a minute,
// the clock read inside, each read and its shaping in one promise so a failure empties only its own section.
export async function homeNext() {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  const [days, big, play, loved] = await Promise.allSettled([
    weekRead(now),
    read("/public/big", (r: { events?: BigEvent[] }) => bigOrder(r.events ?? [])),
    playRead(now),
    read("/public/loved", (r: Loved) => r.items?.slice(0, 5) ?? []),
  ]);
  const shown = {
    // null is a failed read, which the page says differently from an empty week
    week: days.status === "fulfilled" ? days.value : null,
    big: settled(big, []),
    play: settled(play, { tomorrow: false, venues: [] }),
    loved: settled(loved, []),
  };
  const listed = [...(shown.week ?? []).flatMap((d) => d.events), ...shown.big, ...shown.loved.flatMap((l) => l.next ?? [])];
  return {
    now,
    ...shown,
    saturday: saturday(shown.week ?? [], now),
    mixed: mixedCities(listed, shown.play.venues),
    // The build has no API: its page says nothing about the week, not that it couldn't be loaded
    building: process.env.NEXT_PHASE === "phase-production-build",
  };
}

/** The week in one read while it's 50 events or fewer. Past that, each day the read didn't finish gets its own, so the
 * rail's numbers and Saturday stay right. */
async function weekRead(now: number) {
  const { days, cut } = await read("/public/search?when=week", (r: { events?: EventCard[]; total?: number }) => {
    const days = week(r.events ?? [], r.total, now);
    return { days, cut: days.some((d) => d.count === null) };
  });
  if (!cut) return days;
  const full = await Promise.all(
    days.map((d) => (d.count !== null ? d : read(`/public/search?day=${d.date}`, (r: { events?: EventCard[] }) => wholeDay(d, r.events ?? [], now)).catch(() => d))),
  );
  const short = full.filter((d) => d.count === null).map((d) => d.date);
  if (short.length) console.warn(`Home: no count for ${short.join(", ")}`);
  return full;
}

// Play by the hour: today's six venues of all India's. Each day is asked by date: after midnight a venue's default is
// still last night's opening.
async function playRead(now: number) {
  const six = rotate(await read("/public/places", (r: { places: PlaceCard[] }) => r.places), now);
  return evening(
    (day) =>
      Promise.all(
        six.map(({ id, slug, name, banner, area, city }) =>
          read(`/public/venues/${id}/slots?day=${day}`, (r: PublicSlots) => ({ id, slug, name, banner, area, city, what: stationLine(r.stations, ""), day: r.day, stretches: lanes(r, now) })).catch(() => null),
        ),
      ),
    now,
  );
}
