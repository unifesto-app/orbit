"use server";

import { search } from "../../(site)/explore/explore";
import { readParams } from "../../(site)/explore/params";

// Typing's suggestions (plan F48 W17). The public API sends no CORS headers, so the browser asks through here. A public
// POST like any action: only the string fields Explore reads are taken, through readParams, and only what the panel's
// rows draw goes back.

export async function suggest(raw: unknown) {
  if (!raw || typeof raw !== "object" || Object.getPrototypeOf(raw) !== Object.prototype) return null;
  const r = raw as Record<string, unknown>;
  // Cut long before readParams' own MAX_QUERY cut, so a huge string costs nothing more
  const str = (k: string) => (typeof r[k] === "string" ? r[k].slice(0, 400) : undefined);
  const p = readParams({ q: str("q"), in: str("in"), when: str("when"), free: str("free"), category: str("category") });
  if (!p.q || p.q.length < 2) return { events: [], hosts: [] };
  const found = await search(p);
  if (!found) return null;
  return {
    events: found.events.slice(0, 3).map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      startsAt: e.startsAt,
      place: e.place ? { venue: e.place.venue } : null,
      poster: e.poster,
      wide: e.wide,
      tone: e.tone,
    })),
    hosts: found.hosts.slice(0, 2).map((h) => ({ id: h.id, slug: h.slug, name: h.name, kind: h.kind, city: h.city, logo: h.logo })),
  };
}
