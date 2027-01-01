import type { BigEvent, Loved, PlaceCard, PublicSlots } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { read, settled } from "../../(home)/data";
import { rotate, stationLine } from "../../(home)/slots";
import { bigOrder, daysUnder21, evening, lanes, mixedCities, readWeek, saturday, type WeekRead } from "./rules";

// The new Home's reads, kept and refreshed as homeData's are (see (home)/data.ts): cached in this server for a minute,
// the clock read inside, each read and its shaping in one promise so a failure empties only its own section.
export async function homeNext() {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  const [days, big, play, loved] = await Promise.allSettled([
    readWeek((q) => read(`/public/search?${q}`, (r: WeekRead) => r), now),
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
  // Twice when that day has 21+ events: which bands, and how many in all, differ for someone under 21
  const sat = saturday(shown.week ?? [], now);
  const has21 = !!shown.week?.some((d) => d.date === sat?.date && d.events.some((e) => e.minAge === 21));
  return {
    now,
    ...shown,
    saturday: sat,
    saturdayUnder21: has21 ? saturday(daysUnder21(shown.week ?? []), now) : sat,
    quiet: !shown.week || shown.week.every((d) => !d.events.length && d.count !== null), // Tonight is a heading and a line
    mixed: mixedCities(listed, shown.play.venues),
    // The build has no API: its page says nothing about the week, not that it couldn't be loaded
    building: process.env.NEXT_PHASE === "phase-production-build",
  };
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
