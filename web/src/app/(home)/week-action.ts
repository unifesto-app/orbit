"use server";

import { under21 } from "./age";
import { homeData } from "./data";

// Not found's "On this week" (WEB62). Next sends a segment's not-found with every route under it, so reading the week in
// not-found.tsx itself put Home's one-minute cache on every (home) page; the page asks through here once it's shown
// instead. A public POST like any action: it takes nothing and sends back only what the cards draw.

export async function onThisWeek() {
  const events = (await homeData()).week.flatMap((d) => d.events);
  // The 3 shown, and the 3 someone under 21 sees instead (ByAge picks)
  const young = under21(events).slice(0, 3);
  return events
    .filter((e, i) => i < 3 || young.includes(e))
    .map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      startsAt: e.startsAt,
      pricePaise: e.pricePaise,
      host: { name: e.host.name },
      poster: e.poster,
      wide: e.wide,
      tone: e.tone,
      minAge: e.minAge,
    }));
}
