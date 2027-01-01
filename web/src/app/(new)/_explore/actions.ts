"use server";

import { type EventCard, HOST_KINDS } from "@orbit/contract";
import { under21 } from "../../(home)/age";
import { exploreWeek, found, narrowing } from "./data";
import { readParams } from "./params";
import { kindNamed, kindOf } from "./view";

// The field's suggestions (docs/design/website/explore/explore-typing.html). The public API sends no CORS headers, so the
// browser asks through here. A public POST like any action: only the string fields Explore reads are taken, through
// readParams, and only what the panel's rows draw goes back.

export async function suggest(raw: unknown) {
  if (!raw || typeof raw !== "object" || Object.getPrototypeOf(raw) !== Object.prototype) return null;
  const r = raw as Record<string, unknown>;
  // Cut long before readParams' own MAX_QUERY cut, so a huge string costs nothing more
  const str = (k: string) => (typeof r[k] === "string" ? r[k].slice(0, 400) : undefined);
  const p = readParams({ q: str("q"), in: str("in"), when: str("when"), day: str("day"), free: str("free"), category: str("category"), language: str("language") });
  if (!p.q || p.q.length < 2) return null;
  const kind = kindNamed(p.q);
  const [f, week] = await Promise.all([found(p), kind ? exploreWeek(narrowing({ ...p, category: undefined })) : null]);
  if (!f) return null;
  const known = week?.days?.every((d) => d.count !== null);
  const on = week?.days?.flatMap((d) => d.events.filter((e) => kindOf(e) === kind)) ?? [];
  const row = (e: EventCard) => ({ id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt, venue: e.place?.venue ?? "Online", poster: e.poster, wide: e.wide, tone: e.tone, minAge: e.minAge });
  return {
    now: Date.now(),
    // How many of the kind are on this week, and how many of those someone under 21 is shown; none where it can't be known
    kind: known ? { n: on.length, young: under21(on).length } : null,
    // The panel's 2, and the 2 it shows someone under 21 instead (find.tsx picks)
    events: f.events.filter((e, i) => i < 2 || under21(f.events).slice(0, 2).includes(e)).map(row),
    // A host, then a performer, while there are both
    who: [
      ...f.hosts.slice(0, f.people.length ? 1 : 2).map((h) => ({ href: `/h/${h.slug}`, name: h.name, line: h.kind === "other" ? (h.city ?? "") : (HOST_KINDS[h.kind as keyof typeof HOST_KINDS] ?? ""), logo: h.logo })),
      ...f.people.slice(0, f.hosts.length ? 1 : 2).map((x) => ({ href: `/p/${x.id}`, name: x.name, line: x.headline, logo: null })),
    ],
  };
}
