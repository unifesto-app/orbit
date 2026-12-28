// What the event and host screens draw, worked out from what the API sent. Pure, so it runs on Node in detail.test.ts.
// Rules: the Discover flow doc's Event page and Host page sections (defaults accepted 15 Nov 2026).

import { CLIP_ON, readClip } from '@orbit/contract';

// An event's people (X14), one group per role in the order staff listed them, "judge" and "Judge" as one (named as
// first typed); roles are free text, so a group of more than one takes an "s" unless it has one ("Judges"). `key` is
// the group's place, never repeated.
export function liveCast<P extends { role: string }>(people: readonly P[] = []) {
  const groups = new Map<string, { role: string; people: P[] }>();
  for (const p of people) {
    const k = p.role.toLowerCase();
    groups.set(k, { role: groups.get(k)?.role ?? p.role, people: [...(groups.get(k)?.people ?? []), p] });
  }
  return [...groups.values()].map((g, key) => ({ key, title: g.people.length > 1 && !/s$/i.test(g.role) ? `${g.role}s` : g.role, people: g.people }));
}

// A ticket type on an event, such as Early bird or Team of 4.
export type Tier = { name: string; pricePaise: number; soldOut?: boolean };

// The ticket bar's price: the event's one price, or with more than one ticket type on sale, the cheapest of them, read
// as "Starting from" (owner, 15 Nov 2026: "in bottom cta if multiple tickets use starting from"). A free type among
// paid ones shows as Free, never "Starting from Free".
export function barPrice(e: { pricePaise: number; tiers?: readonly Tier[] }) {
  const open = (e.tiers ?? []).filter((t) => !t.soldOut);
  if (open.length === 0) return { paise: e.pricePaise, from: false };
  const paise = Math.min(...open.map((t) => t.pricePaise));
  return { paise, from: open.length > 1 && paise > 0 };
}

// "1,240 followers", shown from 10 followers up (Discover decision 16).
const count = new Intl.NumberFormat('en-IN');
export const followersLine = (n: number) => (n < 10 ? null : `${count.format(n)} followers`);
// "312 loved it", all time, on a host's and a person's page (APP13); the API sends none under 10. No-break
// spaces, so a full line never splits it.
export const lovesLine = (n?: number | null) => (n ? `${count.format(n)}\u00a0loved\u00a0it` : null);
// Hear them first (APP24), on a person's and an act's page: the pill's words and the link it opens, in the service's own
// app. Null with no clip, or one this build can't read.
export function clipPill(clip?: string | null) {
  const c = readClip(clip);
  return c && { label: `${c.kind === 'spotify' ? 'Hear' : 'Watch'} them on ${CLIP_ON[c.kind]}`, url: c.url };
}
