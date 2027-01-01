import type { BigEvent, EventCard, Loved, PlaceCard, PublicSlots } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { read, settled } from "../../(home)/data";
import { indiaDate, nextDay, placeCard, rotate } from "../../(home)/slots";
import { bigOrder, lanes, mixedCities, saturday, week } from "./rules";

// The new Home's reads, kept and refreshed as homeData's are (see (home)/data.ts): cached in this server for a minute,
// the clock read inside, each read and its shaping in one promise so a failure empties only its own section.
export async function homeNext() {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  const [days, big, play, loved] = await Promise.allSettled([
    read("/public/search?when=week", (r: { events?: EventCard[]; total?: number }) => {
      const events = r.events ?? [];
      // Past 50 the later days lose their counts; a day= read per day lifts that (home-plan.md, decision b).
      if (r.total !== undefined && r.total > events.length) console.warn(`Home: ${r.total} events this week, ${events.length} read`);
      return week(events, r.total, now);
    }),
    read("/public/big", (r: { events?: BigEvent[] }) => bigOrder(r.events ?? [])),
    playNext(now),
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
  return { now, ...shown, saturday: saturday(shown.week ?? [], now), mixed: mixedCities(listed) };
}

// Play by the hour: up to four of today's six venues with an evening hour free, in their rotated order; with none, the
// same six's tomorrow. Each day is asked by date: after midnight a venue's default is still last night's opening.
async function playNext(now: number) {
  const six = rotate(await read("/public/places", (r: { places: PlaceCard[] }) => r.places), now);
  const on = async (day: string) => {
    const venues = await Promise.all(
      six.map((p) =>
        read(`/public/venues/${p.id}/slots?day=${day}`, (r: PublicSlots) => {
          const { id, slug, name, banner, line } = placeCard(p, r.stations);
          // A comma, as drawn: no dots between words
          return { id, slug, name, banner, line: line.replace(" · ", ", "), day: r.day, stretches: lanes(r, now) };
        }).catch(() => null), // one that fails to read drops out on its own
      ),
    );
    return venues.filter((v) => v !== null).filter((v) => v.stretches.length).slice(0, 4);
  };
  const today = indiaDate(now);
  const tonight = await on(today);
  if (tonight.length) return { tomorrow: false, venues: tonight };
  const venues = await on(nextDay(today));
  return { tomorrow: venues.length > 0, venues };
}
